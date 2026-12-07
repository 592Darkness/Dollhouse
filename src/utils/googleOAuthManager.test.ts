import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_GOOGLE_WORKSPACE_SCOPES,
  GOOGLE_WORKSPACE_SERVICES,
  checkHasGrantedScopes,
  addDiagnosticLog,
  clearDiagnosticLogs,
  clearGoogleTokens,
  fetchWithGoogleAuth,
  getDiagnosticLogs,
  getGoogleOAuthState,
  getServiceConnectionStatus,
  requestGoogleAccessToken,
  type GoogleTokenResponse,
} from './googleOAuthManager';
import {
  extractUserProfile,
  getAuthConfigWarnings,
  isSupabaseConfigured,
  loadAuthConfig,
} from '../services/supabaseClient';
import { getScopedStorageKey } from '../hooks/useSoulEngineStore';

test('Google Workspace service scopes match exact requirements', () => {
  // Gmail
  assert.ok(GOOGLE_WORKSPACE_SERVICES.gmail.scopes.includes('https://www.googleapis.com/auth/gmail.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SERVICES.gmail.scopes.includes('https://www.googleapis.com/auth/gmail.compose'));

  // Calendar
  assert.ok(GOOGLE_WORKSPACE_SERVICES.calendar.scopes.includes('https://www.googleapis.com/auth/calendar.readonly'));
  assert.ok(GOOGLE_WORKSPACE_SERVICES.calendar.scopes.includes('https://www.googleapis.com/auth/calendar.events'));

  // Tasks
  assert.ok(GOOGLE_WORKSPACE_SERVICES.tasks.scopes.includes('https://www.googleapis.com/auth/tasks'));

  // Drive
  assert.ok(GOOGLE_WORKSPACE_SERVICES.drive.scopes.includes('https://www.googleapis.com/auth/drive.readonly'));

  // Contacts
  assert.ok(GOOGLE_WORKSPACE_SERVICES.contacts.scopes.includes('https://www.googleapis.com/auth/contacts.readonly'));

  // All Workspace batch array includes all 7 exact requested scopes
  assert.equal(ALL_GOOGLE_WORKSPACE_SCOPES.length, 7);
});

test('checkHasGrantedScopes verifies all required scopes accurately', () => {
  const tokenResp: GoogleTokenResponse = {
    access_token: 'test-access-token',
    expires_in: 3600,
    scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly',
    token_type: 'Bearer',
  };

  assert.equal(
    checkHasGrantedScopes(tokenResp, ['https://www.googleapis.com/auth/gmail.readonly']),
    true
  );

  assert.equal(
    checkHasGrantedScopes(tokenResp, [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
    ]),
    false
  );

  assert.equal(checkHasGrantedScopes(tokenResp, []), true);
});

test('GIS incremental OAuth tracks partial vs full service status via hasGrantedAllScopes', async () => {
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

  const capturedConfigs: Array<{ include_granted_scopes?: boolean; callback: (resp: GoogleTokenResponse) => void }> =
    [];

  (globalThis as Record<string, unknown>).window = {
    location: { origin: 'https://soul-engine.example' },
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: {
            include_granted_scopes?: boolean;
            callback: (resp: GoogleTokenResponse) => void;
          }) => {
            capturedConfigs.push(cfg);
            return {
              requestAccessToken: () => {
                cfg?.callback({
                  access_token: 'tok-partial-1',
                  expires_in: 3600,
                  scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/tasks',
                  token_type: 'Bearer',
                });
              },
            };
          },
          hasGrantedAllScopes: (resp: GoogleTokenResponse, first: string, ...rest: string[]) => {
            const set = new Set(resp.scope.split(/\s+/).filter(Boolean));
            return [first, ...rest].every((s) => set.has(s));
          },
          hasGrantedAnyScope: () => true,
          revoke: (_t: string, done?: () => void) => done?.(),
        },
      },
    },
  };

  try {
    clearGoogleTokens();
    const resp = await requestGoogleAccessToken({
      scopes: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/gmail.compose',
        'https://www.googleapis.com/auth/tasks',
      ],
      serviceId: 'batch',
    });

    assert.equal(capturedConfigs[0]?.include_granted_scopes, true);
    assert.equal(checkHasGrantedScopes(resp, GOOGLE_WORKSPACE_SERVICES.tasks.scopes), true);
    assert.equal(checkHasGrantedScopes(resp, GOOGLE_WORKSPACE_SERVICES.gmail.scopes), false);

    assert.equal(getServiceConnectionStatus('tasks'), 'connected');
    assert.equal(getServiceConnectionStatus('gmail'), 'partial');
    assert.equal(getServiceConnectionStatus('drive'), 'disconnected');
    assert.equal(getGoogleOAuthState().accessToken, 'tok-partial-1');
  } finally {
    clearGoogleTokens();
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
    if (originalClientId === undefined) {
      delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    } else {
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = originalClientId;
    }
  }
});

test('fetchWithGoogleAuth auto-refreshes on HTTP 401 and logs HTTP status codes', async () => {
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalFetch = globalThis.fetch;
  const originalClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

  let tokenCounter = 0;
  let fetchCount = 0;

  (globalThis as Record<string, unknown>).window = {
    location: { origin: 'https://soul-engine.example' },
    google: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: { callback: (resp: GoogleTokenResponse) => void }) => ({
            requestAccessToken: () => {
              tokenCounter += 1;
              cfg.callback({
                access_token: `fresh-token-${tokenCounter}`,
                expires_in: 3600,
                scope: 'https://www.googleapis.com/auth/tasks',
                token_type: 'Bearer',
              });
            },
          }),
          hasGrantedAllScopes: () => true,
          hasGrantedAnyScope: () => true,
          revoke: (_t: string, done?: () => void) => done?.(),
        },
      },
    },
  };

  globalThis.fetch = (async (_url, init) => {
    fetchCount += 1;
    const authHeader = new Headers(init?.headers).get('Authorization');
    if (fetchCount === 1) {
      assert.equal(authHeader, 'Bearer fresh-token-1');
      return new Response(JSON.stringify({ error: { code: 401, message: 'Invalid Credentials' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    assert.equal(authHeader, 'Bearer fresh-token-2');
    return new Response(JSON.stringify({ items: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    clearDiagnosticLogs();
    clearGoogleTokens();
    const res = await fetchWithGoogleAuth(
      'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
      {},
      ['https://www.googleapis.com/auth/tasks']
    );
    assert.equal(res.status, 200);
    assert.equal(fetchCount, 2);

    const logs = getDiagnosticLogs();
    assert.ok(logs.some((l) => l.statusCode === 401 && l.type === 'api_error'));
  } finally {
    clearGoogleTokens();
    clearDiagnosticLogs();
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
    if (originalClientId === undefined) {
      delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    } else {
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = originalClientId;
    }
  }
});

test('Diagnostic event logging records entries and supports clearing', () => {
  clearDiagnosticLogs();
  addDiagnosticLog({
    type: 'oauth_init',
    service: 'gmail',
    message: 'Test init log',
    scopes: ['test-scope'],
  });

  const logs = getDiagnosticLogs();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].type, 'oauth_init');
  assert.equal(logs[0].message, 'Test init log');

  clearDiagnosticLogs();
  assert.equal(getDiagnosticLogs().length, 0);
});

test('extractUserProfile extracts user fields cleanly without external placeholder avatar URLs', () => {
  const googleUser = {
    id: 'user-xyz-123',
    email: 'voyager@example.com',
    app_metadata: { provider: 'google' },
    user_metadata: {
      full_name: 'Alex Rivera',
      avatar_url: 'https://lh3.googleusercontent.com/a/avatar.png',
    },
    created_at: new Date().toISOString(),
  } as any;

  const profile = extractUserProfile(googleUser);
  assert.ok(profile);
  assert.equal(profile.id, 'user-xyz-123');
  assert.equal(profile.email, 'voyager@example.com');
  assert.equal(profile.fullName, 'Alex Rivera');
  assert.equal(profile.avatarUrl, 'https://lh3.googleusercontent.com/a/avatar.png');
  assert.equal(profile.provider, 'google');

  const emailUser = {
    id: 'user-email-999',
    email: 'maya@example.com',
    app_metadata: { provider: 'email' },
    user_metadata: { display_name: 'Maya' },
    created_at: new Date().toISOString(),
  } as any;
  const emailProfile = extractUserProfile(emailUser);
  assert.ok(emailProfile);
  assert.equal(emailProfile.fullName, 'Maya');
  assert.equal(emailProfile.avatarUrl, '');

  assert.equal(extractUserProfile(null), null);
});

test('loadAuthConfig defaults to configured Web Client ID, ignores GOCSPX secrets, and allows NEXT_PUBLIC_ override', () => {
  const prevId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  try {
    const defaultCfg = loadAuthConfig();
    assert.equal(
      defaultCfg.googleClientId,
      '293904017249-7bh2ivufv88gb5lcu3f34bt0tmm6re3e.apps.googleusercontent.com'
    );

    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'GOCSPX-wrong-secret-value';
    const sanitizedCfg = loadAuthConfig();
    assert.equal(
      sanitizedCfg.googleClientId,
      '293904017249-7bh2ivufv88gb5lcu3f34bt0tmm6re3e.apps.googleusercontent.com'
    );

    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'env-client-123.apps.googleusercontent.com';
    const envCfg = loadAuthConfig();
    assert.equal(envCfg.googleClientId, 'env-client-123.apps.googleusercontent.com');
  } finally {
    if (prevId === undefined) {
      delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    } else {
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = prevId;
    }
  }
});

test('getScopedStorageKey prefixes user ID when authenticated and defaults when unauthenticated', () => {
  const defaultKey = getScopedStorageKey(null);
  assert.equal(defaultKey, 'soul_engine_state_v1');

  const scopedKey = getScopedStorageKey('usr-abc-456');
  assert.equal(scopedKey, 'soul_engine_state_v1_user_usr-abc-456');
});

test('isSupabaseConfigured rejects whitespace-polluted URLs and getAuthConfigWarnings flags GOCSPX secrets', () => {
  assert.equal(
    isSupabaseConfigured({
      supabaseUrl: 'https://proj.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=abc',
      supabaseAnonKey: 'eyJ.test.key',
      googleClientId: '',
    }),
    false
  );
  assert.equal(
    isSupabaseConfigured({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'eyJ.test.key',
      googleClientId: '',
    }),
    true
  );

  const warnings = getAuthConfigWarnings({
    supabaseUrl: 'https://proj.supabase.co EXTRA=1',
    supabaseAnonKey: 'eyJ.test.key',
    googleClientId: 'GOCSPX-secret-not-client-id',
  });
  assert.equal(warnings.length, 2);
  assert.ok(warnings[0].includes('whitespace'));
  assert.ok(warnings[1].includes('GOCSPX-'));
});
