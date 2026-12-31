-- 1. Спершу створи свій акаунт: Authentication → Users → Add user.
-- 2. Заміни пошту нижче на свою та запусти. У результаті має бути один рядок.
insert into public.admins (user_id)
select id from auth.users where lower(email) = lower('ТВОЯ_ПОШТА')
on conflict (user_id) do update set user_id = excluded.user_id
returning user_id;
