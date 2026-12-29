create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique,
  tz text not null,
  remind_hour smallint not null default 10,
  pushed_on date,
  created_at timestamptz not null default now()
);

create table if not exists friends (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts on delete cascade,
  name text not null,
  tint text not null,
  mark text not null,
  photo text,
  photo_v text,
  every smallint not null,
  unit text not null,
  note text not null default '',
  last_contact date not null,
  snoozed_until date,
  paused boolean not null default false,
  notified_on date,
  created_at timestamptz not null default now()
);
create index if not exists friends_account on friends (account_id);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  friend_id uuid not null references friends on delete cascade,
  title text not null,
  day date not null,
  notified boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists events_friend on events (friend_id, day);

-- sealed = encrypted push subscription, see vault.ts
create table if not exists devices (
  endpoint_hash text primary key,
  account_id uuid not null references accounts on delete cascade,
  sealed text not null,
  failures smallint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists devices_account on devices (account_id);
