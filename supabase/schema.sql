-- Ledger cloud schema. Run once in Supabase → SQL Editor → New query → Run.
-- One table holds every record (tasks, expenses, courses…) as JSON, one row per item,
-- so edits from different devices merge per item instead of overwriting each other.

create table if not exists public.records (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null,
  id         text not null,
  data       jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- The server stamps every write, so "what changed since my last sync?" is reliable
-- even if a device's clock is wrong.
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

-- Row Level Security: each signed-in user can only ever see and change their own rows.
alter table public.records enable row level security;

drop policy if exists "own rows" on public.records;
create policy "own rows" on public.records
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Newer Supabase projects don't grant table access automatically. Signed-in users need it;
-- the policy above still limits each of them to their own rows. Strangers (anon) get nothing.
grant select, insert, update, delete on public.records to authenticated;
revoke all on public.records from anon;

-- Live updates to your other open devices.
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null;
end $$;
