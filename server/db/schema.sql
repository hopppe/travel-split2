-- EquiSplit backend schema (Neon Postgres). Idempotent: safe to run again.

create table if not exists users (
  id            text primary key,              -- Firebase uid for users migrated from 1.x, otherwise a random id
  name          text not null default '',
  email         text unique,                   -- stored lower-case
  password_hash text,                          -- scrypt; null for guests and legacy Firebase-password accounts
  firebase_uid  text unique,
  language      text not null default 'en',
  notifications boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Sign in with Apple / Google (added 2026-12-17).
alter table users add column if not exists apple_sub text unique;
alter table users add column if not exists google_sub text unique;
alter table users add column if not exists apple_refresh_token text; -- for revoking on account deletion

create table if not exists sessions (
  token_hash   text primary key,               -- sha256 of the bearer token
  user_id      text not null references users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
create index if not exists sessions_user_idx on sessions(user_id);

-- A group is one JSON document in the same shape the apps already use (Trip),
-- with an optimistic-concurrency version.
create table if not exists groups (
  id          text primary key,
  doc         jsonb not null,
  version     integer not null default 1,
  invite_code text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists groups_invite_code_idx on groups (lower(invite_code));
create index if not exists groups_updated_idx on groups (updated_at);

-- Who can see a group: every participant id and claimedByUserId (same as Trip.participantIds).
create table if not exists group_users (
  group_id text not null references groups(id) on delete cascade,
  user_id  text not null,
  primary key (group_id, user_id)
);
create index if not exists group_users_user_idx on group_users(user_id);

-- Expo push tokens (one user can have several devices).
create table if not exists push_tokens (
  token      text primary key,
  user_id    text not null references users(id) on delete cascade,
  platform   text not null,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on push_tokens(user_id);

-- Password reset links for accounts with an EquiSplit password (only the hash is stored).
create table if not exists password_resets (
  token_hash text primary key,
  user_id    text not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists password_resets_user_idx on password_resets(user_id);

-- One payment reminder per person pair per group every 12 hours.
create table if not exists reminders (
  group_id text not null,
  from_user text not null,
  to_user text not null,
  sent_at timestamptz not null default now(),
  primary key (group_id, from_user, to_user)
);
