-- =====================================================================
--  İPEK PT — EK: DANIŞANA ÖZEL PROGRAM İÇERİĞİ
--  Supabase → SQL Editor → New query → bu dosyanın TAMAMINI yapıştırın → RUN
--
--  • Bir kez çalıştırmak yeterli; yanlışlıkla tekrar çalıştırmak da zarar vermez.
--  • Mevcut tablolara, danışanlara, mesajlara, ölçümlere DOKUNMAZ, hiçbir veri silinmez.
--  • Kategoriler (Kilo Alma, Ev Programı, Salon…) aynen kalır ve kilitli kalır.
--    Antrenör her danışan için o kategorinin içine kişiye özel antrenman programı
--    ve/veya diyet yazar. Danışan sadece kilidi açık kategoride, sadece kendisine
--    yazılanı görür.
-- =====================================================================

-- ---------- 1) TABLO ----------
create table if not exists public.client_program_items (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.profiles(id) on delete cascade,
  program_id  uuid not null references public.programs(id) on delete cascade,
  kind        text not null default 'antrenman' check (kind in ('antrenman','diyet')),
  sort        int  not null default 0,
  title       text not null check (char_length(title) between 1 and 200),
  body        text check (body is null or char_length(body) <= 20000),
  link_url    text check (link_url is null or (char_length(link_url) <= 1000 and link_url ~* '^https?://')),
  file_path   text,
  file_name   text check (file_name is null or char_length(file_name) <= 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- dosya sadece o danışanın o kategorideki klasöründe olabilir
  constraint cpi_file_owner check (file_path is null or file_path like client_id::text || '/' || program_id::text || '/%')
);
create index if not exists cpi_client_program_idx on public.client_program_items (client_id, program_id, kind, sort);
create index if not exists cpi_program_idx on public.client_program_items (program_id);

-- ---------- 2) GÜVENLİK (RLS) ----------
alter table public.client_program_items enable row level security;

-- Danışan: sadece KENDİ satırlarını ve sadece o kategorinin kilidi AÇIKKEN (süresi dolmamışken) görür.
-- Antrenör: hepsini görür.
drop policy if exists "cpi_read" on public.client_program_items;
create policy "cpi_read" on public.client_program_items for select to authenticated
  using (public.is_trainer() or (client_id = auth.uid() and public.has_program(program_id)));

-- Yazma / düzenleme / silme: sadece antrenör
drop policy if exists "cpi_write" on public.client_program_items;
create policy "cpi_write" on public.client_program_items for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- Tablo yetkileri (giriş yapmamış ziyaretçi hiçbir şey göremez)
revoke all on public.client_program_items from anon;
grant select, insert, update, delete on public.client_program_items to authenticated;

-- ---------- 3) DOSYALAR (PDF / görsel) ----------
-- Ayrı ve gizli klasör: client-programs/<danışan-id>/<kategori-id>/dosya
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-programs', 'client-programs', false, 26214400, array['image/jpeg','image/png','image/webp','image/gif','application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = 26214400,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','application/pdf'];

-- Danışan bir dosyayı sadece: kendi klasöründeyse VE o kategorinin kilidi açıksa okuyabilir.
create or replace function public.can_read_client_program_file(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare parts text[];
begin
  if public.is_trainer() then return true; end if;
  if auth.uid() is null then return false; end if;
  parts := storage.foldername(p_name);
  if coalesce(array_length(parts, 1), 0) < 2 then return false; end if;
  if parts[1] <> auth.uid()::text then return false; end if;
  if parts[2] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return public.has_program(parts[2]::uuid);
end; $$;
revoke execute on function public.can_read_client_program_file(text) from public, anon;
grant execute on function public.can_read_client_program_file(text) to authenticated;

drop policy if exists "client_programs_files_read" on storage.objects;
create policy "client_programs_files_read" on storage.objects for select to authenticated
  using (bucket_id = 'client-programs' and public.can_read_client_program_file(name));

drop policy if exists "client_programs_files_write" on storage.objects;
create policy "client_programs_files_write" on storage.objects for all to authenticated
  using (bucket_id = 'client-programs' and public.is_trainer())
  with check (bucket_id = 'client-programs' and public.is_trainer());

-- ---------- 4) EK GÜVENLİK SIKILAŞTIRMALARI (mevcut veriye dokunmaz) ----------
-- Danışan, antrenörün eskiden herkese ortak yazdığı içerikleri artık API'den de okuyamaz
-- (yeni düzende her şey kişiye özel). Antrenör görmeye devam eder.
drop policy if exists "items_read" on public.program_items;
create policy "items_read" on public.program_items for select to authenticated
  using (public.is_trainer());
drop policy if exists "programs_files_read" on storage.objects;
create policy "programs_files_read" on storage.objects for select to authenticated
  using (bucket_id = 'programs' and public.is_trainer());

-- Mesajlarda "okundu" işaretini sadece karşı taraf koyabilir (gönderen kendi mesajını değiştiremez)
drop policy if exists "messages_update" on public.messages;
create policy "messages_update" on public.messages for update to authenticated
  using ((client_id = auth.uid() or public.is_trainer()) and sender_id <> auth.uid())
  with check ((client_id = auth.uid() or public.is_trainer()) and sender_id <> auth.uid());

-- Ölçüm değerleri makul aralıkta olsun (yanlış girişleri ve veritabanını bozmayı engeller)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'meas_ranges') then
    alter table public.measurements add constraint meas_ranges check (
      (weight   is null or weight   between 20 and 400) and
      (waist    is null or waist    between 20 and 300) and
      (hip      is null or hip      between 20 and 300) and
      (chest    is null or chest    between 20 and 300) and
      (arm      is null or arm      between 5  and 150) and
      (leg      is null or leg      between 10 and 200) and
      (body_fat is null or body_fat between 1  and 75)
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_body_ranges') then
    alter table public.profiles add constraint profiles_body_ranges check (
      (height_cm     is null or height_cm     between 80 and 250) and
      (start_weight  is null or start_weight  between 20 and 400) and
      (target_weight is null or target_weight between 20 and 400)
    ) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meals_reply_len') then
    alter table public.meal_logs add constraint meals_reply_len check (trainer_reply is null or char_length(trainer_reply) <= 2000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'meals_meal_len') then
    alter table public.meal_logs add constraint meals_meal_len check (char_length(meal) <= 60) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'testimonials_name_len') then
    alter table public.testimonials add constraint testimonials_name_len check (name is null or char_length(name) <= 120) not valid;
  end if;
end $$;

-- Bitti. Antrenör hesabıyla girin → Danışanlar → bir danışan → Programlar → “İçerik”.
