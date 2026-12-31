-- Копія списку з Notion, щоб сайт відкривався швидко й не залежав від збоїв Notion.
-- Доступ має лише функція site-list, відвідувачі напряму таблицю не читають.
create table if not exists public.site_list_cache (
  id text primary key check (id = 'main'),
  items jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.site_list_cache enable row level security;
revoke all on public.site_list_cache from anon, authenticated;
grant select, insert, update on public.site_list_cache to service_role;
