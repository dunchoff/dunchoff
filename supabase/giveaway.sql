-- Учасники розіграшів. Можна запускати повторно: дані не стираються.
-- Вписує лише адмін. Квитки за вікторину сюди не входять, сайт рахує їх сам через quiz_months.
begin;

create table if not exists public.giveaway_entries (
  year integer not null check (year between 2026 and 2100),
  month integer not null check (month in (3, 7, 12)),
  login text not null check (login <> '' and length(login) <= 50),
  name text not null check (name <> '' and length(name) <= 50),
  by_points boolean not null default false,
  by_sub boolean not null default false,
  by_gift boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (year, month, login)
);
alter table public.giveaway_entries enable row level security;
revoke all on public.giveaway_entries from anon, authenticated;
grant select on public.giveaway_entries to anon;
grant select, insert, update, delete on public.giveaway_entries to authenticated;

drop policy if exists "Public can read giveaway entries" on public.giveaway_entries;
create policy "Public can read giveaway entries" on public.giveaway_entries
  for select to anon, authenticated using (true);
drop policy if exists "Admin manages giveaway entries" on public.giveaway_entries;
create policy "Admin manages giveaway entries" on public.giveaway_entries
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Статус і переможець кожного розіграшу.
create table if not exists public.giveaway_draws (
  year integer not null check (year between 2026 and 2100),
  month integer not null check (month in (3, 7, 12)),
  status text not null default 'soon' check (status in ('soon', 'active', 'done')),
  winner text not null default '' check (length(winner) <= 50),
  primary key (year, month)
);
alter table public.giveaway_draws enable row level security;
revoke all on public.giveaway_draws from anon, authenticated;
grant select on public.giveaway_draws to anon;
grant select, insert, update, delete on public.giveaway_draws to authenticated;

drop policy if exists "Public can read giveaway draws" on public.giveaway_draws;
create policy "Public can read giveaway draws" on public.giveaway_draws
  for select to anon, authenticated using (true);
drop policy if exists "Admin manages giveaway draws" on public.giveaway_draws;
create policy "Admin manages giveaway draws" on public.giveaway_draws
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

commit;

notify pgrst, 'reload schema';
