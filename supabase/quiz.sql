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
    update public.quiz_settings set reset_at = greatest(reset_at, least(p_reset_at, now()));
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

revoke all on function public.quiz_sync(text, jsonb, timestamptz) from public;
revoke all on function public.quiz_board(boolean, text) from public;
grant execute on function public.quiz_sync(text, jsonb, timestamptz) to anon, authenticated;
grant execute on function public.quiz_board(boolean, text) to anon, authenticated;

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
