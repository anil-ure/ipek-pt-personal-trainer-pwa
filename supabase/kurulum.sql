-- =====================================================================
--  İPEK PT — VERİTABANI KURULUMU
--  Supabase → SQL Editor → New query → bu dosyanın TAMAMINI yapıştırın → RUN
--  (Birden fazla kez çalıştırmak güvenlidir.)
-- =====================================================================

-- ---------- 1) TABLOLAR ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  role text not null default 'client' check (role in ('client','trainer')),
  goal text,
  height_cm numeric,
  start_weight numeric,
  target_weight numeric,
  water_goal_ml int not null default 3000,
  last_seen_at timestamptz default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  short text,
  description text,
  level text,
  duration text,
  days text,
  price_monthly numeric,
  price_once numeric,
  image text,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.program_items (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs(id) on delete cascade,
  sort int not null default 0,
  title text not null,
  body text,
  link_url text,
  file_path text,
  file_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.program_access (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete cascade,
  plan text not null default 'once' check (plan in ('monthly','once')),
  expires_at date,
  created_at timestamptz not null default now(),
  unique (client_id, program_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text','image','audio')),
  body text,
  file_path text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_client_idx on public.messages(client_id, created_at);

create table if not exists public.measurements (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  date date not null default current_date,
  weight numeric, waist numeric, hip numeric, chest numeric, arm numeric, leg numeric,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists measurements_client_idx on public.measurements(client_id, date);

create table if not exists public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  date date not null default current_date,
  pose text not null default 'front' check (pose in ('front','side','back')),
  file_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.water_logs (
  client_id uuid not null references public.profiles(id) on delete cascade,
  date date not null,
  ml int not null default 0,
  primary key (client_id, date)
);

create table if not exists public.nutrition_plans (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  title text,
  calories int,
  protein int, carbs int, fat int,
  meals jsonb not null default '[]'::jsonb,
  notes text,
  updated_at timestamptz not null default now()
);

create table if not exists public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  date date not null default current_date,
  meal text not null,
  note text,
  file_path text,
  trainer_reply text,
  created_at timestamptz not null default now()
);
create table if not exists public.testimonials (
  id uuid primary key default gen_random_uuid(),
  name text,
  body text,
  file_path text,
  created_at timestamptz not null default now()
);

-- Sonradan eklenen alanlar (eski kurulumu güncellemek için de güvenli)
alter table public.profiles add column if not exists age int;
alter table public.profiles add column if not exists sport_history text;
alter table public.profiles alter column water_goal_ml set default 3000;
alter table public.measurements add column if not exists body_fat numeric;

create index if not exists meal_logs_client_idx on public.meal_logs(client_id, date);

-- ---------- 2) YARDIMCI FONKSİYONLAR ----------
create or replace function public.is_trainer()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'trainer');
$$;

create or replace function public.has_program(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.program_access a
    where a.program_id = p and a.client_id = auth.uid()
      and (a.expires_at is null or a.expires_at >= current_date)
  );
$$;

-- Yeni üye olunca profil otomatik oluşur
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.email,
    nullif(new.raw_user_meta_data->>'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Danışan kendi rolünü, e-postasını, telefonunu değiştiremesin (antrenör yetkisi kapma koruması)
create or replace function public.protect_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_trainer() then
    if new.role is distinct from old.role then
      raise exception 'Rol değiştirme yetkiniz yok';
    end if;
    new.id := old.id;
    new.email := old.email;
    new.phone := old.phone;
    new.created_at := old.created_at;
  end if;
  return new;
end; $$;

drop trigger if exists profiles_protect_role on public.profiles;
create trigger profiles_protect_role before update on public.profiles
  for each row execute function public.protect_role();

-- Son görülme
create or replace function public.touch_last_seen()
returns void language sql security definer set search_path = public as $$
  update public.profiles set last_seen_at = now() where id = auth.uid();
$$;

-- Antrenörü belirlemek için: select public.make_trainer('eposta@ornek.com');
create or replace function public.make_trainer(p_email text)
returns text language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_trainer() then
    raise exception 'Yetkiniz yok';
  end if;
  -- e-posta, değiştirilemeyen giriş tablosundan (auth.users) kontrol edilir
  update public.profiles set role = 'trainer'
   where id in (select u.id from auth.users u where lower(u.email) = lower(trim(p_email)));
  if not found then return 'Bu e-posta ile kayıtlı kullanıcı bulunamadı. Önce siteden kayıt olun.'; end if;
  return 'Tamam: ' || p_email || ' artık antrenör.';
end; $$;
revoke execute on function public.make_trainer(text) from public, anon, authenticated;

-- ---------- 2b) EK GÜVENLİK KURALLARI ----------
-- Antrenörün danışan hakkındaki özel notları (danışan göremez)
create table if not exists public.trainer_notes (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  note text check (char_length(note) <= 5000),
  updated_at timestamptz not null default now()
);
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='trainer_note') then
    insert into public.trainer_notes (client_id, note)
      select id, trainer_note from public.profiles where trainer_note is not null
      on conflict (client_id) do nothing;
    alter table public.profiles drop column trainer_note;
  end if;
end $$;

-- Mesaj içeriği sonradan değiştirilemez (sadece "okundu" bilgisi güncellenir), tarih sunucudan gelir
create or replace function public.guard_messages()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.read_at := null;
  else
    if new.client_id is distinct from old.client_id or new.sender_id is distinct from old.sender_id
       or new.kind is distinct from old.kind or new.body is distinct from old.body
       or new.file_path is distinct from old.file_path or new.created_at is distinct from old.created_at then
      raise exception 'Mesaj içeriği değiştirilemez';
    end if;
  end if;
  return new;
end; $$;
drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before insert or update on public.messages
  for each row execute function public.guard_messages();

-- Öğün kaydındaki antrenör yorumunu sadece antrenör yazabilir
create or replace function public.guard_meal_reply()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_trainer() then
    if tg_op = 'INSERT' then new.trainer_reply := null;
    else new.trainer_reply := old.trainer_reply; end if;
  end if;
  return new;
end; $$;
drop trigger if exists meal_logs_guard on public.meal_logs;
create trigger meal_logs_guard before insert or update on public.meal_logs
  for each row execute function public.guard_meal_reply();

-- Uzunluk ve dosya yolu sınırları (veritabanının şişirilmesini / başkasının dosyasına işaret edilmesini engeller)
do $$
declare c record;
begin
  for c in select * from (values
    ('messages',        'messages_body_len',      'check (body is null or char_length(body) <= 4000)'),
    ('messages',        'messages_file_owner',    'check (file_path is null or file_path like client_id::text || ''/%'')'),
    ('progress_photos', 'photos_file_owner',      'check (file_path like client_id::text || ''/%'')'),
    ('meal_logs',       'meals_file_owner',       'check (file_path is null or file_path like client_id::text || ''/%'')'),
    ('meal_logs',       'meals_note_len',         'check (note is null or char_length(note) <= 2000)'),
    ('measurements',    'meas_note_len',          'check (note is null or char_length(note) <= 500)'),
    ('profiles',        'profiles_text_len',      'check (char_length(full_name) <= 120 and (goal is null or char_length(goal) <= 300) and (sport_history is null or char_length(sport_history) <= 300))'),
    ('profiles',        'profiles_age_range',     'check (age is null or age between 10 and 100)'),
    ('profiles',        'profiles_water_range',   'check (water_goal_ml between 250 and 10000)'),
    ('water_logs',      'water_range',            'check (ml between 0 and 20000)'),
    ('testimonials',    'testimonials_body_len',  'check (body is null or char_length(body) <= 2000)')
  ) v(tbl, name, def) loop
    if not exists (select 1 from pg_constraint where conname = c.name) then
      execute format('alter table public.%I add constraint %I %s not valid', c.tbl, c.name, c.def);
    end if;
  end loop;
end $$;

-- ---------- 3) GÜVENLİK (RLS): herkes sadece kendi verisini görür ----------
alter table public.profiles        enable row level security;
alter table public.programs        enable row level security;
alter table public.program_items   enable row level security;
alter table public.program_access  enable row level security;
alter table public.messages        enable row level security;
alter table public.measurements    enable row level security;
alter table public.progress_photos enable row level security;
alter table public.water_logs      enable row level security;
alter table public.nutrition_plans enable row level security;
alter table public.meal_logs       enable row level security;
alter table public.testimonials    enable row level security;
alter table public.trainer_notes   enable row level security;

drop policy if exists "notes_trainer" on public.trainer_notes;
create policy "notes_trainer" on public.trainer_notes for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- profiles
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_trainer());
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_trainer()) with check (id = auth.uid() or public.is_trainer());

-- programs (vitrin herkese açık, düzenleme sadece antrenör)
drop policy if exists "programs_read" on public.programs;
create policy "programs_read" on public.programs for select to anon, authenticated
  using (active or public.is_trainer());
drop policy if exists "programs_write" on public.programs;
create policy "programs_write" on public.programs for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- program_items (içerik sadece satın alan danışan + antrenör)
drop policy if exists "items_read" on public.program_items;
create policy "items_read" on public.program_items for select to authenticated
  using (public.is_trainer());  -- eski ortak içerik: artık sadece antrenör görür (içerik kişiye özel, bkz. ek-kisiye-ozel-program.sql)
drop policy if exists "items_write" on public.program_items;
create policy "items_write" on public.program_items for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- program_access
drop policy if exists "access_read" on public.program_access;
create policy "access_read" on public.program_access for select to authenticated
  using (client_id = auth.uid() or public.is_trainer());
drop policy if exists "access_write" on public.program_access;
create policy "access_write" on public.program_access for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- messages
drop policy if exists "messages_read" on public.messages;
create policy "messages_read" on public.messages for select to authenticated
  using (client_id = auth.uid() or public.is_trainer());
drop policy if exists "messages_insert" on public.messages;
create policy "messages_insert" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and (client_id = auth.uid() or public.is_trainer()));
drop policy if exists "messages_update" on public.messages;
create policy "messages_update" on public.messages for update to authenticated
  using ((client_id = auth.uid() or public.is_trainer()) and sender_id <> auth.uid())
  with check ((client_id = auth.uid() or public.is_trainer()) and sender_id <> auth.uid());
drop policy if exists "messages_delete" on public.messages;
create policy "messages_delete" on public.messages for delete to authenticated
  using (sender_id = auth.uid() or public.is_trainer());

-- danışana ait tablolar: danışan kendi kaydını, antrenör hepsini yönetir
do $$
declare t text;
begin
  foreach t in array array['measurements','progress_photos','water_logs','meal_logs'] loop
    execute format('drop policy if exists "%1$s_all" on public.%1$I', t);
    execute format('create policy "%1$s_all" on public.%1$I for all to authenticated
                    using (client_id = auth.uid() or public.is_trainer())
                    with check (client_id = auth.uid() or public.is_trainer())', t);
  end loop;
end $$;

-- beslenme planı: danışan okur, antrenör yazar
drop policy if exists "plans_read" on public.nutrition_plans;
create policy "plans_read" on public.nutrition_plans for select to authenticated
  using (client_id = auth.uid() or public.is_trainer());
drop policy if exists "plans_write" on public.nutrition_plans;
create policy "plans_write" on public.nutrition_plans for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- memnuniyet yorumları: giriş yapan herkes görür, sadece antrenör ekler/siler
drop policy if exists "testimonials_read" on public.testimonials;
create policy "testimonials_read" on public.testimonials for select to authenticated using (true);
drop policy if exists "testimonials_write" on public.testimonials;
create policy "testimonials_write" on public.testimonials for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

-- ---------- 4) DOSYA DEPOLAMA (fotoğraf, ses, program dosyaları) ----------
insert into storage.buckets (id, name, public)
values ('private', 'private', false), ('programs', 'programs', false), ('testimonials', 'testimonials', false)
on conflict (id) do nothing;

-- Dosya boyutu ve türü sınırları
update storage.buckets set file_size_limit = 15728640, allowed_mime_types = array['image/*','audio/*'] where id = 'private';
update storage.buckets set file_size_limit = 26214400, allowed_mime_types = array['image/*','application/pdf'] where id = 'programs';
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/*'] where id = 'testimonials';

-- private/<danışan-id>/... → danışan kendi klasörü, antrenör hepsi
drop policy if exists "private_rw" on storage.objects;
create policy "private_rw" on storage.objects for all to authenticated
  using (bucket_id = 'private' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_trainer()))
  with check (bucket_id = 'private' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_trainer()));

-- programs/<program-id>/... → antrenör yükler, satın alan okur
drop policy if exists "programs_files_read" on storage.objects;
create policy "programs_files_read" on storage.objects for select to authenticated
  using (bucket_id = 'programs' and public.is_trainer());
drop policy if exists "programs_files_write" on storage.objects;
create policy "programs_files_write" on storage.objects for all to authenticated
  using (bucket_id = 'programs' and public.is_trainer())
  with check (bucket_id = 'programs' and public.is_trainer());

-- testimonials/... → giriş yapan herkes okur, antrenör yükler
drop policy if exists "testimonials_files_read" on storage.objects;
create policy "testimonials_files_read" on storage.objects for select to authenticated
  using (bucket_id = 'testimonials');
drop policy if exists "testimonials_files_write" on storage.objects;
create policy "testimonials_files_write" on storage.objects for all to authenticated
  using (bucket_id = 'testimonials' and public.is_trainer())
  with check (bucket_id = 'testimonials' and public.is_trainer());

-- ---------- 5) CANLI MESAJ (Realtime) ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- ---------- 6) BAŞLANGIÇ HİZMETLERİ ----------
-- Eski taslaktaki 5 örnek program (kimseye açılmamışsa) kaldırılır
delete from public.programs p
where p.title in ('Temiz Kilo Alma','Orta Seviye Kas Koruma','Kadınlara Özel Karın Programı','Diz ve Bel Üstü Program','Bölgesel Sırt ve Postür')
  and not exists (select 1 from public.program_access a where a.program_id = p.id);

insert into public.programs (title, short, description, level, duration, days, price_monthly, price_once, image, sort)
select v.* from (values
  ('Kilo Alma Programı', 'Sağlıklı ve kas ağırlıklı kilo alımı.', 'Kalori fazlasını doğru yöneterek, yağlanmadan kas kütlesi kazanman için kişiye özel antrenman programı.', 'Tüm seviyeler', '4 hafta', 'Haftada 3–4 gün', 1200, 2500, 'https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&w=900&q=70', 1),
  ('Kilo Verme Programı', 'Aç kalmadan, sürdürülebilir yağ yakımı.', 'Yağ yakımını hızlandıran, kas kaybını önleyen ve formunu sıkılaştıran kişiye özel program.', 'Tüm seviyeler', '4 hafta', 'Haftada 3–5 gün', 1200, 2500, 'https://images.unsplash.com/photo-1599058917212-d750089bc07e?auto=format&fit=crop&w=900&q=70', 2),
  ('Diyet Listesi', 'Sana özel hazırlanan beslenme planı.', 'Hazır liste yok. Seninle birebir görüşüp hedefine, yaşam tarzına ve damak tadına uygun bir liste hazırlanır.', 'Kişiye özel', '4 hafta', 'Haftalık kontrol', 1000, 2000, 'assets/diyet-salata.jpg', 3),
  ('Salon Programı', 'Spor salonunda uygulanacak antrenman planı.', 'Salondaki ekipmanlarla hedefine göre hazırlanan, haftalık ilerlemeli antrenman programı.', 'Başlangıç – İleri', '4 hafta', 'Haftada 3–5 gün', 1100, 2300, 'https://images.unsplash.com/photo-1609899537878-88d5ba429bdb?auto=format&fit=crop&w=900&q=70', 4),
  ('Ev Programı', 'Salona gitmeden evde fit kal.', 'Az ekipmanla ya da ekipmansız, evde uygulayabileceğin etkili antrenman programı.', 'Tüm seviyeler', '4 hafta', 'Haftada 3–4 gün', 900, 1900, 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=900&q=70', 5),
  ('Salon Programı + Beslenme', 'Salon antrenmanı ve kişiye özel diyet bir arada.', 'Salon programına ek olarak sana özel hazırlanan beslenme / diyet planı. En hızlı sonuç için önerilen paket.', 'Paket', '4 hafta', 'Antrenman + diyet', 1800, 3800, 'assets/diyet-kahvalti.jpg', 6),
  ('Ev Programı + Beslenme', 'Ev antrenmanı ve kişiye özel diyet bir arada.', 'Ev programına ek olarak sana özel hazırlanan beslenme / diyet planı.', 'Paket', '4 hafta', 'Antrenman + diyet', 1600, 3400, 'assets/diyet-salata.jpg', 7)
) v(title, short, description, level, duration, days, price_monthly, price_once, image, sort)
where not exists (select 1 from public.programs p where p.title = v.title);

-- Antrenman programlarının kapaklarını lisanssız (Unsplash) görsellerle güncelle
update public.programs set image = 'https://images.unsplash.com/photo-1541534741688-6078c6bfb5c5?auto=format&fit=crop&w=900&q=70' where title = 'Kilo Alma Programı' and image like 'assets/ipek-%';
update public.programs set image = 'https://images.unsplash.com/photo-1599058917212-d750089bc07e?auto=format&fit=crop&w=900&q=70' where title = 'Kilo Verme Programı' and image like 'assets/ipek-%';
update public.programs set image = 'https://images.unsplash.com/photo-1609899537878-88d5ba429bdb?auto=format&fit=crop&w=900&q=70' where title = 'Salon Programı' and image like 'assets/ipek-%';
update public.programs set image = 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=900&q=70' where title = 'Ev Programı' and image like 'assets/ipek-%';

-- SIRADAKİ: ek-site-gorselleri.sql ve ek-kisiye-ozel-program.sql dosyalarını da çalıştırın.
-- Bitti! Şimdi siteden kendi hesabınızla kayıt olun ve şu satırı çalıştırın
-- (e-posta adresinizi yazarak):
--   select public.make_trainer('ipek@epostaniz.com');
