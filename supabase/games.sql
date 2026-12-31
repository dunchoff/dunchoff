-- Дозволяє зберігати копію списку ігор поруч із копією списку фільмів.
-- Можна запускати повторно, наявні дані не змінюються.
alter table public.site_list_cache drop constraint if exists site_list_cache_id_check;
alter table public.site_list_cache add constraint site_list_cache_id_check check (id in ('main', 'games'));

-- Результат: має бути рядок із 'main' і 'games'.
select pg_get_constraintdef(oid) as allowed from pg_constraint where conname = 'site_list_cache_id_check';
