import {
  DEFAULT_SOUL_PERMISSIONS,
  type AppSettings,
  type CalendarEvent,
  type ChatBranch,
  type ChatMessage,
  type ChatShortcut,
  type DiaryEntry,
  type GroupRoom,
  type JournalEntry,
  type MemoryItem,
  type MindMapState,
  type PersonalContextHubState,
  type Soul,
  type SoulEngineState,
  type SoulServicePermissions,
  type UserPersona,
} from '../types/soul';
import { normalizeMindMap } from './mindMapEngine';
import { getActiveMessageText } from './memoryEngine';

export interface SupabaseProfileRow {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string;
  updated_at: string;
}

export interface SupabaseSoulRow {
  id: string;
  user_id: string;
  name: string;
  data: Soul;
  created_at: string;
  updated_at: string;
}

export interface SupabaseMessageRow {
  id: string;
  user_id: string;
  soul_id: string;
  role: 'user' | 'soul';
  content: string;
  data: ChatMessage;
  created_at: string;
}

export interface SupabaseGroupRow {
  id: string;
  user_id: string;
  title: string;
  data: Omit<GroupRoom, 'messages'>;
  created_at: string;
  updated_at: string;
}

export interface SupabaseGroupMessageRow {
  id: string;
  user_id: string;
  group_id: string;
  role: 'user' | 'soul';
  speaker_soul_id: string | null;
  content: string;
  data: ChatMessage;
  created_at: string;
}

export interface SupabaseMindMapRow {
  user_id: string;
  soul_id: string;
  mind_map: MindMapState;
  updated_at: string;
}

/**
 * Non-secret settings JSONB persisted in `public.user_settings`.
 * Sensitive credentials (GitHub PAT, webhook Bearer token, Google OAuth tokens, Gemini API keys)
 * are strictly excluded and kept only in local browser storage.
 */
export interface CloudUserSettingsPayload {
  appSettings: AppSettings;
  connectors: {
    icsCalendar: {
      url: string;
      label: string;
      lastSynced?: number;
    };
    github: {
      username: string;
      lastSynced?: number;
    };
    customWebhook: {
      url: string;
      lastSynced?: number;
    };
  };
  perSoulPermissions: Record<string, SoulServicePermissions>;
  activeSoulId: string;
  activeGroupId: string | null;
  activePersonaId: string;
  personas: UserPersona[];
  shortcuts: ChatShortcut[];
  memories: MemoryItem[];
  diaries: DiaryEntry[];
  journals: JournalEntry[];
  calendarEvents: CalendarEvent[];
  branches: ChatBranch[];
}

export interface SupabaseUserSettingsRow {
  user_id: string;
  settings: CloudUserSettingsPayload;
  updated_at: string;
}

export interface CloudStateSnapshot {
  souls: Soul[];
  threads: Record<string, ChatMessage[]>;
  groups: GroupRoom[];
  mindMaps: Record<string, MindMapState>;
  settingsRow: CloudUserSettingsPayload | null;
}

export interface MigrationPlan {
  soulsToUpsert: SupabaseSoulRow[];
  mindMapsToUpsert: SupabaseMindMapRow[];
  messagesToUpsert: SupabaseMessageRow[];
  groupsToUpsert: SupabaseGroupRow[];
  groupMessagesToUpsert: SupabaseGroupMessageRow[];
  mergedSettings: CloudUserSettingsPayload | null;
  totalItems: number;
}

function toIso(ms?: number): string {
  const safe = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : Date.now();
  return new Date(safe).toISOString();
}

export function serializeSoulRow(userId: string, soul: Soul): SupabaseSoulRow {
  const normalized: Soul = {
    ...soul,
    permissions: {
      ...DEFAULT_SOUL_PERMISSIONS,
      ...(soul.permissions || {}),
    },
    mindMap: normalizeMindMap(soul.mindMap, soul.updatedAt || Date.now()),
  };
  return {
    id: soul.id,
    user_id: userId,
    name: soul.name,
    data: normalized,
    created_at: toIso(soul.createdAt),
    updated_at: toIso(soul.updatedAt),
  };
}

export function deserializeSoulRow(row: Partial<SupabaseSoulRow>): Soul | null {
  if (!row.data || typeof row.data !== 'object') return null;
  const raw = row.data as Soul;
  const id = String(raw.id || row.id || '').trim();
  const name = String(raw.name || row.name || '').trim();
  if (!id || !name) return null;

  const createdMs =
    typeof raw.createdAt === 'number'
      ? raw.createdAt
      : row.created_at
        ? Date.parse(row.created_at) || Date.now()
        : Date.now();
  const updatedMs =
    typeof raw.updatedAt === 'number'
      ? raw.updatedAt
      : row.updated_at
        ? Date.parse(row.updated_at) || createdMs
        : createdMs;

  return {
    ...raw,
    id,
    name,
    mindMap: normalizeMindMap(raw.mindMap, updatedMs),
    permissions: {
      ...DEFAULT_SOUL_PERMISSIONS,
      ...(raw.permissions || {}),
    },
    createdAt: createdMs,
    updatedAt: updatedMs,
  };
}

export function serializeMessageRow(
  userId: string,
  soulId: string,
  msg: ChatMessage
): SupabaseMessageRow {
  return {
    id: msg.id,
    user_id: userId,
    soul_id: soulId,
    role: msg.role === 'soul' ? 'soul' : 'user',
    content: getActiveMessageText(msg),
    data: msg,
    created_at: toIso(msg.createdAt),
  };
}

export function deserializeMessageRow(row: Partial<SupabaseMessageRow>): ChatMessage | null {
  if (row.data && typeof row.data === 'object') {
    const raw = row.data as ChatMessage;
    const id = String(raw.id || row.id || '').trim();
    if (!id) return null;
    const createdMs =
      typeof raw.createdAt === 'number'
        ? raw.createdAt
        : row.created_at
          ? Date.parse(row.created_at) || Date.now()
          : Date.now();
    const variants =
      Array.isArray(raw.variants) && raw.variants.length > 0
        ? raw.variants.map((v) => String(v ?? ''))
        : [String(row.content || '')];
    return {
      ...raw,
      id,
      role: raw.role === 'soul' || row.role === 'soul' ? 'soul' : 'user',
      variants,
      activeVariantIndex:
        typeof raw.activeVariantIndex === 'number' ? raw.activeVariantIndex : 0,
      createdAt: createdMs,
    };
  }

  if (!row.id) return null;
  return {
    id: String(row.id),
    role: row.role === 'soul' ? 'soul' : 'user',
    variants: [String(row.content || '')],
    activeVariantIndex: 0,
    createdAt: row.created_at ? Date.parse(row.created_at) || Date.now() : Date.now(),
  };
}

export function serializeGroupRow(userId: string, group: GroupRoom): SupabaseGroupRow {
  const { messages: _ignoredMessages, ...groupMeta } = group;
  return {
    id: group.id,
    user_id: userId,
    title: group.title,
    data: groupMeta,
    created_at: toIso(group.updatedAt),
    updated_at: toIso(group.updatedAt),
  };
}

export function deserializeGroupRow(
  row: Partial<SupabaseGroupRow>,
  messages: ChatMessage[] = []
): GroupRoom | null {
  if (!row.data || typeof row.data !== 'object') return null;
  const meta = row.data as Omit<GroupRoom, 'messages'>;
  const id = String(meta.id || row.id || '').trim();
  const title = String(meta.title || row.title || '').trim();
  if (!id || !title) return null;

  return {
    id,
    title,
    soulIds: Array.isArray(meta.soulIds) ? meta.soulIds.map(String) : [],
    backstory: String(meta.backstory || ''),
    directive: String(meta.directive || ''),
    scenario: String(meta.scenario || ''),
    turnMode:
      meta.turnMode === 'round-robin' || meta.turnMode === 'manual' ? meta.turnMode : 'auto',
    focusSoulId: meta.focusSoulId ? String(meta.focusSoulId) : null,
    messages,
    updatedAt:
      typeof meta.updatedAt === 'number'
        ? meta.updatedAt
        : row.updated_at
          ? Date.parse(row.updated_at) || Date.now()
          : Date.now(),
  };
}

export function serializeGroupMessageRow(
  userId: string,
  groupId: string,
  msg: ChatMessage
): SupabaseGroupMessageRow {
  return {
    id: msg.id,
    user_id: userId,
    group_id: groupId,
    role: msg.role === 'soul' ? 'soul' : 'user',
    speaker_soul_id: msg.speakerSoulId || null,
    content: getActiveMessageText(msg),
    data: msg,
    created_at: toIso(msg.createdAt),
  };
}

export function deserializeGroupMessageRow(
  row: Partial<SupabaseGroupMessageRow>
): ChatMessage | null {
  const msg = deserializeMessageRow(row);
  if (!msg) return null;
  if (!msg.speakerSoulId && row.speaker_soul_id) {
    return { ...msg, speakerSoulId: String(row.speaker_soul_id) };
  }
  return msg;
}

export function serializeMindMapRow(
  userId: string,
  soulId: string,
  mindMap: MindMapState
): SupabaseMindMapRow {
  const normalized = normalizeMindMap(mindMap, mindMap.lastUpdatedAt || Date.now());
  return {
    user_id: userId,
    soul_id: soulId,
    mind_map: normalized,
    updated_at: toIso(normalized.lastUpdatedAt),
  };
}

export function deserializeMindMapRow(row: Partial<SupabaseMindMapRow>): MindMapState | null {
  if (!row.mind_map || typeof row.mind_map !== 'object') return null;
  const fallbackMs = row.updated_at ? Date.parse(row.updated_at) || Date.now() : Date.now();
  return normalizeMindMap(row.mind_map, fallbackMs);
}

/**
 * Strips any sensitive tokens, bearer secrets, or local-only file blobs before syncing
 * user preferences and studio metadata to `public.user_settings`.
 */
export function sanitizeUserSettingsForCloud(state: SoulEngineState): CloudUserSettingsPayload {
  const perSoulPermissions: Record<string, SoulServicePermissions> = {};
  for (const soul of state.souls) {
    perSoulPermissions[soul.id] = {
      ...DEFAULT_SOUL_PERMISSIONS,
      ...(soul.permissions || {}),
    };
  }

  const personal = state.personalContext;
  return {
    appSettings: { ...state.settings },
    connectors: {
      icsCalendar: {
        url: String(personal?.icsCalendar?.url || '').trim(),
        label: String(personal?.icsCalendar?.label || '').trim(),
        ...(typeof personal?.icsCalendar?.lastSynced === 'number'
          ? { lastSynced: personal.icsCalendar.lastSynced }
          : {}),
      },
      github: {
        username: String(personal?.github?.username || '').trim(),
        ...(typeof personal?.github?.lastSynced === 'number'
          ? { lastSynced: personal.github.lastSynced }
          : {}),
      },
      customWebhook: {
        url: String(personal?.customWebhook?.url || '').trim(),
        ...(typeof personal?.customWebhook?.lastSynced === 'number'
          ? { lastSynced: personal.customWebhook.lastSynced }
          : {}),
      },
    },
    perSoulPermissions,
    activeSoulId: state.activeSoulId,
    activeGroupId: state.activeGroupId,
    activePersonaId: state.activePersonaId,
    personas: state.personas,
    shortcuts: state.shortcuts,
    memories: state.memories,
    diaries: state.diaries,
    journals: state.journals,
    calendarEvents: state.calendarEvents,
    branches: state.branches,
  };
}

function mergeById<T extends { id: string }>(remote: T[] = [], local: T[] = []): T[] {
  const seen = new Set(remote.map((item) => item.id));
  const missingLocal = local.filter((item) => !seen.has(item.id));
  return [...remote, ...missingLocal];
}

/**
 * Merges synced cloud state with browser-local state while preserving sensitive local tokens
 * (`github.token`, `customWebhook.bearerToken`, `localNotes`, cached connector payloads).
 */
export function hydrateCloudStateIntoLocal(
  remote: CloudStateSnapshot,
  localState: SoulEngineState
): SoulEngineState {
  const remoteSettings = remote.settingsRow;

  const souls = remote.souls.map((soul) => {
    const cloudMap = remote.mindMaps[soul.id];
    const cloudPerms = remoteSettings?.perSoulPermissions?.[soul.id];
    return {
      ...soul,
      mindMap: cloudMap ? normalizeMindMap(cloudMap, cloudMap.lastUpdatedAt) : soul.mindMap,
      permissions: {
        ...DEFAULT_SOUL_PERMISSIONS,
        ...(soul.permissions || {}),
        ...(cloudPerms || {}),
      },
    };
  });

  const localPersonal: PersonalContextHubState = localState.personalContext || {
    icsCalendar: { url: '', label: '', cachedEvents: [] },
    github: { username: '', token: '' },
    localNotes: [],
    customWebhook: { url: '', bearerToken: '' },
  };

  const personalContext: PersonalContextHubState = {
    icsCalendar: {
      ...localPersonal.icsCalendar,
      url: remoteSettings?.connectors?.icsCalendar?.url || localPersonal.icsCalendar.url,
      label: remoteSettings?.connectors?.icsCalendar?.label || localPersonal.icsCalendar.label || '',
      lastSynced:
        remoteSettings?.connectors?.icsCalendar?.lastSynced ?? localPersonal.icsCalendar.lastSynced,
    },
    github: {
      ...localPersonal.github,
      username: remoteSettings?.connectors?.github?.username || localPersonal.github.username,
      lastSynced:
        remoteSettings?.connectors?.github?.lastSynced ?? localPersonal.github.lastSynced,
      // Token strictly stays local!
      token: localPersonal.github.token || '',
    },
    localNotes: localPersonal.localNotes || [],
    customWebhook: {
      ...localPersonal.customWebhook,
      url: remoteSettings?.connectors?.customWebhook?.url || localPersonal.customWebhook.url,
      lastSynced:
        remoteSettings?.connectors?.customWebhook?.lastSynced ??
        localPersonal.customWebhook.lastSynced,
      // Bearer token strictly stays local!
      bearerToken: localPersonal.customWebhook.bearerToken || '',
    },
  };

  const activeSoulId =
    remoteSettings?.activeSoulId && souls.some((s) => s.id === remoteSettings.activeSoulId)
      ? remoteSettings.activeSoulId
      : souls[0]?.id || '';

  const activeGroupId =
    remoteSettings?.activeGroupId &&
    remote.groups.some((g) => g.id === remoteSettings.activeGroupId)
      ? remoteSettings.activeGroupId
      : null;

  const personas =
    remoteSettings?.personas && remoteSettings.personas.length > 0
      ? remoteSettings.personas
      : localState.personas;

  const activePersonaId =
    remoteSettings?.activePersonaId &&
    personas.some((p) => p.id === remoteSettings.activePersonaId)
      ? remoteSettings.activePersonaId
      : personas[0]?.id || localState.activePersonaId;

  return {
    ...localState,
    souls,
    activeSoulId,
    threads: remote.threads,
    groups: remote.groups,
    activeGroupId,
    personas,
    activePersonaId,
    shortcuts:
      remoteSettings?.shortcuts && remoteSettings.shortcuts.length > 0
        ? remoteSettings.shortcuts
        : localState.shortcuts,
    memories: remoteSettings?.memories ?? localState.memories,
    diaries: remoteSettings?.diaries ?? localState.diaries,
    journals: remoteSettings?.journals ?? localState.journals,
    calendarEvents: remoteSettings?.calendarEvents ?? localState.calendarEvents,
    branches: remoteSettings?.branches ?? localState.branches,
    settings: remoteSettings?.appSettings
      ? { ...localState.settings, ...remoteSettings.appSettings }
      : localState.settings,
    personalContext,
  };
}

/**
 * Computes a non-destructive one-time local-to-cloud migration diff:
 * only uploads local Souls, messages, groups, group messages, Mind Maps, and settings items
 * that do not yet exist in Supabase. Never overwrites existing remote rows.
 */
export function planLocalToCloudMigration(
  userId: string,
  localState: SoulEngineState,
  remote: CloudStateSnapshot
): MigrationPlan {
  const remoteSoulIds = new Set(remote.souls.map((s) => s.id));
  const soulsToUpsert: SupabaseSoulRow[] = [];
  const mindMapsToUpsert: SupabaseMindMapRow[] = [];

  for (const soul of localState.souls) {
    if (!remoteSoulIds.has(soul.id)) {
      soulsToUpsert.push(serializeSoulRow(userId, soul));
    }
    if (!remote.mindMaps[soul.id]) {
      mindMapsToUpsert.push(serializeMindMapRow(userId, soul.id, soul.mindMap));
    }
  }

  const messagesToUpsert: SupabaseMessageRow[] = [];
  for (const [soulId, msgs] of Object.entries(localState.threads)) {
    const remoteMsgIds = new Set((remote.threads[soulId] || []).map((m) => m.id));
    for (const msg of msgs) {
      if (!remoteMsgIds.has(msg.id)) {
        messagesToUpsert.push(serializeMessageRow(userId, soulId, msg));
      }
    }
  }

  const remoteGroupsById = new Map(remote.groups.map((g) => [g.id, g]));
  const groupsToUpsert: SupabaseGroupRow[] = [];
  const groupMessagesToUpsert: SupabaseGroupMessageRow[] = [];

  for (const group of localState.groups) {
    const existingGroup = remoteGroupsById.get(group.id);
    if (!existingGroup) {
      groupsToUpsert.push(serializeGroupRow(userId, group));
    }
    const remoteGroupMsgIds = new Set((existingGroup?.messages || []).map((m) => m.id));
    for (const msg of group.messages) {
      if (!remoteGroupMsgIds.has(msg.id)) {
        groupMessagesToUpsert.push(serializeGroupMessageRow(userId, group.id, msg));
      }
    }
  }

  const localPayload = sanitizeUserSettingsForCloud(localState);
  let mergedSettings: CloudUserSettingsPayload | null = null;

  if (!remote.settingsRow) {
    const hasLocalSettingsData =
      localState.souls.length > 0 ||
      localState.memories.length > 0 ||
      localState.journals.length > 0 ||
      localState.diaries.length > 0 ||
      localState.calendarEvents.length > 0 ||
      Boolean(localPayload.connectors.icsCalendar.url) ||
      Boolean(localPayload.connectors.github.username) ||
      Boolean(localPayload.connectors.customWebhook.url);
    if (hasLocalSettingsData) {
      mergedSettings = localPayload;
    }
  } else {
    const r = remote.settingsRow;
    const memories = mergeById(r.memories, localPayload.memories);
    const diaries = mergeById(r.diaries, localPayload.diaries);
    const journals = mergeById(r.journals, localPayload.journals);
    const calendarEvents = mergeById(r.calendarEvents, localPayload.calendarEvents);
    const branches = mergeById(r.branches, localPayload.branches);
    const personas = mergeById(r.personas, localPayload.personas);
    const shortcuts = mergeById(r.shortcuts, localPayload.shortcuts);

    const permissions = {
      ...localPayload.perSoulPermissions,
      ...r.perSoulPermissions,
    };

    const connectorsChanged =
      (!r.connectors?.icsCalendar?.url && Boolean(localPayload.connectors.icsCalendar.url)) ||
      (!r.connectors?.github?.username && Boolean(localPayload.connectors.github.username)) ||
      (!r.connectors?.customWebhook?.url && Boolean(localPayload.connectors.customWebhook.url));

    const listsGrew =
      memories.length !== r.memories.length ||
      diaries.length !== r.diaries.length ||
      journals.length !== r.journals.length ||
      calendarEvents.length !== r.calendarEvents.length ||
      branches.length !== r.branches.length ||
      personas.length !== r.personas.length ||
      shortcuts.length !== r.shortcuts.length ||
      Object.keys(permissions).length !== Object.keys(r.perSoulPermissions || {}).length ||
      connectorsChanged;

    if (listsGrew) {
      mergedSettings = {
        ...r,
        perSoulPermissions: permissions,
        connectors: {
          icsCalendar: {
            url: r.connectors?.icsCalendar?.url || localPayload.connectors.icsCalendar.url,
            label: r.connectors?.icsCalendar?.label || localPayload.connectors.icsCalendar.label,
            lastSynced:
              r.connectors?.icsCalendar?.lastSynced ?? localPayload.connectors.icsCalendar.lastSynced,
          },
          github: {
            username: r.connectors?.github?.username || localPayload.connectors.github.username,
            lastSynced:
              r.connectors?.github?.lastSynced ?? localPayload.connectors.github.lastSynced,
          },
          customWebhook: {
            url: r.connectors?.customWebhook?.url || localPayload.connectors.customWebhook.url,
            lastSynced:
              r.connectors?.customWebhook?.lastSynced ??
              localPayload.connectors.customWebhook.lastSynced,
          },
        },
        memories,
        diaries,
        journals,
        calendarEvents,
        branches,
        personas,
        shortcuts,
      };
    }
  }

  const totalItems =
    soulsToUpsert.length +
    mindMapsToUpsert.length +
    messagesToUpsert.length +
    groupsToUpsert.length +
    groupMessagesToUpsert.length +
    (mergedSettings ? 1 : 0);

  return {
    soulsToUpsert,
    mindMapsToUpsert,
    messagesToUpsert,
    groupsToUpsert,
    groupMessagesToUpsert,
    mergedSettings,
    totalItems,
  };
}

/**
 * Classifies Supabase / PostgREST errors so transient network failures retry cleanly
 * while auth, RLS policy, missing table, or constraint errors surface immediately.
 */
export function classifySupabaseSyncError(err: unknown): {
  retryable: boolean;
  message: string;
} {
  if (!err || typeof err !== 'object') {
    return { retryable: true, message: String(err || 'Unknown Supabase sync error') };
  }

  const rec = err as Record<string, unknown>;
  const code = String(rec.code || '');
  const status = typeof rec.status === 'number' ? rec.status : undefined;
  const message = String(rec.message || 'Supabase sync error');

  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    code === '42501' || // insufficient_privilege / RLS denied
    code === '42P01' || // undefined_table
    code === '42P10' || // invalid ON CONFLICT constraint
    code === '23503' || // foreign_key_violation
    code === '23505' || // unique_violation
    code.startsWith('PGRST')
  ) {
    return { retryable: false, message };
  }

  if (
    status === 408 ||
    status === 429 ||
    (status !== undefined && status >= 500) ||
    /fetch failed|failed to fetch|network|timeout|econnreset|etimedout/i.test(message)
  ) {
    return { retryable: true, message };
  }

  return { retryable: false, message };
}
