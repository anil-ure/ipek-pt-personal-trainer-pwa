-- =========================================================
-- İPEK PT — EK: SİTE GÖRSELLERİ (kapak + Hakkımda fotoğrafları)
-- Supabase → SQL Editor → bu dosyanın tamamını yapıştırıp RUN.
-- Bir kez çalıştırmak yeterli; tekrar çalıştırmak da zarar vermez.
-- Mevcut tablolara ve danışan verilerine dokunmaz.
-- =========================================================

-- 1) Site ayarları tablosu (herkes okur, sadece antrenör yazar)
create table if not exists public.site_settings (
  key        text primary key check (char_length(key) <= 50),
  value      jsonb not null default '{}'::jsonb check (pg_column_size(value) <= 20000),
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

drop policy if exists "site_settings_read" on public.site_settings;
create policy "site_settings_read" on public.site_settings for select to anon, authenticated
  using (true);

drop policy if exists "site_settings_write" on public.site_settings;
create policy "site_settings_write" on public.site_settings for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;

insert into public.site_settings (key, value) values ('images', '{}'::jsonb)
on conflict (key) do nothing;

-- 2) Herkese açık "site" klasörü (danışanların özel klasöründen ayrı)
--    En fazla 5 MB, sadece JPG / PNG / WEBP.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site', 'site', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- Fotoğrafları herkes görebilir (herkese açık klasör), ama sadece antrenör
-- yükleyebilir / silebilir. Dosya listesini de sadece antrenör görür.
drop policy if exists "site_files_write" on storage.objects;
create policy "site_files_write" on storage.objects for all to authenticated
  using (bucket_id = 'site' and public.is_trainer())
  with check (bucket_id = 'site' and public.is_trainer());

-- Bitti. Antrenör hesabıyla uygulamaya girin → Panel → en altta "Site görselleri".
