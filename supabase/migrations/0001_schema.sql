-- Chatpat: tables, permissions and realtime.
-- Money is stored in paise (integers) so bills never suffer rounding drift.

create extension if not exists pgcrypto with schema extensions;

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  emoji text not null default '🍛' check (char_length(emoji) <= 16),
  tagline text not null default '' check (char_length(tagline) <= 90),
  theme_color text not null default '#ffb200' check (theme_color ~ '^#[0-9a-f]{6}$'),
  logo_url text not null default '' check (logo_url = '' or (logo_url ~ '^https?://' and char_length(logo_url) <= 500)),
  accepting_orders boolean not null default true,
  tax_percent numeric(5,2) not null default 5 check (tax_percent between 0 and 40),
  upi_id text not null default '' check (upi_id = '' or upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$'),
  upi_name text not null default '' check (char_length(upi_name) <= 60),
  created_at timestamptz not null default now()
);

create table public.members (
  restaurant_id uuid not null references public.restaurants on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner','staff')),
  email text not null default '',
  created_at timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);
create index on public.members (user_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  email text not null check (email = lower(email) and email like '%_@_%'),
  created_at timestamptz not null default now(),
  unique (restaurant_id, email)
);

create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  label text not null check (char_length(label) between 1 and 12),
  seats int not null default 4 check (seats between 1 and 20),
  shape text not null default 'square' check (shape in ('round','square','long')),
  -- centre of the table on a 1000 x 640 floor
  x int not null default 500 check (x between 0 and 1000),
  y int not null default 320 check (y between 0 and 640),
  zone text not null default 'Main' check (char_length(zone) between 1 and 24),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.dining_tables (restaurant_id);

-- A printed sticker carries only `code`. What the code points at can change
-- forever without reprinting: that is the whole reason this is its own table.
create table public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  code text not null unique,
  table_id uuid references public.dining_tables on delete set null,
  active boolean not null default true,
  note text not null default '' check (char_length(note) <= 60),
  printed_at timestamptz,
  scan_count int not null default 0,
  last_scanned_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.qr_codes (restaurant_id);
create index on public.qr_codes (table_id);

create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  emoji text not null default '🍽️' check (char_length(emoji) <= 16),
  sort int not null default 0
);
create index on public.menu_categories (restaurant_id);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  category_id uuid not null references public.menu_categories on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 200),
  price int not null check (price between 0 and 10000000),
  diet text not null default 'veg' check (diet in ('veg','egg','nonveg')),
  spice int not null default 0 check (spice between 0 and 3),
  emoji text not null default '🍽️' check (char_length(emoji) <= 16),
  image_url text not null default '',
  available boolean not null default true,
  popular boolean not null default false,
  sort int not null default 0
);
create index on public.menu_items (restaurant_id);
create index on public.menu_items (category_id);

-- One visit by one party to one table.
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  table_id uuid not null references public.dining_tables on delete cascade,
  table_label text not null,
  status text not null default 'open' check (status in ('open','closed')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  tax_percent numeric(5,2) not null default 0,
  total int,
  paid_method text check (paid_method in ('upi','cash','card','none'))
);
create unique index one_open_session_per_table on public.sessions (table_id) where status = 'open';
create index on public.sessions (restaurant_id, status, closed_at desc);

create table public.guests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  restaurant_id uuid not null references public.restaurants on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  avatar text not null default '🦊' check (char_length(avatar) <= 16),
  joined_at timestamptz not null default now()
);
create index on public.guests (session_id);
create index on public.guests (restaurant_id);

-- Kept apart from guests so that no policy can ever hand a token out.
create table public.guest_tokens (
  token uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests on delete cascade
);
create index on public.guest_tokens (guest_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  restaurant_id uuid not null references public.restaurants on delete cascade,
  guest_id uuid not null references public.guests on delete cascade,
  client_key uuid not null,
  note text not null default '' check (char_length(note) <= 160),
  created_at timestamptz not null default now(),
  unique (guest_id, client_key)
);
create index on public.orders (session_id);
create index on public.orders (restaurant_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders on delete cascade,
  session_id uuid not null references public.sessions on delete cascade,
  restaurant_id uuid not null references public.restaurants on delete cascade,
  menu_item_id uuid references public.menu_items on delete set null,
  -- copied from the menu at order time, so later price edits never change a bill
  name text not null,
  emoji text not null,
  diet text not null,
  price int not null,
  qty int not null check (qty between 1 and 20),
  status text not null default 'placed'
    check (status in ('placed','accepted','cooking','ready','served','rejected','cancelled')),
  updated_at timestamptz not null default now()
);
create index on public.order_items (order_id);
create index on public.order_items (session_id);
create index on public.order_items (restaurant_id);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  restaurant_id uuid not null references public.restaurants on delete cascade,
  guest_id uuid not null references public.guests on delete cascade,
  kind text not null check (kind in ('waiter','water','cutlery','bill')),
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index one_pending_request on public.requests (session_id, kind) where not done;
create index on public.requests (restaurant_id);

-- 'claimed' = the guest says they paid. 'confirmed' = staff saw the money.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.sessions on delete cascade,
  restaurant_id uuid not null references public.restaurants on delete cascade,
  guest_id uuid references public.guests on delete set null,
  method text not null check (method in ('upi','cash','card')),
  amount int not null check (amount >= 0),
  status text not null default 'claimed' check (status in ('claimed','confirmed')),
  created_at timestamptz not null default now()
);
create index on public.payments (restaurant_id);

-- ---------------------------------------------------------------- permissions

create schema if not exists private;
grant usage on schema private to authenticated;

create function private.is_member(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.restaurant_id = rid and m.user_id = (select auth.uid()));
$$;
create function private.is_owner(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.restaurant_id = rid and m.user_id = (select auth.uid()) and m.role = 'owner');
$$;
revoke all on function private.is_member(uuid), private.is_owner(uuid) from public;
grant execute on function private.is_member(uuid), private.is_owner(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array['restaurants','members','invites','dining_tables','qr_codes','menu_categories','menu_items',
    'sessions','guests','guest_tokens','orders','order_items','requests','payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;

  -- every member of a restaurant can read its data (guest_tokens excluded on purpose)
  foreach t in array array['members','dining_tables','qr_codes','menu_categories','menu_items',
    'sessions','guests','orders','order_items','requests','payments'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (private.is_member(restaurant_id))', t);
  end loop;

  -- only owners set things up
  foreach t in array array['dining_tables','menu_categories','menu_items'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "owner insert" on public.%I for insert to authenticated with check (private.is_owner(restaurant_id))', t);
    execute format('create policy "owner update" on public.%I for update to authenticated using (private.is_owner(restaurant_id)) with check (private.is_owner(restaurant_id))', t);
    execute format('create policy "owner delete" on public.%I for delete to authenticated using (private.is_owner(restaurant_id))', t);
  end loop;
end $$;
-- Tables are archived, not deleted, so past bills keep their history.
revoke delete on public.dining_tables from authenticated;

create function private.on_table_archived() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.sessions s where s.table_id = new.id and s.status = 'open') then
    raise exception 'Clear table % before removing it', new.label;
  end if;
  -- its stickers become spares, ready to be pointed at another table
  update public.qr_codes set table_id = null where table_id = new.id;
  return new;
end $$;
create trigger archived before update on public.dining_tables for each row
  when (new.archived and not old.archived) execute function private.on_table_archived();

grant select on public.restaurants to authenticated;
grant update (name, emoji, tagline, theme_color, logo_url, accepting_orders, tax_percent, upi_id, upi_name) on public.restaurants to authenticated;
create policy "members read" on public.restaurants for select to authenticated using (private.is_member(id));
create policy "owner update" on public.restaurants for update to authenticated using (private.is_owner(id)) with check (private.is_owner(id));

grant select, insert, delete on public.invites to authenticated;
create policy "owner all" on public.invites for all to authenticated using (private.is_owner(restaurant_id)) with check (private.is_owner(restaurant_id));

grant delete on public.members to authenticated;
create policy "owner removes staff" on public.members for delete to authenticated using (private.is_owner(restaurant_id) and role = 'staff');

-- `code`, `scan_count` and friends are not grantable columns: a printed code can never be edited.
grant insert (restaurant_id, table_id, note), update (table_id, active, note, printed_at), delete on public.qr_codes to authenticated;
create policy "owner insert" on public.qr_codes for insert to authenticated with check (private.is_owner(restaurant_id));
create policy "owner update" on public.qr_codes for update to authenticated using (private.is_owner(restaurant_id)) with check (private.is_owner(restaurant_id));
-- A sticker that has been printed or scanned is out in the world. It can be paused, never deleted.
create policy "owner delete unused" on public.qr_codes for delete to authenticated
  using (private.is_owner(restaurant_id) and printed_at is null and scan_count = 0);

-- Codes use an alphabet without 0/O/1/I/L so staff can read them off a sticker.
create function private.new_qr_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  bytes bytea := extensions.gen_random_bytes(8);
  result text := '';
begin
  for i in 0..7 loop
    result := result || substr(alphabet, 1 + get_byte(bytes, i) % 31, 1);
  end loop;
  return result;
end $$;
revoke all on function private.new_qr_code() from public;
grant execute on function private.new_qr_code() to authenticated;
alter table public.qr_codes alter column code set default private.new_qr_code();

-- A table, category or QR may only point at things in the same restaurant.
create function private.check_same_restaurant() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'qr_codes' then
    if new.table_id is not null and not exists (
      select 1 from public.dining_tables t where t.id = new.table_id and t.restaurant_id = new.restaurant_id) then
      raise exception 'That table belongs to another restaurant';
    end if;
  elsif not exists (
      select 1 from public.menu_categories c where c.id = new.category_id and c.restaurant_id = new.restaurant_id) then
    raise exception 'That category belongs to another restaurant';
  end if;
  return new;
end $$;
create trigger same_restaurant before insert or update on public.qr_codes for each row execute function private.check_same_restaurant();
create trigger same_restaurant before insert or update on public.menu_items for each row execute function private.check_same_restaurant();

-- ------------------------------------------------------------------- realtime
-- Staff listen to table changes (filtered by the policies above).
-- Guests have no login, so they get a contentless "something changed" ping on
-- an unguessable channel and refetch through table_state().

create function private.ping_session() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if tg_table_name = 'sessions' then sid := new.id; else sid := new.session_id; end if;
  begin
    perform realtime.send('{}'::jsonb, 'changed', 'table:' || sid::text, false);
  exception when others then
    null; -- guests also poll, so a missed ping must never block an order
  end;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['sessions','guests','orders','order_items','requests','payments'] loop
    execute format('create trigger ping after insert or update on public.%I for each row execute function private.ping_session()', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end $$;

-- ------------------------------------------------- menu photos and restaurant logos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "owners upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and exists (
    select 1 from public.members m where m.user_id = (select auth.uid()) and m.role = 'owner'
      and m.restaurant_id::text = (storage.foldername(name))[1]));
