-- Soul Engine Production Supabase Postgres Schema & Row Level Security (Part 3)
-- Run this script in your Supabase Project -> SQL Editor.

create extension if not exists pgcrypto;

-- 1. Authenticated user profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can manage own profile" on public.profiles;
create policy "Users can manage own profile"
  on public.profiles
  for all
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Souls (full Soul config, voice, VRM metadata, autonomous rules, permissions in data jsonb)
create table if not exists public.souls (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists souls_user_updated_idx
  on public.souls (user_id, updated_at desc);

alter table public.souls enable row level security;

drop policy if exists "Users can manage own souls" on public.souls;
create policy "Users can manage own souls"
  on public.souls
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. 1-on-1 Messages (ordered chronologically per soul_id)
create table if not exists public.messages (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  soul_id text not null,
  role text not null check (role in ('user', 'soul')),
  content text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint messages_soul_fk
    foreign key (user_id, soul_id)
    references public.souls(user_id, id)
    on delete cascade
);

create index if not exists messages_user_soul_created_idx
  on public.messages (user_id, soul_id, created_at asc);

alter table public.messages enable row level security;

drop policy if exists "Users can manage own messages" on public.messages;
create policy "Users can manage own messages"
  on public.messages
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Multi-Soul Group Rooms
create table if not exists public.groups (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists groups_user_updated_idx
  on public.groups (user_id, updated_at desc);

alter table public.groups enable row level security;

drop policy if exists "Users can manage own groups" on public.groups;
create policy "Users can manage own groups"
  on public.groups
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Group Chat Messages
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
  constraint group_messages_group_fk
    foreign key (user_id, group_id)
    references public.groups(user_id, id)
    on delete cascade
);

create index if not exists group_messages_user_group_created_idx
  on public.group_messages (user_id, group_id, created_at asc);

alter table public.group_messages enable row level security;

drop policy if exists "Users can manage own group messages" on public.group_messages;
create policy "Users can manage own group messages"
  on public.group_messages
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. Cumulative Mind Maps (unique per user_id + soul_id for upsert onConflict)
create table if not exists public.mind_maps (
  user_id uuid not null references auth.users(id) on delete cascade,
  soul_id text not null,
  mind_map jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, soul_id),
  constraint mind_maps_soul_fk
    foreign key (user_id, soul_id)
    references public.souls(user_id, id)
    on delete cascade
);

alter table public.mind_maps enable row level security;

drop policy if exists "Users can manage own mind maps" on public.mind_maps;
create policy "Users can manage own mind maps"
  on public.mind_maps
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 7. Non-secret User Settings & Synced Studio Preferences
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "Users can manage own settings" on public.user_settings;
create policy "Users can manage own settings"
  on public.user_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
