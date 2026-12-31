-- Запускати одразу після публікації нової версії сайту.
-- Після цього стан DunchLand зможе змінювати лише адмін.
drop policy if exists "Public can write DunchLand state" on public.dunchland_state;
drop policy if exists "Public can update DunchLand state" on public.dunchland_state;
revoke insert, update, delete on public.dunchland_state from anon;
