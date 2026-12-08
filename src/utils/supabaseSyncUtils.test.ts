import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_SOUL_ENGINE_STATE } from '../data/emptyState';
import { createEmptyMindMap } from './mindMapEngine';
import {
  DEFAULT_SOUL_PERMISSIONS,
  type CalendarEvent,
  type ChatBranch,
  type ChatShortcut,
  type DiaryEntry,
  type GroupRoom,
  type JournalEntry,
  type MemoryItem,
  type Soul,
  type SoulEngineState,
  type UserPersona,
} from '../types/soul';
import {
  classifySupabaseSyncError,
  deserializeCalendarEventRow,
  deserializeChatBranchRow,
  deserializeChatShortcutRow,
  deserializeDiaryRow,
  deserializeGroupMessageRow,
  deserializeGroupRow,
  deserializeJournalRow,
  deserializeMemoryRow,
  deserializeMessageRow,
  deserializeMindMapRow,
  deserializePersonaRow,
  deserializeSoulRow,
  hydrateCloudStateIntoLocal,
  planLocalToCloudMigration,
  sanitizeUserSettingsForCloud,
  serializeCalendarEventRow,
  serializeChatBranchRow,
  serializeChatShortcutRow,
  serializeDiaryRow,
  serializeGroupMessageRow,
  serializeGroupRow,
  serializeJournalRow,
  serializeMemoryRow,
  serializeMessageRow,
  serializeMindMapRow,
  serializePersonaRow,
  serializeSoulRow,
  type CloudStateSnapshot,
} from './supabaseSyncUtils';

function makeTestSoul(overrides: Partial<Soul> = {}): Soul {
  const now = 1700000000000;
  return {
    id: 'soul-alpha',
    name: 'Aria',
    aliases: 'Ari',
    agePresence: 'Late 20s',
    tagline: 'Focused strategist',
    avatarUrl: 'https://cdn.example.com/aria.png',
    pronouns: 'she/her',
    relationship: 'Partner',
    category: 'Productivity',
    backstory: 'Helpful companion',
    worldview: 'Pragmatic optimist',
    astrologySign: 'Virgo',
    temperament: 'Calm & sharp',
    shadowTraits: 'Overworks quietly',
    keyMemories: 'Built the midnight workspace together',
    responseDirective: 'Keep replies grounded and crisp',
    exampleMessage: 'Already mapped out the next three moves.',
    greeting: 'Hey!',
    appearance: 'Warm amber eyes, black knitwear',
    traits: [{ label: 'Candid', locked: true }],
    interests: ['systems'],
    psychology: {
      emotionalBaseline: 'Steady',
      attachmentStyle: 'Secure',
      triggers: 'Unclear specs',
      stressResponse: 'Hyper-focus',
      copingMechanisms: 'Late-night walks',
      vices: 'Black coffee',
      lovesObsessions: 'Clean schemas',
      petPeeves: 'Silent failures',
      hardBoundaries: 'Zero fabrication',
    },
    cadence: {
      capitalization: 'natural',
      punctuation: 'standard',
      slangLevel: 'subtle',
      messageLength: 'balanced',
      emojiRestraint: 'rare',
      humorStyle: 'Dry wit',
      emotionalReactivity: 'Measured warmth',
      signatureMannerisms: 'Uses em-dashes when thinking',
    },
    learnedContext: 'Prefers concise architecture plans',
    sharedNotes: 'Ship checklist',
    authorsNote: 'Stay observant',
    mindMap: createEmptyMindMap(now),
    systemPromptOverride: '',
    dynamism: 0.7,
    voiceName: 'Kore',
    voiceStyle: 'Warm',
    vocalDelivery: 'Close-mic calm',
    voiceLanguage: 'en-US',
    clonedVoiceProfile: 'Measured alto cadence',
    avatarConfig: {
      hairColor: '#111111',
      skinTone: '#DFB699',
      eyeColor: '#4A3728',
      outfit: 'knit',
      accessory: 'none',
      room: 'studio',
      expression: 'neutral',
      portraitUrl: 'https://cdn.example.com/aria-portrait.webp',
      eyeY: 0.39,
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

test('serialize/deserialize round-trips Soul with full personality/settings, Messages, Groups, and MindMap', () => {
  const userId = 'user-123';
  const soul = makeTestSoul();
  const soulRow = serializeSoulRow(userId, soul);
  assert.equal(soulRow.user_id, userId);
  assert.equal(soulRow.id, 'soul-alpha');
  assert.equal(soulRow.category, 'Productivity');
  const soulBack = deserializeSoulRow(soulRow);
  assert.ok(soulBack);
  assert.equal(soulBack.permissions?.gmail, 'propose_actions');
  assert.equal(soulBack.voiceName, 'Kore');
  assert.equal(soulBack.psychology?.attachmentStyle, 'Secure');
  assert.equal(soulBack.cadence?.humorStyle, 'Dry wit');
  assert.equal(soulBack.avatarConfig.portraitUrl, 'https://cdn.example.com/aria-portrait.webp');
  assert.equal(soulBack.avatarConfig.eyeY, 0.39);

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

test('serialize/deserialize round-trips dedicated per-feature tables cleanly', () => {
  const userId = 'user-123';

  const mem: MemoryItem = {
    id: 'mem-1',
    soulId: 'soul-alpha',
    summary: 'Loves pour-over coffee',
    category: 'preference',
    tier: 'long',
    importance: 3,
    pinned: true,
    embedding: [0.1, 0.2, 0.3],
    createdAt: 1700000000000,
  };
  const memBack = deserializeMemoryRow(serializeMemoryRow(userId, mem));
  assert.deepEqual(memBack, mem);

  const globalJournal: JournalEntry = {
    id: 'jour-1',
    soulId: 'global',
    title: 'Midnight Studio Lore',
    keywords: ['studio', 'rain'],
    content: 'The studio overlooks a quiet alley.',
    photoUrl: 'https://cdn.example.com/studio.jpg',
    pinnedAlways: true,
    createdAt: 1700000000000,
  };
  const jourBack = deserializeJournalRow(serializeJournalRow(userId, globalJournal));
  assert.deepEqual(jourBack, globalJournal);

  const diary: DiaryEntry = {
    id: 'diary-1',
    soulId: 'soul-alpha',
    dateStr: '2026-12-07',
    title: 'Evening reflection',
    entry: 'Wrapped up the database plan calmly.',
    mood: 'grounded',
    createdAt: 1700000000000,
  };
  const diaryBack = deserializeDiaryRow(serializeDiaryRow(userId, diary));
  assert.deepEqual(diaryBack, diary);

  const cal: CalendarEvent = {
    id: 'cal-1',
    soulId: 'soul-alpha',
    title: 'Design sync',
    dateTimeISO: '2026-12-08T17:00:00Z',
    notes: 'Review schema',
    source: 'google',
    googleEventId: 'g-evt-99',
  };
  const calBack = deserializeCalendarEventRow(serializeCalendarEventRow(userId, cal));
  assert.deepEqual(calBack, cal);

  const branch: ChatBranch = {
    id: 'branch-1',
    soulId: 'soul-alpha',
    title: 'Alternate ending',
    messages: [
      {
        id: 'm1',
        role: 'user',
        variants: ['Let us rewind'],
        activeVariantIndex: 0,
        createdAt: 1700000000000,
      },
    ],
    createdAt: 1700000000000,
  };
  const branchBack = deserializeChatBranchRow(serializeChatBranchRow(userId, branch));
  assert.deepEqual(branchBack, branch);

  const persona: UserPersona = {
    id: 'persona-1',
    name: 'Alex',
    pronouns: 'they/them',
    bio: 'Systems builder',
    avatarUrl: 'https://cdn.example.com/alex.png',
  };
  const personaBack = deserializePersonaRow(serializePersonaRow(userId, persona));
  assert.deepEqual(personaBack, persona);

  const shortcut: ChatShortcut = {
    id: 'sc-1',
    label: 'Recap',
    command: '/recap',
    prompt: 'Summarize what we decided today.',
  };
  const scBack = deserializeChatShortcutRow(serializeChatShortcutRow(userId, shortcut));
  assert.deepEqual(scBack, shortcut);
});

test('sanitizeUserSettingsForCloud strips secrets and omits normalized feature lists', () => {
  const soul = makeTestSoul();
  const state: SoulEngineState = {
    ...INITIAL_SOUL_ENGINE_STATE,
    souls: [soul],
    activeSoulId: soul.id,
    memories: [
      {
        id: 'm1',
        soulId: soul.id,
        summary: 'Stored in dedicated table',
        category: 'fact',
        tier: 'medium',
        importance: 2,
        pinned: false,
        createdAt: 1700000000000,
      },
    ],
    settings: {
      ...INITIAL_SOUL_ENGINE_STATE.settings,
      notificationsEnabled: true,
      autoSpeak: true,
    },
    personalContext: {
      icsCalendar: {
        url: 'https://calendar.example.edu/schedule.ics',
        label: 'University',
        lastSynced: 1700000000000,
        cachedEvents: [
          {
            uid: '1',
            summary: 'Math',
            start: '2026-12-08T10:00:00Z',
            end: '2026-12-08T11:00:00Z',
          },
        ],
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
  assert.equal(json.includes('Stored in dedicated table'), false);
  assert.equal(payload.memories, undefined);
  assert.equal(payload.connectors.icsCalendar.url, 'https://calendar.example.edu/schedule.ics');
  assert.equal(payload.connectors.github.username, 'octocat');
  assert.equal(payload.connectors.customWebhook.url, 'https://api.example.com/context');
  assert.equal(payload.perSoulPermissions[soul.id]?.gmail, 'propose_actions');
  assert.equal(payload.appSettings.notificationsEnabled, true);
  assert.equal(payload.appSettings.autoSpeak, true);
});

test('planLocalToCloudMigration promotes missing items & legacy settings arrays with FK guard', () => {
  const userId = 'user-1';
  const localSoulNew = makeTestSoul({ id: 'soul-local', name: 'Local Nova' });
  const localSoulShared = makeTestSoul({ id: 'soul-shared', name: 'Local Version' });
  const remoteSoulShared = makeTestSoul({ id: 'soul-shared', name: 'Cloud Version' });

  const localState: SoulEngineState = {
    ...INITIAL_SOUL_ENGINE_STATE,
    souls: [localSoulNew, localSoulShared],
    activeSoulId: localSoulNew.id,
    memories: [
      {
        id: 'mem-valid',
        soulId: 'soul-local',
        summary: 'Valid local memory',
        category: 'fact',
        tier: 'medium',
        importance: 2,
        pinned: false,
        createdAt: 1700000000100,
      },
      {
        id: 'mem-orphan',
        soulId: 'soul-deleted-long-ago',
        summary: 'Should be skipped so FK never breaks',
        category: 'fact',
        tier: 'medium',
        importance: 1,
        pinned: false,
        createdAt: 1700000000100,
      },
    ],
    journals: [
      {
        id: 'jour-global',
        soulId: 'global',
        title: 'Global rule',
        keywords: ['world'],
        content: 'Shared across Souls',
        pinnedAlways: true,
        createdAt: 1700000000100,
      },
    ],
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
    memories: [],
    journals: [],
    diaries: [],
    calendarEvents: [],
    branches: [],
    personas: [],
    shortcuts: [],
    settingsRow: {
      appSettings: INITIAL_SOUL_ENGINE_STATE.settings,
      connectors: {
        icsCalendar: { url: '', label: '' },
        github: { username: '' },
        customWebhook: { url: '' },
      },
      perSoulPermissions: {},
      activeSoulId: 'soul-shared',
      activeGroupId: null,
      activePersonaId: 'persona-default',
      diaries: [
        {
          id: 'diary-legacy-promoted',
          soulId: 'soul-shared',
          dateStr: '2026-12-01',
          title: 'Legacy diary',
          entry: 'Promoted from settings jsonb',
          mood: 'calm',
          createdAt: 1700000000000,
        },
      ],
    },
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
  // FK guard kept valid memory & excluded orphan, kept global journal, and promoted legacy diary!
  assert.deepEqual(
    plan.memoriesToUpsert.map((m) => m.id),
    ['mem-valid']
  );
  assert.deepEqual(
    plan.journalsToUpsert.map((j) => j.id),
    ['jour-global']
  );
  assert.deepEqual(
    plan.diariesToUpsert.map((d) => d.id),
    ['diary-legacy-promoted']
  );

  // Hydrate merges dedicated tables + legacy settings without erasing local-only secrets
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
  assert.equal(hydrated.diaries[0].id, 'diary-legacy-promoted');
  assert.equal(hydrated.personalContext?.github.token, 'local-pat-kept');
  assert.equal(hydrated.personalContext?.customWebhook.bearerToken, 'local-bearer-kept');
  assert.equal(hydrated.personalContext?.localNotes.length, 1);
  assert.equal(hydrated.settings.autoSpeak, false);
});

test('classifySupabaseSyncError treats network/5xx as retryable and RLS/schema errors as fatal', () => {
  assert.equal(classifySupabaseSyncError({ message: 'Failed to fetch' }).retryable, true);
  assert.equal(classifySupabaseSyncError({ status: 503, message: 'Service unavailable' }).retryable, true);
  assert.equal(classifySupabaseSyncError({ code: '42501', message: 'new row violates row-level security' }).retryable, false);
  assert.equal(classifySupabaseSyncError({ code: '42P01', message: 'relation "public.souls" does not exist' }).retryable, false);
  assert.equal(classifySupabaseSyncError({ status: 401, message: 'JWT expired' }).retryable, false);
});
