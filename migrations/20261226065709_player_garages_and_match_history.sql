-- Authentication, including the email address, stays in Amplify Auth.
create table public.garages (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  driver text not null check (char_length(driver) between 1 and 14),
  model text not null check (char_length(model) between 1 and 32),
  looks jsonb not null default '{}' check (jsonb_typeof(looks) = 'object' and octet_length(looks::text) <= 16000)
);
alter table public.garages enable row level security;
grant select, insert, update on public.garages to authenticated;
create policy garage_read on public.garages for select to authenticated using (owner_id = (select auth.uid()));
create policy garage_insert on public.garages for insert to authenticated with check (owner_id = (select auth.uid()));
create policy garage_update on public.garages for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- A retry of a finished round has the same ID, even after a page reload.
create table public.fights (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  id uuid not null,
  played_at timestamptz not null default now(),
  category text not null check (category in ('computer','friends')),
  outcome text not null check (outcome in ('win','loss','draw')),
  model text not null check (char_length(model) between 1 and 32),
  arena text not null check (char_length(arena) between 1 and 40),
  mode text not null check (mode in ('knockout','teams','hill','moving','deathmatch')),
  knockouts integer not null check (knockouts between 0 and 10000),
  primary key (owner_id, id)
);
create index fights_latest on public.fights (owner_id, played_at desc);
alter table public.fights enable row level security;
grant select, insert on public.fights to authenticated;
create policy fight_read on public.fights for select to authenticated using (owner_id = (select auth.uid()));
create policy fight_insert on public.fights for insert to authenticated with check (owner_id = (select auth.uid()));

-- Evaluate the caller's row policies before calculating career totals.
create view public.records with (security_invoker = true) as
select owner_id, category, count(*)::int as played,
  (count(*) filter (where outcome = 'win'))::int as wins,
  (count(*) filter (where outcome = 'draw'))::int as draws,
  sum(knockouts)::int as knockouts
from public.fights group by owner_id, category;
grant select on public.records to authenticated;
