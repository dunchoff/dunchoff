-- Топ вікторини. Можна запускати повторно: бали й ключ не стираються.
-- У результаті першого запуску буде секретний ключ. Скопіюй його у файл secret.js у папці вікторини.
begin;

-- Кожна перемога окремим рядком, щоб рахувати топ і за місяць, і за весь час.
create table if not exists public.quiz_wins (
  id uuid primary key,
  login text not null,
  name text not null,
  points integer not null check (points > 0),
  won_at timestamptz not null
);
create index if not exists quiz_wins_won_at_idx on public.quiz_wins (won_at);
alter table public.quiz_wins enable row level security;
revoke all on public.quiz_wins from anon, authenticated;

-- Сам ключ не зберігається, лише його відбиток. reset_at - коли бали обнуляли востаннє.
create table if not exists public.quiz_settings (
  id text primary key check (id = 'main'),
  secret_hash text not null,
  reset_at timestamptz not null default '-infinity'
);
alter table public.quiz_settings enable row level security;
revoke all on public.quiz_settings from anon, authenticated;

-- Коли обнуляли бали. Обнулення діє лише на свій місяць, тому квитки за минулі місяці не зникають.
create table if not exists public.quiz_resets (at timestamptz primary key);
alter table public.quiz_resets enable row level security;
revoke all on public.quiz_resets from anon, authenticated;
insert into public.quiz_resets (at)
select reset_at from public.quiz_settings where reset_at > '-infinity'
on conflict (at) do nothing;

-- Приймає бали від вікторини. Без правильного ключа нічого не робить.
create or replace function public.quiz_sync(p_secret text, p_wins jsonb default '[]', p_reset_at timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  added integer;
begin
  if not exists (
    select 1 from public.quiz_settings
    where secret_hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'Неправильний ключ вікторини' using errcode = '42501';
  end if;

  if p_reset_at is not null then
    -- Без where Supabase відхиляє зміни, надіслані через API.
    update public.quiz_settings set reset_at = greatest(reset_at, least(p_reset_at, now())) where id = 'main';
    insert into public.quiz_resets (at) values (least(p_reset_at, now())) on conflict (at) do nothing;
  end if;

  -- Повторно надісланий бал має той самий id, тому двічі не зарахується.
  insert into public.quiz_wins (id, login, name, points, won_at)
  select win.id, lower(win.login), left(coalesce(nullif(win.name, ''), win.login), 50),
    least(win.points, 100000), least(win.won_at, now())
  from jsonb_to_recordset(p_wins) as win(id uuid, login text, name text, points integer, won_at timestamptz)
  where win.id is not null and win.login ~* '^[a-z0-9_]{1,25}$' and win.points > 0 and win.won_at is not null
  on conflict (id) do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

-- Перші 20 місць і місце одного глядача. Це бачать усі відвідувачі сайту.
create or replace function public.quiz_board(p_month boolean default false, p_login text default '')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with players as (
    select login, (array_agg(name order by won_at desc))[1] as name, sum(points) as points
    from public.quiz_wins
    where won_at > (select reset_at from public.quiz_settings where id = 'main')
      and (not p_month or won_at >= date_trunc('month', now() at time zone 'Europe/Kiev') at time zone 'Europe/Kiev')
    group by login
  ), ranked as (
    select rank() over (order by points desc) as place, login, name, points from players
  )
  select jsonb_build_object(
    'players', (select count(*) from ranked),
    'top', coalesce((select jsonb_agg(to_jsonb(best)) from (select * from ranked order by place, login limit 20) as best), '[]'::jsonb),
    'me', (
      select to_jsonb(ranked) from ranked
      where p_login <> '' and (login = lower(p_login) or lower(name) = lower(p_login))
      order by (login = lower(p_login)) desc limit 1
    )
  );
$$;

-- Топ за вибраний місяць. Обнулення враховуються так само, як у quiz_months,
-- і за однакових балів вище той, хто набрав їх раніше.
create or replace function public.quiz_month_board(p_year integer, p_month integer, p_login text default '')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with period as (
    select make_timestamp(p_year, p_month, 1, 0, 0, 0) at time zone 'Europe/Kiev' as starts,
      (make_timestamp(p_year, p_month, 1, 0, 0, 0) + interval '1 month') at time zone 'Europe/Kiev' as ends
    where p_year between 2000 and 2100 and p_month between 1 and 12
  ), players as (
    select win.login, (array_agg(win.name order by win.won_at desc))[1] as name,
      sum(win.points) as points, max(win.won_at) as reached
    from period
    join public.quiz_wins as win on win.won_at >= period.starts and win.won_at < period.ends
    where win.won_at > coalesce(
      (select max(at) from public.quiz_resets where at >= period.starts and at < period.ends), '-infinity')
    group by win.login
  ), ranked as (
    select rank() over (order by points desc) as place, login, name, points, reached from players
  )
  select jsonb_build_object(
    'players', (select count(*) from ranked),
    'top', coalesce((
      select jsonb_agg(to_jsonb(best) - 'reached' order by best.place, best.reached, best.login)
      from (select * from ranked order by place, reached, login limit 20) as best
    ), '[]'::jsonb),
    'me', (
      select to_jsonb(ranked) - 'reached' from ranked
      where p_login <> '' and (login = lower(p_login) or lower(name) = lower(p_login))
      order by (login = lower(p_login)) desc limit 1
    )
  );
$$;

-- Хто перший у кожному місяці року. Для сторінки розіграшів.
-- За однакових балів перший той, хто набрав їх раніше.
create or replace function public.quiz_months(p_year integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with months as (
    select month,
      make_timestamp(p_year, month, 1, 0, 0, 0) at time zone 'Europe/Kiev' as starts,
      (make_timestamp(p_year, month, 1, 0, 0, 0) + interval '1 month') at time zone 'Europe/Kiev' as ends
    from generate_series(1, 12) as month
    where p_year between 2000 and 2100
  ), players as (
    select months.month, win.login, (array_agg(win.name order by win.won_at desc))[1] as name,
      sum(win.points) as points, max(win.won_at) as reached
    from months
    join public.quiz_wins as win on win.won_at >= months.starts and win.won_at < months.ends
    where win.won_at > coalesce(
      (select max(at) from public.quiz_resets where at >= months.starts and at < months.ends), '-infinity')
    group by months.month, win.login
  ), leaders as (
    select distinct on (month) month, login, name, points
    from players order by month, points desc, reached, login
  )
  select coalesce(jsonb_agg(to_jsonb(leaders) order by month), '[]'::jsonb) from leaders;
$$;

-- Рейтинг для щоденної резервної копії: сума балів кожного гравця за кожен місяць.
-- last_at зберігає, хто набрав бали раніше. Щоб відновити, досить додати ці рядки назад у quiz_wins.
create or replace function public.quiz_backup()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with wins as (
    select *, date_trunc('month', won_at at time zone 'Europe/Kiev') as month from public.quiz_wins
  ), resets as (
    select date_trunc('month', at at time zone 'Europe/Kiev') as month, max(at) as at
    from public.quiz_resets group by 1
  ), totals as (
    select to_char(wins.month, 'YYYY-MM') as month, wins.login,
      (array_agg(wins.name order by wins.won_at desc))[1] as name,
      sum(wins.points) as points, max(wins.won_at) as last_at
    from wins left join resets on resets.month = wins.month
    where resets.at is null or wins.won_at > resets.at
    group by wins.month, wins.login
  )
  select jsonb_build_object(
    'scores', coalesce((select jsonb_agg(to_jsonb(totals) order by month, login) from totals), '[]'::jsonb),
    'resets', coalesce((select jsonb_agg(at order by at) from public.quiz_resets), '[]'::jsonb)
  );
$$;

revoke all on function public.quiz_sync(text, jsonb, timestamptz) from public;
revoke all on function public.quiz_board(boolean, text) from public;
revoke all on function public.quiz_months(integer) from public;
revoke all on function public.quiz_backup() from public;
revoke all on function public.quiz_month_board(integer, integer, text) from public;
grant execute on function public.quiz_sync(text, jsonb, timestamptz) to anon, authenticated;
grant execute on function public.quiz_board(boolean, text) to anon, authenticated;
grant execute on function public.quiz_months(integer) to anon, authenticated;
grant execute on function public.quiz_backup() to anon, authenticated;
grant execute on function public.quiz_month_board(integer, integer, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Результат: секретний ключ. Показується лише один раз.
-- Якщо загубиш його: виконай «delete from public.quiz_settings;» і запусти цей файл ще раз. Бали залишаться.
with fresh as (
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as secret
), saved as (
  insert into public.quiz_settings (id, secret_hash)
  select 'main', encode(sha256(convert_to(secret, 'UTF8')), 'hex') from fresh
  on conflict (id) do nothing
  returning id
)
select case when exists (select 1 from saved) then secret else 'Ключ уже створено раніше' end as quiz_secret from fresh;
