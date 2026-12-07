import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserProfileData } from './supabaseClient';
import type {
  ChatMessage,
  GroupRoom,
  MindMapState,
  Soul,
  SoulEngineState,
} from '../types/soul';
import {
  classifySupabaseSyncError,
  deserializeGroupMessageRow,
  deserializeGroupRow,
  deserializeMessageRow,
  deserializeMindMapRow,
  deserializeSoulRow,
  planLocalToCloudMigration,
  sanitizeUserSettingsForCloud,
  serializeGroupMessageRow,
  serializeGroupRow,
  serializeMessageRow,
  serializeMindMapRow,
  serializeSoulRow,
  type CloudStateSnapshot,
  type CloudUserSettingsPayload,
  type SupabaseGroupMessageRow,
  type SupabaseGroupRow,
  type SupabaseMessageRow,
  type SupabaseMindMapRow,
  type SupabaseSoulRow,
  type SupabaseUserSettingsRow,
} from '../utils/supabaseSyncUtils';

const MIGRATION_FLAG_PREFIX = 'soul_engine_cloud_migrated_v1_';

export const SUPABASE_SCHEMA_SQL = `-- Run in Supabase SQL Editor to enable Part 3 Cloud Persistence + RLS
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "Users can manage own profile" on public.profiles;
create policy "Users can manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create table if not exists public.souls (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.souls enable row level security;
drop policy if exists "Users can manage own souls" on public.souls;
create policy "Users can manage own souls" on public.souls
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.messages (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  soul_id text not null,
  role text not null check (role in ('user', 'soul')),
  content text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, soul_id) references public.souls(user_id, id) on delete cascade
);
create index if not exists messages_user_soul_created_idx on public.messages (user_id, soul_id, created_at asc);
alter table public.messages enable row level security;
drop policy if exists "Users can manage own messages" on public.messages;
create policy "Users can manage own messages" on public.messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.groups (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.groups enable row level security;
drop policy if exists "Users can manage own groups" on public.groups;
create policy "Users can manage own groups" on public.groups
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.group_messages (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id text not null,
  role text not null check (role in ('user', 'soul')),
  speaker_soul_id text,
  content text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, group_id) references public.groups(user_id, id) on delete cascade
);
create index if not exists group_messages_user_group_created_idx on public.group_messages (user_id, group_id, created_at asc);
alter table public.group_messages enable row level security;
drop policy if exists "Users can manage own group messages" on public.group_messages;
create policy "Users can manage own group messages" on public.group_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.mind_maps (
  user_id uuid not null references auth.users(id) on delete cascade,
  soul_id text not null,
  mind_map jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, soul_id),
  foreign key (user_id, soul_id) references public.souls(user_id, id) on delete cascade
);
alter table public.mind_maps enable row level security;
drop policy if exists "Users can manage own mind maps" on public.mind_maps;
create policy "Users can manage own mind maps" on public.mind_maps
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
drop policy if exists "Users can manage own settings" on public.user_settings;
create policy "Users can manage own settings" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);`;

async function withSupabaseRetry<T>(operation: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (err) {
      lastErr = err;
      const classified = classifySupabaseSyncError(err);
      if (!classified.retryable || attempt >= maxAttempts) {
        throw new Error(classified.message);
      }
      const backoffMs = Math.min(4000, 350 * Math.pow(2, attempt - 1));
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw new Error(classifySupabaseSyncError(lastErr).message);
}

function assertNoError(result: { error: unknown | null }) {
  if (result.error) {
    throw result.error;
  }
}

export function hasCompletedCloudMigration(userId: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return window.localStorage.getItem(`${MIGRATION_FLAG_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

export function markCloudMigrationCompleted(userId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${MIGRATION_FLAG_PREFIX}${userId}`, '1');
  } catch {
    // ignore storage errors
  }
}

export async function upsertUserProfile(
  client: SupabaseClient,
  profile: UserProfileData
): Promise<void> {
  await withSupabaseRetry(async () => {
    const res = await client.from('profiles').upsert(
      {
        id: profile.id,
        email: profile.email,
        full_name: profile.fullName,
        avatar_url: profile.avatarUrl,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    assertNoError(res);
  });
}

export async function fetchUserCloudState(
  client: SupabaseClient,
  userId: string
): Promise<CloudStateSnapshot> {
  return withSupabaseRetry(async () => {
    const [soulsRes, messagesRes, groupsRes, groupMessagesRes, mindMapsRes, settingsRes] =
      await Promise.all([
        client
          .from('souls')
          .select('id, user_id, name, data, created_at, updated_at')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false }),
        client
          .from('messages')
          .select('id, user_id, soul_id, role, content, data, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: true }),
        client
          .from('groups')
          .select('id, user_id, title, data, created_at, updated_at')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false }),
        client
          .from('group_messages')
          .select('id, user_id, group_id, role, speaker_soul_id, content, data, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: true }),
        client
          .from('mind_maps')
          .select('user_id, soul_id, mind_map, updated_at')
          .eq('user_id', userId),
        client
          .from('user_settings')
          .select('user_id, settings, updated_at')
          .eq('user_id', userId)
          .maybeSingle(),
      ]);

    assertNoError(soulsRes);
    assertNoError(messagesRes);
    assertNoError(groupsRes);
    assertNoError(groupMessagesRes);
    assertNoError(mindMapsRes);
    assertNoError(settingsRes);

    const souls: Soul[] = ((soulsRes.data || []) as SupabaseSoulRow[])
      .map(deserializeSoulRow)
      .filter((s): s is Soul => Boolean(s));

    const threads: Record<string, ChatMessage[]> = {};
    for (const row of (messagesRes.data || []) as SupabaseMessageRow[]) {
      const msg = deserializeMessageRow(row);
      if (!msg || !row.soul_id) continue;
      if (!threads[row.soul_id]) {
        threads[row.soul_id] = [];
      }
      threads[row.soul_id].push(msg);
    }
    for (const soulId of Object.keys(threads)) {
      threads[soulId].sort((a, b) => a.createdAt - b.createdAt);
    }

    const groupMsgsMap: Record<string, ChatMessage[]> = {};
    for (const row of (groupMessagesRes.data || []) as SupabaseGroupMessageRow[]) {
      const msg = deserializeGroupMessageRow(row);
      if (!msg || !row.group_id) continue;
      if (!groupMsgsMap[row.group_id]) {
        groupMsgsMap[row.group_id] = [];
      }
      groupMsgsMap[row.group_id].push(msg);
    }
    for (const groupId of Object.keys(groupMsgsMap)) {
      groupMsgsMap[groupId].sort((a, b) => a.createdAt - b.createdAt);
    }

    const groups: GroupRoom[] = ((groupsRes.data || []) as SupabaseGroupRow[])
      .map((row) => deserializeGroupRow(row, groupMsgsMap[row.id] || []))
      .filter((g): g is GroupRoom => Boolean(g));

    const mindMaps: Record<string, MindMapState> = {};
    for (const row of (mindMapsRes.data || []) as SupabaseMindMapRow[]) {
      const parsed = deserializeMindMapRow(row);
      if (parsed && row.soul_id) {
        mindMaps[row.soul_id] = parsed;
      }
    }

    const settingsRow = settingsRes.data
      ? ((settingsRes.data as SupabaseUserSettingsRow).settings ?? null)
      : null;

    return {
      souls,
      threads,
      groups,
      mindMaps,
      settingsRow,
    };
  });
}

async function upsertInChunks<T>(
  client: SupabaseClient,
  table: string,
  rows: T[],
  onConflict: string,
  chunkSize = 100
): Promise<void> {
  for (let i = 0; i < rows.length; i += chunkSize) {
    const slice = rows.slice(i, i + chunkSize);
    await withSupabaseRetry(async () => {
      const res = await client.from(table).upsert(slice as never[], { onConflict });
      assertNoError(res);
    });
  }
}

export async function runFirstTimeLocalMigration(
  client: SupabaseClient,
  userId: string,
  localState: SoulEngineState,
  remoteSnapshot: CloudStateSnapshot
): Promise<{ snapshot: CloudStateSnapshot; migratedItems: number }> {
  const plan = planLocalToCloudMigration(userId, localState, remoteSnapshot);
  if (plan.totalItems === 0) {
    markCloudMigrationCompleted(userId);
    return { snapshot: remoteSnapshot, migratedItems: 0 };
  }

  if (plan.soulsToUpsert.length > 0) {
    await upsertInChunks(client, 'souls', plan.soulsToUpsert, 'user_id,id');
  }
  if (plan.mindMapsToUpsert.length > 0) {
    await upsertInChunks(client, 'mind_maps', plan.mindMapsToUpsert, 'user_id,soul_id');
  }
  if (plan.messagesToUpsert.length > 0) {
    await upsertInChunks(client, 'messages', plan.messagesToUpsert, 'user_id,id');
  }
  if (plan.groupsToUpsert.length > 0) {
    await upsertInChunks(client, 'groups', plan.groupsToUpsert, 'user_id,id');
  }
  if (plan.groupMessagesToUpsert.length > 0) {
    await upsertInChunks(client, 'group_messages', plan.groupMessagesToUpsert, 'user_id,id');
  }
  if (plan.mergedSettings) {
    await upsertUserSettings(client, userId, plan.mergedSettings);
  }

  markCloudMigrationCompleted(userId);
  const refreshed = await fetchUserCloudState(client, userId);
  return { snapshot: refreshed, migratedItems: plan.totalItems };
}

export async function upsertSoul(
  client: SupabaseClient,
  userId: string,
  soul: Soul
): Promise<void> {
  const row = serializeSoulRow(userId, soul);
  await withSupabaseRetry(async () => {
    const res = await client.from('souls').upsert(row, { onConflict: 'user_id,id' });
    assertNoError(res);
  });
}

export async function deleteSoulCascade(
  client: SupabaseClient,
  userId: string,
  soulId: string
): Promise<void> {
  await withSupabaseRetry(async () => {
    const msgRes = await client
      .from('messages')
      .delete()
      .eq('user_id', userId)
      .eq('soul_id', soulId);
    assertNoError(msgRes);

    const mindRes = await client
      .from('mind_maps')
      .delete()
      .eq('user_id', userId)
      .eq('soul_id', soulId);
    assertNoError(mindRes);

    const soulRes = await client
      .from('souls')
      .delete()
      .eq('user_id', userId)
      .eq('id', soulId);
    assertNoError(soulRes);
  });
}

export async function insertMessage(
  client: SupabaseClient,
  userId: string,
  soulId: string,
  msg: ChatMessage
): Promise<void> {
  const row = serializeMessageRow(userId, soulId, msg);
  await withSupabaseRetry(async () => {
    const res = await client.from('messages').upsert(row, { onConflict: 'user_id,id' });
    assertNoError(res);
  });
}

export async function upsertMessage(
  client: SupabaseClient,
  userId: string,
  soulId: string,
  msg: ChatMessage
): Promise<void> {
  return insertMessage(client, userId, soulId, msg);
}

export async function deleteMessageRow(
  client: SupabaseClient,
  userId: string,
  messageId: string
): Promise<void> {
  await withSupabaseRetry(async () => {
    const res = await client
      .from('messages')
      .delete()
      .eq('user_id', userId)
      .eq('id', messageId);
    assertNoError(res);
  });
}

export async function clearSoulMessages(
  client: SupabaseClient,
  userId: string,
  soulId: string,
  replacementMessages: ChatMessage[] = []
): Promise<void> {
  await withSupabaseRetry(async () => {
    const delRes = await client
      .from('messages')
      .delete()
      .eq('user_id', userId)
      .eq('soul_id', soulId);
    assertNoError(delRes);
  });

  if (replacementMessages.length > 0) {
    const rows = replacementMessages.map((m) => serializeMessageRow(userId, soulId, m));
    await upsertInChunks(client, 'messages', rows, 'user_id,id');
  }
}

export async function upsertGroup(
  client: SupabaseClient,
  userId: string,
  group: GroupRoom
): Promise<void> {
  const row = serializeGroupRow(userId, group);
  await withSupabaseRetry(async () => {
    const res = await client.from('groups').upsert(row, { onConflict: 'user_id,id' });
    assertNoError(res);
  });
}

export async function deleteGroupCascade(
  client: SupabaseClient,
  userId: string,
  groupId: string
): Promise<void> {
  await withSupabaseRetry(async () => {
    const msgRes = await client
      .from('group_messages')
      .delete()
      .eq('user_id', userId)
      .eq('group_id', groupId);
    assertNoError(msgRes);

    const groupRes = await client
      .from('groups')
      .delete()
      .eq('user_id', userId)
      .eq('id', groupId);
    assertNoError(groupRes);
  });
}

export async function insertGroupMessage(
  client: SupabaseClient,
  userId: string,
  groupId: string,
  msg: ChatMessage
): Promise<void> {
  const row = serializeGroupMessageRow(userId, groupId, msg);
  await withSupabaseRetry(async () => {
    const res = await client.from('group_messages').upsert(row, { onConflict: 'user_id,id' });
    assertNoError(res);
  });
}

export async function upsertGroupMessage(
  client: SupabaseClient,
  userId: string,
  groupId: string,
  msg: ChatMessage
): Promise<void> {
  return insertGroupMessage(client, userId, groupId, msg);
}

export async function deleteGroupMessageRow(
  client: SupabaseClient,
  userId: string,
  messageId: string
): Promise<void> {
  await withSupabaseRetry(async () => {
    const res = await client
      .from('group_messages')
      .delete()
      .eq('user_id', userId)
      .eq('id', messageId);
    assertNoError(res);
  });
}

export async function clearGroupMessagesRemote(
  client: SupabaseClient,
  userId: string,
  groupId: string,
  replacementMessages: ChatMessage[] = []
): Promise<void> {
  await withSupabaseRetry(async () => {
    const res = await client
      .from('group_messages')
      .delete()
      .eq('user_id', userId)
      .eq('group_id', groupId);
    assertNoError(res);
  });

  if (replacementMessages.length > 0) {
    const rows = replacementMessages.map((m) => serializeGroupMessageRow(userId, groupId, m));
    await upsertInChunks(client, 'group_messages', rows, 'user_id,id');
  }
}

export async function upsertMindMap(
  client: SupabaseClient,
  userId: string,
  soulId: string,
  mindMap: MindMapState
): Promise<void> {
  const row = serializeMindMapRow(userId, soulId, mindMap);
  await withSupabaseRetry(async () => {
    const res = await client
      .from('mind_maps')
      .upsert(row, { onConflict: 'user_id,soul_id' });
    assertNoError(res);
  });
}

export async function upsertUserSettings(
  client: SupabaseClient,
  userId: string,
  payload: CloudUserSettingsPayload
): Promise<void> {
  await withSupabaseRetry(async () => {
    const res = await client.from('user_settings').upsert(
      {
        user_id: userId,
        settings: payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    assertNoError(res);
  });
}

export async function syncFullBackupSnapshotToCloud(
  client: SupabaseClient,
  userId: string,
  state: SoulEngineState
): Promise<void> {
  if (state.souls.length > 0) {
    await upsertInChunks(
      client,
      'souls',
      state.souls.map((s) => serializeSoulRow(userId, s)),
      'user_id,id'
    );
    await upsertInChunks(
      client,
      'mind_maps',
      state.souls.map((s) => serializeMindMapRow(userId, s.id, s.mindMap)),
      'user_id,soul_id'
    );
  }
  const msgRows: SupabaseMessageRow[] = [];
  for (const [soulId, msgs] of Object.entries(state.threads)) {
    for (const m of msgs) {
      msgRows.push(serializeMessageRow(userId, soulId, m));
    }
  }
  if (msgRows.length > 0) {
    await upsertInChunks(client, 'messages', msgRows, 'user_id,id');
  }
  if (state.groups.length > 0) {
    await upsertInChunks(
      client,
      'groups',
      state.groups.map((g) => serializeGroupRow(userId, g)),
      'user_id,id'
    );
    const gMsgRows: SupabaseGroupMessageRow[] = [];
    for (const g of state.groups) {
      for (const m of g.messages) {
        gMsgRows.push(serializeGroupMessageRow(userId, g.id, m));
      }
    }
    if (gMsgRows.length > 0) {
      await upsertInChunks(client, 'group_messages', gMsgRows, 'user_id,id');
    }
  }
  await upsertUserSettings(client, userId, sanitizeUserSettingsForCloud(state));
}
