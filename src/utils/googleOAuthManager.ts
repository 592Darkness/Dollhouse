import { loadAuthConfig } from '../services/supabaseClient';

export type GoogleWorkspaceServiceId = 'gmail' | 'calendar' | 'tasks' | 'drive' | 'contacts';

export interface ServiceScopeDefinition {
  id: GoogleWorkspaceServiceId;
  name: string;
  category: 'Communication' | 'Productivity' | 'Storage' | 'People';
  description: string;
  scopes: string[];
}

export const GOOGLE_WORKSPACE_SERVICES: Record<GoogleWorkspaceServiceId, ServiceScopeDefinition> = {
  gmail: {
    id: 'gmail',
    name: 'Gmail',
    category: 'Communication',
    description: 'Read incoming emails and compose drafted Soul letters and summaries.',
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
    ],
  },
  calendar: {
    id: 'calendar',
    name: 'Google Calendar',
    category: 'Productivity',
    description: 'Sync scheduled events, sleep routines, study blocks, and reminders.',
    scopes: [
      'https://www.googleapis.com/auth/calendar.readonly',
      'https://www.googleapis.com/auth/calendar.events',
    ],
  },
  tasks: {
    id: 'tasks',
    name: 'Google Tasks',
    category: 'Productivity',
    description: 'Track daily user to-dos, priorities, and companion-assigned quests.',
    scopes: ['https://www.googleapis.com/auth/tasks'],
  },
  drive: {
    id: 'drive',
    name: 'Google Drive',
    category: 'Storage',
    description: 'Access read-only context documents, mind map notes, and lorebooks.',
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
  },
  contacts: {
    id: 'contacts',
    name: 'Google Contacts',
    category: 'People',
    description: 'Identify real-world friends and colleagues mentioned in conversations.',
    scopes: ['https://www.googleapis.com/auth/contacts.readonly'],
  },
};

export const ALL_GOOGLE_WORKSPACE_SCOPES: string[] = Object.values(GOOGLE_WORKSPACE_SERVICES).flatMap(
  (s) => s.scopes
);

// Diagnostic log entry
export interface OAuthDiagnosticEntry {
  id: string;
  timestamp: string;
  type: 'oauth_init' | 'oauth_success' | 'oauth_error' | 'token_revoke' | 'api_call' | 'api_error';
  service?: GoogleWorkspaceServiceId | 'batch';
  message: string;
  statusCode?: number;
  scopes?: string[];
  payload?: unknown;
}

export interface GoogleOAuthState {
  accessToken: string | null;
  expiresAt: number | null; // epoch ms
  grantedScopes: string[];
  isRequesting: boolean;
  lastError: string | null;
}

// Global in-memory token state
const GIS_STORAGE_KEY = 'soul_engine_gis_session';

function loadPersistedGisState(): GoogleOAuthState {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(GIS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GoogleOAuthState>;
        if (parsed.expiresAt && parsed.expiresAt > Date.now()) {
          return {
            accessToken: parsed.accessToken || null,
            expiresAt: parsed.expiresAt || null,
            grantedScopes: Array.isArray(parsed.grantedScopes) ? parsed.grantedScopes : [],
            isRequesting: false,
            lastError: null,
          };
        }
      }
    } catch {
      // ignore
    }
  }
  return {
    accessToken: null,
    expiresAt: null,
    grantedScopes: [],
    isRequesting: false,
    lastError: null,
  };
}

let oauthState: GoogleOAuthState = loadPersistedGisState();
const diagnosticLogs: OAuthDiagnosticEntry[] = [];
const stateListeners = new Set<(state: GoogleOAuthState) => void>();
const logListeners = new Set<(logs: OAuthDiagnosticEntry[]) => void>();

function persistGisState() {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(
        GIS_STORAGE_KEY,
        JSON.stringify({
          accessToken: oauthState.accessToken,
          expiresAt: oauthState.expiresAt,
          grantedScopes: oauthState.grantedScopes,
        })
      );
    } catch {
      // ignore
    }
  }
}

function notifyState() {
  persistGisState();
  stateListeners.forEach((cb) => {
    try {
      cb({ ...oauthState });
    } catch (e) {
      console.error('OAuth state listener error:', e);
    }
  });
}

function notifyLogs() {
  logListeners.forEach((cb) => {
    try {
      cb([...diagnosticLogs]);
    } catch (e) {
      console.error('OAuth log listener error:', e);
    }
  });
}

export function addDiagnosticLog(entry: Omit<OAuthDiagnosticEntry, 'id' | 'timestamp'>) {
  const newEntry: OAuthDiagnosticEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString(),
    ...entry,
  };
  diagnosticLogs.unshift(newEntry);
  if (diagnosticLogs.length > 50) {
    diagnosticLogs.length = 50;
  }
  notifyLogs();
}

export function getDiagnosticLogs(): OAuthDiagnosticEntry[] {
  return [...diagnosticLogs];
}

export function clearDiagnosticLogs(): void {
  diagnosticLogs.length = 0;
  notifyLogs();
}

export function subscribeOAuthState(cb: (state: GoogleOAuthState) => void): () => void {
  stateListeners.add(cb);
  cb({ ...oauthState });
  return () => {
    stateListeners.delete(cb);
  };
}

export function subscribeOAuthLogs(cb: (logs: OAuthDiagnosticEntry[]) => void): () => void {
  logListeners.add(cb);
  cb([...diagnosticLogs]);
  return () => {
    logListeners.delete(cb);
  };
}

export function getGoogleOAuthState(): GoogleOAuthState {
  return { ...oauthState };
}

// Official GIS Script Loader
let gisScriptPromise: Promise<void> | null = null;

export function loadGoogleIdentityServicesScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();

  // If already loaded
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (gisScriptPromise) {
    return gisScriptPromise;
  }

  gisScriptPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );

    if (existingScript) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existingScript.addEventListener('load', () => resolve());
      existingScript.addEventListener('error', () => {
        gisScriptPromise = null;
        reject(new Error('Failed to load Google Identity Services SDK.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      addDiagnosticLog({
        type: 'oauth_init',
        message: 'Google Identity Services (GSI) script loaded successfully.',
      });
      resolve();
    };
    script.onerror = () => {
      gisScriptPromise = null;
      const err = new Error('Failed to load Google Identity Services SDK from accounts.google.com.');
      addDiagnosticLog({
        type: 'oauth_error',
        statusCode: 0,
        message: 'Google Identity Services script network error.',
        payload: err.message,
      });
      reject(err);
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

// Verification helper using google.accounts.oauth2.hasGrantedAllScopes
export function checkHasGrantedScopes(
  tokenResponse: GoogleTokenResponse | null,
  scopesToCheck: string[]
): boolean {
  if (!tokenResponse) {
    // Check against current state
    return scopesToCheck.every((s) => oauthState.grantedScopes.includes(s));
  }

  if (typeof window !== 'undefined' && window.google?.accounts?.oauth2?.hasGrantedAllScopes) {
    try {
      const [first, ...rest] = scopesToCheck;
      return window.google.accounts.oauth2.hasGrantedAllScopes(tokenResponse, first, ...rest);
    } catch {
      // fallback to manual string check
    }
  }

  const responseScopes = (tokenResponse.scope || '').split(/\s+/).filter(Boolean);
  return scopesToCheck.every((s) => responseScopes.includes(s));
}

export function getServiceConnectionStatus(
  serviceId: GoogleWorkspaceServiceId
): 'connected' | 'partial' | 'disconnected' {
  const service = GOOGLE_WORKSPACE_SERVICES[serviceId];
  if (!service) return 'disconnected';

  if (!oauthState.accessToken || (oauthState.expiresAt && oauthState.expiresAt <= Date.now())) {
    return 'disconnected';
  }

  const granted = new Set(oauthState.grantedScopes);
  const matching = service.scopes.filter((s) => granted.has(s));

  if (matching.length === service.scopes.length) {
    return 'connected';
  }
  if (matching.length > 0) {
    return 'partial';
  }
  return 'disconnected';
}

export function getAllServicesConnectionStatus(): Record<
  GoogleWorkspaceServiceId,
  'connected' | 'partial' | 'disconnected'
> {
  return {
    gmail: getServiceConnectionStatus('gmail'),
    calendar: getServiceConnectionStatus('calendar'),
    tasks: getServiceConnectionStatus('tasks'),
    drive: getServiceConnectionStatus('drive'),
    contacts: getServiceConnectionStatus('contacts'),
  };
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in: number | string;
  scope: string;
  token_type: string;
  error?: string;
  error_description?: string;
  error_uri?: string;
}

// Request Token Client wrapping google.accounts.oauth2.initTokenClient with include_granted_scopes: true
export async function requestGoogleAccessToken(options: {
  scopes: string[];
  serviceId?: GoogleWorkspaceServiceId | 'batch';
  prompt?: string;
}): Promise<GoogleTokenResponse> {
  await loadGoogleIdentityServicesScript();

  const authConfig = loadAuthConfig();
  const clientId = authConfig.googleClientId;

  if (!clientId || clientId.includes('YOUR_CLIENT_ID')) {
    const errorMsg = 'Google Client ID is missing. Please configure it in API & OAuth Settings.';
    addDiagnosticLog({
      type: 'oauth_error',
      service: options.serviceId,
      message: errorMsg,
      statusCode: 400,
    });
    throw new Error(errorMsg);
  }

  oauthState.isRequesting = true;
  oauthState.lastError = null;
  notifyState();

  addDiagnosticLog({
    type: 'oauth_init',
    service: options.serviceId,
    message: `Initiating Google OAuth flow for ${options.serviceId || 'scopes'}.`,
    scopes: options.scopes,
    payload: {
      clientId,
      prompt: options.prompt || 'consent',
      origin: typeof window !== 'undefined' ? window.location.origin : '',
    },
  });

  return new Promise((resolve, reject) => {
    try {
      if (typeof window === 'undefined' || !window.google?.accounts?.oauth2) {
        throw new Error('Google Identity Services SDK is not loaded.');
      }
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: options.scopes.join(' '),
        include_granted_scopes: true,
        callback: (resp: GoogleTokenResponse) => {
          oauthState.isRequesting = false;

          if (resp.error) {
            const err = new Error(
              `Google OAuth Error [${resp.error}]: ${resp.error_description || 'Consent refused or window closed'}`
            );
            oauthState.lastError = err.message;
            notifyState();

            addDiagnosticLog({
              type: 'oauth_error',
              service: options.serviceId,
              message: err.message,
              payload: resp,
            });
            reject(err);
            return;
          }

          const grantedArr = (resp.scope || '').split(/\s+/).filter(Boolean);
          const expiresInSec = typeof resp.expires_in === 'string' ? parseInt(resp.expires_in, 10) : resp.expires_in;
          const expiresAt = Date.now() + (Number.isNaN(expiresInSec) ? 3500 : expiresInSec) * 1000;

          // GIS returns the exact scopes active on this access_token in resp.scope
          // (incorporating previously granted scopes via include_granted_scopes: true).
          const verifiedScopes = grantedArr.length > 0 ? Array.from(new Set(grantedArr)) : oauthState.grantedScopes;

          oauthState.accessToken = resp.access_token;
          oauthState.expiresAt = expiresAt;
          oauthState.grantedScopes = verifiedScopes;
          oauthState.lastError = null;
          notifyState();

          addDiagnosticLog({
            type: 'oauth_success',
            service: options.serviceId,
            statusCode: 200,
            message: `OAuth token acquired successfully. Expires in ${expiresInSec}s.`,
            scopes: verifiedScopes,
            payload: {
              expiresAt: new Date(expiresAt).toISOString(),
              allGrantedCount: verifiedScopes.length,
            },
          });

          resolve(resp);
        },
        error_callback: (error: unknown) => {
          oauthState.isRequesting = false;
          const err = new Error(
            typeof error === 'object' && error && 'message' in error
              ? String((error as { message: string }).message)
              : 'Google OAuth initialization failed.'
          );
          oauthState.lastError = err.message;
          notifyState();

          addDiagnosticLog({
            type: 'oauth_error',
            service: options.serviceId,
            message: err.message,
            payload: error,
          });
          reject(err);
        },
      });

      tokenClient.requestAccessToken({
        prompt: options.prompt ?? (oauthState.accessToken ? '' : 'consent'),
      });
    } catch (err) {
      oauthState.isRequesting = false;
      const error = err as Error;
      oauthState.lastError = error.message;
      notifyState();

      addDiagnosticLog({
        type: 'oauth_error',
        service: options.serviceId,
        message: error.message,
      });
      reject(error);
    }
  });
}

// Authorize individual service
export async function authorizeGoogleService(serviceId: GoogleWorkspaceServiceId): Promise<boolean> {
  const service = GOOGLE_WORKSPACE_SERVICES[serviceId];
  if (!service) throw new Error(`Unknown Google Workspace service: ${serviceId}`);

  const tokenResp = await requestGoogleAccessToken({
    scopes: service.scopes,
    serviceId,
  });

  return checkHasGrantedScopes(tokenResp, service.scopes);
}

// Authorize all Google Workspace services in batch
export async function authorizeAllGoogleWorkspace(): Promise<Record<GoogleWorkspaceServiceId, boolean>> {
  const tokenResp = await requestGoogleAccessToken({
    scopes: ALL_GOOGLE_WORKSPACE_SCOPES,
    serviceId: 'batch',
    prompt: 'consent',
  });

  const results: Record<string, boolean> = {};
  for (const [id, s] of Object.entries(GOOGLE_WORKSPACE_SERVICES)) {
    results[id] = checkHasGrantedScopes(tokenResp, s.scopes);
  }

  return results as Record<GoogleWorkspaceServiceId, boolean>;
}

// Disconnect / Revoke service or all tokens
export async function revokeGoogleAccessToken(token?: string): Promise<void> {
  const tokenToRevoke = token || oauthState.accessToken;
  if (!tokenToRevoke) return;

  await loadGoogleIdentityServicesScript();

  if (typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
    await new Promise<void>((resolve) => {
      try {
        window.google!.accounts.oauth2.revoke(tokenToRevoke, () => {
          resolve();
        });
      } catch {
        resolve();
      }
    });
  }

  addDiagnosticLog({
    type: 'token_revoke',
    message: 'Revoked active Google OAuth access token.',
  });

  clearGoogleTokens();
}

export function clearGoogleTokens(): void {
  oauthState = {
    accessToken: null,
    expiresAt: null,
    grantedScopes: [],
    isRequesting: false,
    lastError: null,
  };
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(GIS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  notifyState();
}

// Get valid token, auto-refreshing if expired or on demand
export async function getValidGoogleAccessToken(requiredScopes?: string[]): Promise<string> {
  const isExpired = !oauthState.expiresAt || oauthState.expiresAt - Date.now() < 60000;
  const missingScopes = requiredScopes ? requiredScopes.filter((s) => !oauthState.grantedScopes.includes(s)) : [];

  if (!oauthState.accessToken || isExpired || missingScopes.length > 0) {
    const scopesToRequest = Array.from(new Set([...oauthState.grantedScopes, ...(requiredScopes || [])]));
    if (scopesToRequest.length === 0) {
      throw new Error('No Google Workspace scopes requested.');
    }

    const resp = await requestGoogleAccessToken({
      scopes: scopesToRequest,
      prompt: isExpired ? '' : 'consent',
    });
    return resp.access_token;
  }

  return oauthState.accessToken;
}

// Safe Google API fetch wrapper that catches 401 and auto-refreshes token
export async function fetchWithGoogleAuth(
  url: string,
  options: RequestInit = {},
  requiredScopes?: string[]
): Promise<Response> {
  let token = await getValidGoogleAccessToken(requiredScopes);

  const makeHeaders = (t: string) => {
    const headers = new Headers(options.headers || {});
    headers.set('Authorization', `Bearer ${t}`);
    return headers;
  };

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: makeHeaders(token),
    });
  } catch (err) {
    addDiagnosticLog({
      type: 'api_error',
      message: `Network error calling ${url}: ${(err as Error).message}`,
    });
    throw err;
  }

  if (response.status === 401) {
    let firstErrPayload: unknown = null;
    try {
      firstErrPayload = await response.clone().json();
    } catch {
      firstErrPayload = await response.clone().text().catch(() => '');
    }

    addDiagnosticLog({
      type: 'api_error',
      statusCode: 401,
      message: `Google API returned 401 Unauthorized for ${url}. Attempting automatic token refresh.`,
      payload: firstErrPayload,
    });

    // Request fresh token silently or prompt
    const refreshScopes = requiredScopes || oauthState.grantedScopes;
    const refreshed = await requestGoogleAccessToken({
      scopes: refreshScopes.length > 0 ? refreshScopes : ALL_GOOGLE_WORKSPACE_SCOPES,
      prompt: '',
    });
    token = refreshed.access_token;

    // Retry request with fresh token
    response = await fetch(url, {
      ...options,
      headers: makeHeaders(token),
    });
  }

  if (!response.ok) {
    let errorPayload: unknown = null;
    try {
      errorPayload = await response.clone().json();
    } catch {
      errorPayload = await response.clone().text().catch(() => '');
    }

    addDiagnosticLog({
      type: 'api_error',
      statusCode: response.status,
      message: `Google API HTTP ${response.status} on ${url}.`,
      payload: errorPayload,
    });
  }

  return response;
}

// Global window type declarations for Google Identity Services
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            include_granted_scopes?: boolean;
            prompt?: string;
            callback: (response: GoogleTokenResponse) => void;
            error_callback?: (error: unknown) => void;
          }) => {
            requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
          };
          hasGrantedAllScopes: (
            tokenResponse: GoogleTokenResponse,
            firstScope: string,
            ...restScopes: string[]
          ) => boolean;
          hasGrantedAnyScope: (
            tokenResponse: GoogleTokenResponse,
            firstScope: string,
            ...restScopes: string[]
          ) => boolean;
          revoke: (accessToken: string, done?: () => void) => void;
        };
      };
    };
  }
}
