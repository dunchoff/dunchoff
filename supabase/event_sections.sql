-- Сезони та спецівенти всередині івенту. Можна запускати повторно: наявні сезони не стираються.
begin;

alter table public.site_events add column if not exists sections jsonb not null default '[]'::jsonb;
alter table public.site_events drop constraint if exists site_events_sections_check;
alter table public.site_events add constraint site_events_sections_check check (jsonb_typeof(sections) = 'array');

update public.site_events
set sections = $json$[
  {
    "title": "Сезон 1",
    "color": "violet",
    "text": "",
    "games": [
      { "title": "Hades" },
      { "title": "Hades II" },
      { "title": "Silver Pines" },
      { "title": "Absolum" },
      { "title": "Castlevania: Belmont's Curse" },
      { "title": "The Elder Scrolls IV: Oblivion Remastered" },
      { "title": "Dead Cells" }
    ]
  }
]$json$::jsonb
where title = '#МДК' and sections = '[]'::jsonb;

commit;

notify pgrst, 'reload schema';

-- Результат: має бути #МДК і число 1.
select title, jsonb_array_length(sections) as sections from public.site_events where title = '#МДК';
