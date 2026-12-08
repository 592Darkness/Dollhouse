import {
  DEFAULT_SOUL_PERMISSIONS,
  type AppSettings,
  type CalendarEvent,
  type ChatBranch,
  type ChatMessage,
  type DiaryEntry,
  type GeminiModelId,
  type GroupRoom,
  type JournalEntry,
  type MemoryItem,
  type PersonalContextHubState,
  type ProposedActionState,
  type Soul,
  type SoulEngineState,
  type SoulServicePermissions,
} from '../types/soul';
import { normalizeMindMap } from './mindMapEngine';
import { normalizeCoreVoice } from '../constants/geminiVoices';
import { getSafeLocalStorage } from './safeStorage';

export const SOUL_ENGINE_STORAGE_KEY = 'soul_engine_state_v1';
export const LEGACY_DOLLHOUSE_STORAGE_KEYS = ['dollhouse_studio_v2', 'dollhouse_state_v1'];

function migrateMessage(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const role = m.role === 'doll' || m.role === 'soul' ? 'soul' : 'user';
  const variants = Array.isArray(m.variants)
    ? m.variants.map((v) => String(v ?? ''))
    : [String((m as { text?: unknown }).text || '')];
  const speakerSoulId =
    typeof m.speakerSoulId === 'string'
      ? m.speakerSoulId
      : typeof m.speakerDollId === 'string'
        ? m.speakerDollId
        : undefined;

  return {
    id: String(m.id || `msg-${Date.now()}`),
    role,
    ...(speakerSoulId ? { speakerSoulId } : {}),
    variants: variants.length > 0 ? variants : [''],
    activeVariantIndex: typeof m.activeVariantIndex === 'number' ? m.activeVariantIndex : 0,
    createdAt: typeof m.createdAt === 'number' ? m.createdAt : Date.now(),
    ...(typeof m.imageUrl === 'string' ? { imageUrl: m.imageUrl } : {}),
    ...(typeof m.videoUrl === 'string' ? { videoUrl: m.videoUrl } : {}),
    ...(typeof m.audioUrl === 'string' ? { audioUrl: m.audioUrl } : {}),
    ...(Array.isArray(m.reactions) ? { reactions: m.reactions.map(String) } : {}),
    ...(typeof m.replyToId === 'string' ? { replyToId: m.replyToId } : {}),
    ...(typeof m.isOOC === 'boolean' ? { isOOC: m.isOOC } : {}),
    ...(Array.isArray(m.sources)
      ? { sources: m.sources as Array<{ title: string; uri: string }> }
      : {}),
    ...(Array.isArray(m.urlPreviews)
      ? { urlPreviews: m.urlPreviews as ChatMessage['urlPreviews'] }
      : {}),
    ...(typeof m.thoughtBubble === 'string' ? { thoughtBubble: m.thoughtBubble } : {}),
    ...(Array.isArray(m.actionProposals)
      ? { actionProposals: m.actionProposals as ProposedActionState[] }
      : {}),
  };
}

function migrateSoul(raw: unknown, now: number): Soul | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const id = String(s.id || '').trim();
  const name = String(s.name || '').trim();
  if (!id || !name) return null;

  return {
    id,
    name,
    ...(typeof s.aliases === 'string' && s.aliases ? { aliases: s.aliases } : {}),
    ...(typeof s.agePresence === 'string' && s.agePresence
      ? { agePresence: s.agePresence }
      : {}),
    tagline: String(s.tagline || ''),
    avatarUrl: String(s.avatarUrl || ''),
    pronouns: String(s.pronouns || 'they/them'),
    relationship: String(s.relationship || 'Close Friend'),
    category: String(s.category || 'Custom'),
    backstory: String(s.backstory || ''),
    ...(typeof s.worldview === 'string' && s.worldview ? { worldview: s.worldview } : {}),
    ...(typeof s.astrologySign === 'string' && s.astrologySign
      ? { astrologySign: s.astrologySign }
      : {}),
    ...(typeof s.temperament === 'string' && s.temperament
      ? { temperament: s.temperament }
      : {}),
    ...(typeof s.shadowTraits === 'string' && s.shadowTraits
      ? { shadowTraits: s.shadowTraits }
      : {}),
    keyMemories: String(s.keyMemories || ''),
    responseDirective: String(s.responseDirective || ''),
    exampleMessage: String(s.exampleMessage || ''),
    greeting: String(s.greeting || ''),
    appearance: String(s.appearance || ''),
    traits: Array.isArray(s.traits)
      ? (s.traits as Soul['traits'])
      : [],
    interests: Array.isArray(s.interests) ? s.interests.map(String) : [],
    ...(s.psychology && typeof s.psychology === 'object'
      ? { psychology: s.psychology as Soul['psychology'] }
      : {}),
    ...(s.cadence && typeof s.cadence === 'object'
      ? { cadence: s.cadence as Soul['cadence'] }
      : {}),
    learnedContext: String(s.learnedContext || ''),
    sharedNotes: String(s.sharedNotes || ''),
    authorsNote: String(s.authorsNote || ''),
    mindMap: normalizeMindMap(s.mindMap, now),
    systemPromptOverride: String(s.systemPromptOverride || ''),
    dynamism: typeof s.dynamism === 'number' ? s.dynamism : 0.65,
    voiceName: normalizeCoreVoice(typeof s.voiceName === 'string' ? s.voiceName : undefined),
    voiceStyle: String(s.voiceStyle || 'Warm, natural conversational voice'),
    voiceLanguage: String(s.voiceLanguage || 'en-US'),
    ...(typeof s.clonedVoiceProfile === 'string'
      ? { clonedVoiceProfile: s.clonedVoiceProfile }
      : {}),
    avatarConfig: (() => {
      const rawCfg =
        s.avatarConfig && typeof s.avatarConfig === 'object'
          ? (s.avatarConfig as Record<string, unknown>)
          : {};
      const eyeY =
        typeof rawCfg.eyeY === 'number' && Number.isFinite(rawCfg.eyeY)
          ? Math.min(0.65, Math.max(0.18, rawCfg.eyeY))
          : undefined;
      const mouthY =
        typeof rawCfg.mouthY === 'number' && Number.isFinite(rawCfg.mouthY)
          ? Math.min(0.82, Math.max(0.38, rawCfg.mouthY))
          : undefined;
      return {
        hairColor: typeof rawCfg.hairColor === 'string' ? rawCfg.hairColor : '#3A2821',
        skinTone: typeof rawCfg.skinTone === 'string' ? rawCfg.skinTone : '#DFB699',
        eyeColor: typeof rawCfg.eyeColor === 'string' ? rawCfg.eyeColor : '#4A3728',
        outfit: (typeof rawCfg.outfit === 'string' ? rawCfg.outfit : 'knit') as Soul['avatarConfig']['outfit'],
        accessory: (typeof rawCfg.accessory === 'string' ? rawCfg.accessory : 'none') as Soul['avatarConfig']['accessory'],
        room: (typeof rawCfg.room === 'string' ? rawCfg.room : 'studio') as Soul['avatarConfig']['room'],
        expression: (typeof rawCfg.expression === 'string' ? rawCfg.expression : 'neutral') as Soul['avatarConfig']['expression'],
        ...(typeof rawCfg.portraitUrl === 'string' && rawCfg.portraitUrl
          ? { portraitUrl: rawCfg.portraitUrl }
          : {}),
        ...(typeof rawCfg.starterPortraitId === 'string' && rawCfg.starterPortraitId
          ? { starterPortraitId: rawCfg.starterPortraitId }
          : {}),
        ...(eyeY !== undefined ? { eyeY } : {}),
        ...(mouthY !== undefined ? { mouthY } : {}),
      };
    })(),
    proactive: (() => {
      const rawPro =
        s.proactive && typeof s.proactive === 'object'
          ? (s.proactive as Record<string, unknown>)
          : {};
      return {
        actOnItsOwn: Boolean(rawPro.actOnItsOwn),
        directive:
          typeof rawPro.directive === 'string' && rawPro.directive
            ? rawPro.directive
            : 'Send occasional brief, thoughtful check-ins based on recent topics.',
        frequencyMinutes:
          typeof rawPro.frequencyMinutes === 'number' && Number.isFinite(rawPro.frequencyMinutes)
            ? rawPro.frequencyMinutes
            : 0,
        quietStart: typeof rawPro.quietStart === 'string' ? rawPro.quietStart : '23:00',
        quietEnd: typeof rawPro.quietEnd === 'string' ? rawPro.quietEnd : '07:30',
        sleepStart: typeof rawPro.sleepStart === 'string' ? rawPro.sleepStart : '23:30',
        wakeTime: typeof rawPro.wakeTime === 'string' ? rawPro.wakeTime : '07:30',
        allowVoiceNotes: Boolean(rawPro.allowVoiceNotes),
        allowCalls: Boolean(rawPro.allowCalls),
        autoDiaryEnabled:
          typeof rawPro.autoDiaryEnabled === 'boolean' ? rawPro.autoDiaryEnabled : true,
        googleCalendarSync: Boolean(rawPro.googleCalendarSync),
      };
    })(),
    permissions: {
      ...DEFAULT_SOUL_PERMISSIONS,
      ...(s.permissions && typeof s.permissions === 'object'
        ? (s.permissions as Partial<SoulServicePermissions>)
        : {}),
    },
    createdAt: typeof s.createdAt === 'number' ? s.createdAt : now,
    updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : now,
  };
}

function normalizeModelId(rawModel: unknown): GeminiModelId {
  if (rawModel === 'gemini-4-hydrogen') return 'gemini-4-hydrogen';
  return 'gemini-3.1-flash-lite';
}

/**
 * Pure deterministic migration from legacy `dollhouse_studio_v2` (or partial `soul_engine_state_v1`)
 * into the canonical `SoulEngineState` schema. Zero dummy records are ever injected.
 */
export function migrateLegacyState(
  raw: unknown,
  fallback: SoulEngineState,
  now = Date.now()
): SoulEngineState {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;

  const rawSouls = Array.isArray(obj.souls)
    ? obj.souls
    : Array.isArray(obj.dolls)
      ? obj.dolls
      : [];
  const souls = rawSouls
    .map((item) => migrateSoul(item, now))
    .filter((s): s is Soul => Boolean(s));

  const rawActiveSoulId =
    typeof obj.activeSoulId === 'string'
      ? obj.activeSoulId
      : typeof obj.activeDollId === 'string'
        ? obj.activeDollId
        : '';
  const activeSoulId = souls.some((s) => s.id === rawActiveSoulId)
    ? rawActiveSoulId
    : souls[0]?.id || '';

  const threads: Record<string, ChatMessage[]> = {};
  if (obj.threads && typeof obj.threads === 'object') {
    for (const [k, list] of Object.entries(obj.threads as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      threads[k] = list
        .map(migrateMessage)
        .filter((m): m is ChatMessage => Boolean(m));
    }
  }

  const memories: MemoryItem[] = Array.isArray(obj.memories)
    ? obj.memories
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m) => ({
          id: String(m.id || `mem-${now}`),
          soulId: String(m.soulId || m.dollId || ''),
          summary: String(m.summary || ''),
          category: (m.category as MemoryItem['category']) || 'fact',
          tier: (m.tier as MemoryItem['tier']) || 'long',
          importance: (m.importance === 1 || m.importance === 2 || m.importance === 3
            ? m.importance
            : 2) as 1 | 2 | 3,
          pinned: Boolean(m.pinned),
          ...(Array.isArray(m.embedding) ? { embedding: m.embedding as number[] } : {}),
          createdAt: typeof m.createdAt === 'number' ? m.createdAt : now,
        }))
        .filter((m) => m.soulId && m.summary)
    : [];

  const diaries: DiaryEntry[] = Array.isArray(obj.diaries)
    ? obj.diaries
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .map((d) => ({
          id: String(d.id || `diary-${now}`),
          soulId: String(d.soulId || d.dollId || ''),
          dateStr: String(d.dateStr || ''),
          title: String(d.title || ''),
          entry: String(d.entry || ''),
          mood: String(d.mood || ''),
          createdAt: typeof d.createdAt === 'number' ? d.createdAt : now,
        }))
        .filter((d) => d.soulId && d.entry)
    : [];

  const journals: JournalEntry[] = Array.isArray(obj.journals)
    ? obj.journals
        .filter((j): j is Record<string, unknown> => Boolean(j && typeof j === 'object'))
        .map((j) => ({
          id: String(j.id || `jour-${now}`),
          soulId: String(j.soulId || j.dollId || 'global'),
          title: String(j.title || ''),
          keywords: Array.isArray(j.keywords) ? j.keywords.map(String) : [],
          content: String(j.content || ''),
          ...(typeof j.photoUrl === 'string' && j.photoUrl ? { photoUrl: j.photoUrl } : {}),
          pinnedAlways: Boolean(j.pinnedAlways),
          createdAt: typeof j.createdAt === 'number' ? j.createdAt : now,
        }))
        .filter((j) => j.title || j.content)
    : [];

  const calendarEvents: CalendarEvent[] = Array.isArray(obj.calendarEvents)
    ? obj.calendarEvents
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => ({
          id: String(c.id || `cal-${now}`),
          soulId: String(c.soulId || c.dollId || ''),
          title: String(c.title || ''),
          dateTimeISO: String(c.dateTimeISO || ''),
          notes: String(c.notes || ''),
          ...(c.source === 'google'
            ? { source: 'google' as const }
            : c.source === 'local'
              ? { source: 'local' as const }
              : {}),
          ...(typeof c.googleEventId === 'string' ? { googleEventId: c.googleEventId } : {}),
        }))
        .filter((c) => c.title)
    : [];

  const branches: ChatBranch[] = Array.isArray(obj.branches)
    ? obj.branches
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .map((b) => ({
          id: String(b.id || `branch-${now}`),
          soulId: String(b.soulId || b.dollId || ''),
          title: String(b.title || 'Saved thread'),
          messages: Array.isArray(b.messages)
            ? b.messages.map(migrateMessage).filter((m): m is ChatMessage => Boolean(m))
            : [],
          createdAt: typeof b.createdAt === 'number' ? b.createdAt : now,
        }))
        .filter((b) => b.soulId)
    : [];

  const groups: GroupRoom[] = Array.isArray(obj.groups)
    ? obj.groups
        .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
        .map((g) => {
          const soulIds = Array.isArray(g.soulIds)
            ? g.soulIds.map(String)
            : Array.isArray(g.dollIds)
              ? g.dollIds.map(String)
              : [];
          const focusSoulId =
            typeof g.focusSoulId === 'string'
              ? g.focusSoulId
              : typeof g.focusDollId === 'string'
                ? g.focusDollId
                : null;
          return {
            id: String(g.id || `group-${now}`),
            title: String(g.title || 'Group Chat'),
            soulIds,
            backstory: String(g.backstory || ''),
            directive: String(g.directive || ''),
            scenario: String(g.scenario || ''),
            turnMode:
              g.turnMode === 'round-robin' || g.turnMode === 'manual' ? g.turnMode : 'auto',
            focusSoulId: focusSoulId && soulIds.includes(focusSoulId) ? focusSoulId : null,
            messages: Array.isArray(g.messages)
              ? g.messages.map(migrateMessage).filter((m): m is ChatMessage => Boolean(m))
              : [],
            updatedAt: typeof g.updatedAt === 'number' ? g.updatedAt : now,
          };
        })
    : [];

  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Record<string, unknown>)
      : {};
  const settings: AppSettings = {
    ...fallback.settings,
    ...(rawSettings as Partial<AppSettings>),
    model: normalizeModelId(rawSettings.model),
    notificationsEnabled: Boolean(
      rawSettings.notificationsEnabled ?? fallback.settings.notificationsEnabled
    ),
    autoSpeak: Boolean(rawSettings.autoSpeak ?? fallback.settings.autoSpeak),
  };

  const personas =
    Array.isArray(obj.personas) && obj.personas.length > 0
      ? (obj.personas as SoulEngineState['personas'])
      : fallback.personas;
  const activePersonaId =
    typeof obj.activePersonaId === 'string' &&
    personas.some((p) => p.id === obj.activePersonaId)
      ? obj.activePersonaId
      : personas[0]?.id || fallback.activePersonaId;

  const shortcuts =
    Array.isArray(obj.shortcuts) && obj.shortcuts.length > 0
      ? (obj.shortcuts as SoulEngineState['shortcuts'])
      : fallback.shortcuts;

  const activeGroupId =
    typeof obj.activeGroupId === 'string' && groups.some((g) => g.id === obj.activeGroupId)
      ? obj.activeGroupId
      : null;

  const rawPersonal =
    obj.personalContext && typeof obj.personalContext === 'object'
      ? (obj.personalContext as Partial<PersonalContextHubState>)
      : {};
  const fallbackPersonal = fallback.personalContext || {
    icsCalendar: { url: '', label: '', cachedEvents: [] },
    github: { username: '', token: '' },
    localNotes: [],
    customWebhook: { url: '', bearerToken: '' },
  };

  const personalContext: PersonalContextHubState = {
    icsCalendar: {
      url: String(rawPersonal.icsCalendar?.url || ''),
      label: String(rawPersonal.icsCalendar?.label || ''),
      ...(typeof rawPersonal.icsCalendar?.lastSynced === 'number'
        ? { lastSynced: rawPersonal.icsCalendar.lastSynced }
        : {}),
      cachedEvents: Array.isArray(rawPersonal.icsCalendar?.cachedEvents)
        ? rawPersonal.icsCalendar.cachedEvents
        : [],
    },
    github: {
      username: String(rawPersonal.github?.username || ''),
      token: String(rawPersonal.github?.token || ''),
      ...(typeof rawPersonal.github?.lastSynced === 'number'
        ? { lastSynced: rawPersonal.github.lastSynced }
        : {}),
      ...(rawPersonal.github?.cachedData ? { cachedData: rawPersonal.github.cachedData } : {}),
    },
    localNotes: Array.isArray(rawPersonal.localNotes) ? rawPersonal.localNotes : fallbackPersonal.localNotes,
    customWebhook: {
      url: String(rawPersonal.customWebhook?.url || ''),
      bearerToken: String(rawPersonal.customWebhook?.bearerToken || ''),
      ...(typeof rawPersonal.customWebhook?.lastSynced === 'number'
        ? { lastSynced: rawPersonal.customWebhook.lastSynced }
        : {}),
      ...(typeof rawPersonal.customWebhook?.cachedData === 'string'
        ? { cachedData: rawPersonal.customWebhook.cachedData }
        : {}),
    },
  };

  return {
    souls,
    activeSoulId,
    threads,
    branches,
    memories,
    diaries,
    journals,
    calendarEvents,
    groups,
    activeGroupId,
    personas,
    activePersonaId,
    shortcuts,
    settings,
    personalContext,
  };
}

/**
 * Loads `soul_engine_state_v1` (or user-scoped key), or transparently migrates legacy `dollhouse_studio_v2`
 * from localStorage into the target key without dropping existing Souls or chats.
 */
export function loadAndMigrateSoulEngineState(
  fallback: SoulEngineState,
  storageKey: string = SOUL_ENGINE_STORAGE_KEY
): SoulEngineState {
  const storage = getSafeLocalStorage();
  if (!storage) return fallback;
  try {
    const currentRaw = storage.getItem(storageKey);
    if (currentRaw) {
      return migrateLegacyState(JSON.parse(currentRaw), fallback);
    }

    // If reading scoped user state for the first time, check if default storage key has state to inherit
    if (storageKey !== SOUL_ENGINE_STORAGE_KEY) {
      const defaultRaw = storage.getItem(SOUL_ENGINE_STORAGE_KEY);
      if (defaultRaw) {
        const inherited = migrateLegacyState(JSON.parse(defaultRaw), fallback);
        storage.setItem(storageKey, JSON.stringify(inherited));
        return inherited;
      }
    }

    for (const legacyKey of LEGACY_DOLLHOUSE_STORAGE_KEYS) {
      const legacyRaw = storage.getItem(legacyKey);
      if (!legacyRaw) continue;
      const migrated = migrateLegacyState(JSON.parse(legacyRaw), fallback);
      storage.setItem(storageKey, JSON.stringify(migrated));
      return migrated;
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export async function cleanupLegacyIndexedDbStores(): Promise<void> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const idb = window.indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (typeof idb.databases !== 'function') return;
    const dbs = await idb.databases();
    for (const db of dbs) {
      if (db.name && /dollhouse/i.test(db.name)) {
        idb.deleteDatabase(db.name);
      }
    }
  } catch {
    // ignore browser restrictions on indexedDB.databases()
  }
}
