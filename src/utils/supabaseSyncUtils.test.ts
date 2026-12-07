import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_SOUL_ENGINE_STATE } from '../data/emptyState';
import { createEmptyMindMap } from './mindMapEngine';
import {
  DEFAULT_SOUL_PERMISSIONS,
  type GroupRoom,
  type Soul,
  type SoulEngineState,
} from '../types/soul';
import {
  classifySupabaseSyncError,
  deserializeGroupMessageRow,
  deserializeGroupRow,
  deserializeMessageRow,
  deserializeMindMapRow,
  deserializeSoulRow,
  hydrateCloudStateIntoLocal,
  planLocalToCloudMigration,
  sanitizeUserSettingsForCloud,
  serializeGroupMessageRow,
  serializeGroupRow,
  serializeMessageRow,
  serializeMindMapRow,
  serializeSoulRow,
  type CloudStateSnapshot,
} from './supabaseSyncUtils';

function makeTestSoul(overrides: Partial<Soul> = {}): Soul {
  const now = 1700000000000;
  return {
    id: 'soul-alpha',
    name: 'Aria',
    tagline: 'Focused strategist',
    avatarUrl: '',
    pronouns: 'she/her',
    relationship: 'Partner',
    category: 'Productivity',
    backstory: 'Helpful companion',
    keyMemories: '',
    responseDirective: '',
    exampleMessage: '',
    greeting: 'Hey!',
    appearance: '',
    traits: [{ label: 'Candid', locked: true }],
    interests: ['systems'],
    learnedContext: '',
    sharedNotes: '',
    authorsNote: '',
    mindMap: createEmptyMindMap(now),
    systemPromptOverride: '',
    dynamism: 0.7,
    voiceName: 'Kore',
    voiceStyle: 'Warm',
    voiceLanguage: 'en-US',
    avatarConfig: {
      hairColor: '#111111',
      skinTone: '#DFB699',
      eyeColor: '#4A3728',
      outfit: 'knit',
      accessory: 'none',
      room: 'studio',
      expression: 'neutral',
    },
    proactive: {
      actOnItsOwn: false,
      directive: 'Check in',
      frequencyMinutes: 0,
      quietStart: '23:00',
      quietEnd: '07:30',
      sleepStart: '23:30',
      wakeTime: '07:30',
      allowVoiceNotes: false,
      allowSelfies: false,
      allowCalls: false,
      autoDiaryEnabled: true,
      googleCalendarSync: false,
    },
    permissions: {
      ...DEFAULT_SOUL_PERMISSIONS,
      gmail: 'propose_actions',
      calendar: 'read',
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('serialize/deserialize round-trips Soul, Message, Group, GroupMessage, and MindMap cleanly', () => {
  const userId = 'user-123';
  const soul = makeTestSoul();
  const soulRow = serializeSoulRow(userId, soul);
  assert.equal(soulRow.user_id, userId);
  assert.equal(soulRow.id, 'soul-alpha');
  const soulBack = deserializeSoulRow(soulRow);
  assert.ok(soulBack);
  assert.equal(soulBack.permissions?.gmail, 'propose_actions');
  assert.equal(soulBack.voiceName, 'Kore');

  const msg = {
    id: 'msg-1',
    role: 'soul' as const,
    speakerSoulId: 'soul-alpha',
    variants: ['Drafting that task now.'],
    activeVariantIndex: 0,
    createdAt: 1700000005000,
    actionProposals: [
      {
        id: 'act-1',
        status: 'pending' as const,
        payload: { actionId: 'act-1', type: 'create_task' as const, title: 'Ship Part 3' },
      },
    ],
  };
  const msgRow = serializeMessageRow(userId, soul.id, msg);
  assert.equal(msgRow.soul_id, 'soul-alpha');
  assert.equal(msgRow.content, 'Drafting that task now.');
  const msgBack = deserializeMessageRow(msgRow);
  assert.ok(msgBack);
  assert.equal(msgBack.actionProposals?.[0]?.payload.title, 'Ship Part 3');

  const group: GroupRoom = {
    id: 'group-1',
    title: 'Design Council',
    soulIds: ['soul-alpha'],
    backstory: 'Room backstory',
    directive: 'Debate crisply',
    scenario: 'Product review',
    turnMode: 'auto',
    focusSoulId: 'soul-alpha',
    messages: [msg],
    updatedAt: 1700000010000,
  };
  const groupRow = serializeGroupRow(userId, group);
  const groupMsgRow = serializeGroupMessageRow(userId, group.id, msg);
  const groupMsgBack = deserializeGroupMessageRow(groupMsgRow);
  assert.ok(groupMsgBack);
  const groupBack = deserializeGroupRow(groupRow, [groupMsgBack]);
  assert.ok(groupBack);
  assert.equal(groupBack.messages.length, 1);
  assert.equal(groupBack.focusSoulId, 'soul-alpha');

  const mindRow = serializeMindMapRow(userId, soul.id, soul.mindMap);
  const mindBack = deserializeMindMapRow(mindRow);
  assert.ok(mindBack);
  assert.equal(mindBack.relationshipDynamic, soul.mindMap.relationshipDynamic);
});

test('sanitizeUserSettingsForCloud strips GitHub PATs, webhook Bearer tokens, and local files', () => {
  const soul = makeTestSoul();
  const state: SoulEngineState = {
    ...INITIAL_SOUL_ENGINE_STATE,
    souls: [soul],
    activeSoulId: soul.id,
    settings: {
      ...INITIAL_SOUL_ENGINE_STATE.settings,
      notificationsEnabled: true,
    },
    personalContext: {
      icsCalendar: {
        url: 'https://calendar.example.edu/schedule.ics',
        label: 'University',
        lastSynced: 1700000000000,
        cachedEvents: [{ uid: '1', summary: 'Math', start: '2026-12-08T10:00:00Z', end: '2026-12-08T11:00:00Z' }],
      },
      github: {
        username: 'octocat',
        token: 'ghp_SUPER_SECRET_TOKEN_DO_NOT_SYNC',
        lastSynced: 1700000000000,
      },
      localNotes: [
        {
          id: 'note-1',
          name: 'private.md',
          content: 'Local only note',
          sizeBytes: 15,
          lastModified: 1700000000000,
        },
      ],
      customWebhook: {
        url: 'https://api.example.com/context',
        bearerToken: 'secret-bearer-token-value',
        lastSynced: 1700000000000,
        cachedData: '{"ok":true}',
      },
    },
  };

  const payload = sanitizeUserSettingsForCloud(state);
  const json = JSON.stringify(payload);
  assert.equal(json.includes('ghp_SUPER_SECRET_TOKEN_DO_NOT_SYNC'), false);
  assert.equal(json.includes('secret-bearer-token-value'), false);
  assert.equal(json.includes('Local only note'), false);
  assert.equal(payload.connectors.icsCalendar.url, 'https://calendar.example.edu/schedule.ics');
  assert.equal(payload.connectors.github.username, 'octocat');
  assert.equal(payload.connectors.customWebhook.url, 'https://api.example.com/context');
  assert.equal(payload.perSoulPermissions[soul.id]?.gmail, 'propose_actions');
  assert.equal(payload.appSettings.notificationsEnabled, true);
});

test('planLocalToCloudMigration uploads only missing local items and preserves remote data', () => {
  const userId = 'user-1';
  const localSoulNew = makeTestSoul({ id: 'soul-local', name: 'Local Nova' });
  const localSoulShared = makeTestSoul({ id: 'soul-shared', name: 'Local Version' });
  const remoteSoulShared = makeTestSoul({ id: 'soul-shared', name: 'Cloud Version' });

  const localState: SoulEngineState = {
    ...INITIAL_SOUL_ENGINE_STATE,
    souls: [localSoulNew, localSoulShared],
    activeSoulId: localSoulNew.id,
    threads: {
      'soul-local': [
        {
          id: 'm-local-1',
          role: 'user',
          variants: ['hi local'],
          activeVariantIndex: 0,
          createdAt: 1700000000100,
        },
      ],
      'soul-shared': [
        {
          id: 'm-remote-1',
          role: 'user',
          variants: ['already in cloud'],
          activeVariantIndex: 0,
          createdAt: 1700000000200,
        },
        {
          id: 'm-unsynced-2',
          role: 'soul',
          speakerSoulId: 'soul-shared',
          variants: ['unsynced offline reply'],
          activeVariantIndex: 0,
          createdAt: 1700000000300,
        },
      ],
    },
  };

  const remoteSnapshot: CloudStateSnapshot = {
    souls: [remoteSoulShared],
    threads: {
      'soul-shared': [
        {
          id: 'm-remote-1',
          role: 'user',
          variants: ['already in cloud'],
          activeVariantIndex: 0,
          createdAt: 1700000000200,
        },
      ],
    },
    groups: [],
    mindMaps: {
      'soul-shared': remoteSoulShared.mindMap,
    },
    settingsRow: null,
  };

  const plan = planLocalToCloudMigration(userId, localState, remoteSnapshot);
  assert.equal(plan.soulsToUpsert.length, 1);
  assert.equal(plan.soulsToUpsert[0].id, 'soul-local');
  assert.equal(plan.mindMapsToUpsert.length, 1);
  assert.equal(plan.mindMapsToUpsert[0].soul_id, 'soul-local');
  assert.equal(plan.messagesToUpsert.length, 2);
  assert.deepEqual(
    plan.messagesToUpsert.map((m) => m.id).sort(),
    ['m-local-1', 'm-unsynced-2']
  );

  // Hydrate merges cloud state without erasing local-only secrets
  const withSecrets: SoulEngineState = {
    ...localState,
    personalContext: {
      icsCalendar: { url: '', label: '', cachedEvents: [] },
      github: { username: '', token: 'local-pat-kept' },
      localNotes: [{ id: 'n1', name: 'notes.md', content: 'hi', sizeBytes: 2, lastModified: 1 }],
      customWebhook: { url: '', bearerToken: 'local-bearer-kept' },
    },
  };
  const hydrated = hydrateCloudStateIntoLocal(remoteSnapshot, withSecrets);
  assert.equal(hydrated.souls[0].name, 'Cloud Version');
  assert.equal(hydrated.personalContext?.github.token, 'local-pat-kept');
  assert.equal(hydrated.personalContext?.customWebhook.bearerToken, 'local-bearer-kept');
  assert.equal(hydrated.personalContext?.localNotes.length, 1);
});

test('classifySupabaseSyncError treats network/5xx as retryable and RLS/schema errors as fatal', () => {
  assert.equal(classifySupabaseSyncError({ message: 'Failed to fetch' }).retryable, true);
  assert.equal(classifySupabaseSyncError({ status: 503, message: 'Service unavailable' }).retryable, true);
  assert.equal(classifySupabaseSyncError({ code: '42501', message: 'new row violates row-level security' }).retryable, false);
  assert.equal(classifySupabaseSyncError({ code: '42P01', message: 'relation "public.souls" does not exist' }).retryable, false);
  assert.equal(classifySupabaseSyncError({ status: 401, message: 'JWT expired' }).retryable, false);
});
