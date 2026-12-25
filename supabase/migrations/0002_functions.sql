-- Chatpat: everything guests can do, and the staff actions that touch several rows.
-- Guests never read tables directly. They hold a secret token and call these.

-- The bill counts what staff accepted. Items still waiting are not charged.
create function private.bill(sid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (
    select coalesce(sum(i.price * i.qty) filter (where i.status in ('accepted','cooking','ready','served')), 0)::int as subtotal,
           count(*) filter (where i.status = 'placed')::int as waiting
    from public.order_items i where i.session_id = sid
  ), s as (select tax_percent from public.sessions where id = sid)
  select jsonb_build_object(
    'subtotal', t.subtotal,
    'tax_percent', s.tax_percent,
    'tax', round(t.subtotal * s.tax_percent / 100)::int,
    'total', t.subtotal + round(t.subtotal * s.tax_percent / 100)::int,
    'waiting', t.waiting)
  from t, s;
$$;

create function private.guest_from(p_token uuid) returns public.guests
language sql stable security definer set search_path = '' as $$
  select g.* from public.guest_tokens k join public.guests g on g.id = k.guest_id where k.token = p_token;
$$;

-- Locks the visit row, so a bill cannot be closed while an order is landing.
create function private.lock_session(p_token uuid) returns public.sessions
language plpgsql security definer set search_path = '' as $$
declare s public.sessions;
begin
  select * into s from public.sessions where id = (select session_id from private.guest_from(p_token)) for update;
  if s.id is null then raise exception 'Please scan the QR code again'; end if;
  if s.status <> 'open' then raise exception 'This table has been closed. Scan the QR code to start again'; end if;
  return s;
end $$;

revoke all on function private.bill(uuid), private.guest_from(uuid), private.lock_session(uuid) from public;

-- ---------------------------------------------------------------------- guest

create function public.open_qr(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.qr_codes; r public.restaurants; t public.dining_tables;
begin
  select * into q from public.qr_codes where code = upper(trim(p_code));
  if q.id is null then return jsonb_build_object('state', 'unknown'); end if;
  update public.qr_codes set scan_count = scan_count + 1, last_scanned_at = now() where id = q.id;
  select * into r from public.restaurants where id = q.restaurant_id;
  if not q.active then return jsonb_build_object('state', 'paused', 'restaurant', r.name, 'emoji', r.emoji); end if;
  select * into t from public.dining_tables where id = q.table_id and not archived;
  if t.id is null then return jsonb_build_object('state', 'unassigned', 'restaurant', r.name, 'emoji', r.emoji, 'code', q.code); end if;
  return jsonb_build_object(
    'state', 'ok', 'table', t.label,
    'restaurant', jsonb_build_object('name', r.name, 'emoji', r.emoji, 'tagline', r.tagline,
      'theme_color', r.theme_color, 'logo_url', r.logo_url, 'accepting', r.accepting_orders),
    'seated', coalesce((select jsonb_agg(jsonb_build_object('name', g.name, 'avatar', g.avatar) order by g.joined_at)
      from public.guests g join public.sessions s on s.id = g.session_id where s.table_id = t.id and s.status = 'open'), '[]'::jsonb),
    'menu', private.menu(r.id));
end $$;

create function private.menu(rid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'emoji', c.emoji, 'items', c.items) order by c.sort, c.name), '[]'::jsonb)
  from (
    select c.*, (select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'description', i.description, 'price', i.price,
        'diet', i.diet, 'spice', i.spice, 'emoji', i.emoji, 'image_url', i.image_url, 'available', i.available, 'popular', i.popular)
        order by i.sort, i.name) from public.menu_items i where i.category_id = c.id) as items
    from public.menu_categories c where c.restaurant_id = rid
  ) c where c.items is not null;
$$;
revoke all on function private.menu(uuid) from public;

create function public.join_table(p_code text, p_name text, p_avatar text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.qr_codes; t public.dining_tables; s public.sessions; g public.guests; k uuid; tax numeric;
begin
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 24 then raise exception 'Enter a name up to 24 letters'; end if;
  select * into q from public.qr_codes where code = upper(trim(p_code)) and active;
  -- locking the table row stops two phones opening two visits at once
  select * into t from public.dining_tables where id = q.table_id and not archived for update;
  if t.id is null then raise exception 'This QR code is not active right now'; end if;

  select * into s from public.sessions where table_id = t.id and status = 'open' for update;
  -- people who scanned, never ordered and left hours ago should not greet the next party
  if s.id is not null and s.opened_at < now() - interval '3 hours'
     and not exists (select 1 from public.orders o where o.session_id = s.id)
     and not exists (select 1 from public.guests x where x.session_id = s.id and x.joined_at > now() - interval '3 hours') then
    update public.sessions set status = 'closed', closed_at = now(), total = 0, paid_method = 'none' where id = s.id;
    s := null;
  end if;
  if s.id is null then
    select tax_percent into tax from public.restaurants where id = t.restaurant_id;
    insert into public.sessions (restaurant_id, table_id, table_label, tax_percent)
      values (t.restaurant_id, t.id, t.label, tax) returning * into s;
  end if;
  if (select count(*) from public.guests where session_id = s.id) >= 30 then raise exception 'This table is full. Please ask the staff'; end if;

  insert into public.guests (session_id, restaurant_id, name, avatar)
    values (s.id, s.restaurant_id, trim(p_name), coalesce(nullif(p_avatar, ''), '🦊')) returning * into g;
  insert into public.guest_tokens (guest_id) values (g.id) returning token into k;
  return jsonb_build_object('token', k);
end $$;

create function public.table_state(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g public.guests; s public.sessions; r public.restaurants;
begin
  g := private.guest_from(p_token);
  if g.id is null then return null; end if;
  select * into s from public.sessions where id = g.session_id;
  select * into r from public.restaurants where id = s.restaurant_id;
  return jsonb_build_object(
    'me', g.id, 'session', s.id, 'status', s.status, 'table', s.table_label, 'accepting', r.accepting_orders,
    'paid_method', s.paid_method,
    'upi', case when r.upi_id = '' then null else jsonb_build_object('id', r.upi_id, 'name', coalesce(nullif(r.upi_name, ''), r.name)) end,
    'guests', (select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'avatar', x.avatar) order by x.joined_at)
               from public.guests x where x.session_id = s.id),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'guest_id', o.guest_id, 'note', o.note, 'created_at', o.created_at,
        'items', (select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'emoji', i.emoji, 'diet', i.diet, 'price', i.price,
                  'qty', i.qty, 'status', i.status) order by i.name, i.id) from public.order_items i where i.order_id = o.id))
        order by o.created_at desc) from public.orders o where o.session_id = s.id), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(q.kind) from public.requests q where q.session_id = s.id and not q.done), '[]'::jsonb),
    'payment', (select jsonb_build_object('status', p.status, 'method', p.method, 'amount', p.amount, 'guest_id', p.guest_id)
                from public.payments p where p.session_id = s.id),
    'bill', private.bill(s.id));
end $$;

-- p_items: [{"id": menu item, "qty": 2}, ...]. Prices always come from the menu, never the phone.
create function public.place_order(p_token uuid, p_key uuid, p_items jsonb, p_note text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare g public.guests; s public.sessions; oid uuid; wanted int; added int; missing text;
begin
  s := private.lock_session(p_token);
  g := private.guest_from(p_token);
  -- a retry on bad wifi must not order twice
  select id into oid from public.orders where guest_id = g.id and client_key = p_key;
  if oid is not null then return oid; end if;

  if not (select accepting_orders from public.restaurants where id = s.restaurant_id) then
    raise exception 'The kitchen is not taking orders right now'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 40 then
    raise exception 'Add something to your order first'; end if;
  if (select count(distinct order_id) from public.order_items where session_id = s.id and status = 'placed') >= 8 then
    raise exception 'Please wait for the staff to accept your earlier orders'; end if;

  select string_agg(m.name, ', ') into missing from public.menu_items m
    where m.restaurant_id = s.restaurant_id and not m.available
      and m.id in (select (e->>'id')::uuid from jsonb_array_elements(p_items) e);
  if missing is not null then raise exception 'Just sold out: %', missing; end if;

  insert into public.orders (session_id, restaurant_id, guest_id, client_key, note)
    values (s.id, s.restaurant_id, g.id, p_key, left(trim(coalesce(p_note, '')), 160)) returning id into oid;
  select count(distinct e->>'id') into wanted from jsonb_array_elements(p_items) e;
  insert into public.order_items (order_id, session_id, restaurant_id, menu_item_id, name, emoji, diet, price, qty)
    select oid, s.id, s.restaurant_id, m.id, m.name, m.emoji, m.diet, m.price, w.qty
    from (select (e->>'id')::uuid as id, sum((e->>'qty')::int)::int as qty from jsonb_array_elements(p_items) e group by 1) w
    join public.menu_items m on m.id = w.id and m.restaurant_id = s.restaurant_id;
  get diagnostics added = row_count;
  if added <> wanted then raise exception 'The menu changed. Please refresh and try again'; end if;
  return oid;
end $$;

-- Changed your mind? Fine, until the staff accept it.
create function public.cancel_item(p_token uuid, p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests;
begin
  perform private.lock_session(p_token);
  g := private.guest_from(p_token);
  update public.order_items i set status = 'cancelled', updated_at = now()
    from public.orders o where o.id = i.order_id and i.id = p_item and o.guest_id = g.id and i.status = 'placed';
  if not found then raise exception 'Too late to cancel, the kitchen already has it'; end if;
end $$;

create function public.call_staff(p_token uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests; s public.sessions;
begin
  s := private.lock_session(p_token);
  g := private.guest_from(p_token);
  insert into public.requests (session_id, restaurant_id, guest_id, kind) values (s.id, s.restaurant_id, g.id, p_kind)
    on conflict (session_id, kind) where not done do nothing;
end $$;

-- The guest says "I paid". Nothing is settled until staff confirm it.
create function public.claim_payment(p_token uuid, p_method text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests; s public.sessions; b jsonb;
begin
  s := private.lock_session(p_token);
  g := private.guest_from(p_token);
  b := private.bill(s.id);
  if (b->>'waiting')::int > 0 then raise exception 'Some items are still waiting for the staff to accept'; end if;
  if (b->>'total')::int = 0 then raise exception 'There is nothing to pay yet'; end if;
  insert into public.payments (session_id, restaurant_id, guest_id, method, amount)
    values (s.id, s.restaurant_id, g.id, p_method, (b->>'total')::int)
    on conflict (session_id) do update set guest_id = excluded.guest_id, method = excluded.method, amount = excluded.amount, created_at = now();
end $$;

-- ---------------------------------------------------------------------- staff

create function private.need_member(rid uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if rid is null or not private.is_member(rid) then raise exception 'You do not have access to this restaurant'; end if;
end $$;
revoke all on function private.need_member(uuid) from public;

-- Everything the live floor and kitchen need, in one round trip.
create function public.staff_live(p_restaurant uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_member(p_restaurant);
  return jsonb_build_object(
    'tables', coalesce((select jsonb_agg(to_jsonb(t) - 'restaurant_id' - 'created_at' order by t.label) from public.dining_tables t
      where t.restaurant_id = p_restaurant and not t.archived), '[]'::jsonb),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'table_id', s.table_id, 'table_label', s.table_label, 'opened_at', s.opened_at,
        'guests', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'avatar', g.avatar) order by g.joined_at) from public.guests g where g.session_id = s.id), '[]'::jsonb),
        'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'guest_id', o.guest_id, 'note', o.note, 'created_at', o.created_at,
          'items', (select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'emoji', i.emoji, 'diet', i.diet, 'price', i.price, 'qty', i.qty,
             'status', i.status, 'updated_at', i.updated_at) order by i.name, i.id) from public.order_items i where i.order_id = o.id)) order by o.created_at)
          from public.orders o where o.session_id = s.id), '[]'::jsonb),
        'requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'guest_id', q.guest_id, 'created_at', q.created_at) order by q.created_at)
          from public.requests q where q.session_id = s.id and not q.done), '[]'::jsonb),
        'payment', (select jsonb_build_object('method', p.method, 'amount', p.amount, 'guest_id', p.guest_id, 'status', p.status) from public.payments p where p.session_id = s.id),
        'bill', private.bill(s.id)) order by s.opened_at)
      from public.sessions s where s.restaurant_id = p_restaurant and s.status = 'open'), '[]'::jsonb),
    'today', (select jsonb_build_object('total', coalesce(sum(s.total), 0), 'visits', count(*) filter (where s.total > 0)) from public.sessions s
      where s.restaurant_id = p_restaurant and s.status = 'closed' and s.paid_method <> 'none'
        and s.closed_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'));
end $$;

create function public.set_item_status(p_items uuid[], p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  if p_status not in ('accepted','cooking','ready','served','rejected') then raise exception 'Unknown status'; end if;
  for rid in select distinct restaurant_id from public.order_items where id = any(p_items) loop
    perform private.need_member(rid);
  end loop;
  perform 1 from public.sessions s where s.id in (select session_id from public.order_items where id = any(p_items)) order by s.id for update;
  update public.order_items i set status = p_status, updated_at = now()
    from public.sessions s
    where s.id = i.session_id and s.status = 'open' and i.id = any(p_items) and i.status not in ('cancelled','rejected') and i.status <> p_status;
end $$;

create function public.finish_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_member((select restaurant_id from public.requests where id = p_request));
  update public.requests set done = true where id = p_request;
end $$;

-- Settle the bill and free the table. method 'none' clears it without payment.
-- p_expected is the total staff saw, so a late order can't slip in unpaid.
create function public.close_session(p_session uuid, p_method text, p_expected int) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sessions; b jsonb;
begin
  select * into s from public.sessions where id = p_session for update;
  perform private.need_member(s.restaurant_id);
  if s.status = 'closed' then return; end if;
  b := private.bill(s.id);
  if p_method <> 'none' and ((b->>'total')::int <> p_expected or (b->>'waiting')::int > 0) then
    raise exception 'The bill just changed. Check it and try again'; end if;
  update public.order_items set status = 'rejected', updated_at = now() where session_id = s.id and status = 'placed';
  update public.requests set done = true where session_id = s.id and not done;
  if p_method = 'none' then
    delete from public.payments where session_id = s.id;
  else
    insert into public.payments (session_id, restaurant_id, method, amount, status) values (s.id, s.restaurant_id, p_method, p_expected, 'confirmed')
      on conflict (session_id) do update set method = excluded.method, amount = excluded.amount, status = 'confirmed';
  end if;
  update public.sessions set status = 'closed', closed_at = now(), total = (b->>'total')::int, paid_method = p_method where id = s.id;
end $$;

create function public.move_session(p_session uuid, p_table uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sessions; t public.dining_tables;
begin
  select * into s from public.sessions where id = p_session and status = 'open' for update;
  perform private.need_member(s.restaurant_id);
  select * into t from public.dining_tables where id = p_table and restaurant_id = s.restaurant_id and not archived for update;
  if t.id is null then raise exception 'That table does not exist'; end if;
  if exists (select 1 from public.sessions where table_id = t.id and status = 'open') then raise exception 'Table % is already taken', t.label; end if;
  update public.sessions set table_id = t.id, table_label = t.label where id = s.id;
end $$;

create function public.set_available(p_item uuid, p_available boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need_member((select restaurant_id from public.menu_items where id = p_item));
  update public.menu_items set available = p_available where id = p_item;
end $$;

-- ---------------------------------------------------------- account and set-up

-- Turns "the owner typed my email" into real access. Requires a verified email.
create function public.my_restaurants() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); mail text;
begin
  if me is null then raise exception 'Please sign in'; end if;
  select lower(email) into mail from auth.users where id = me and email_confirmed_at is not null;
  if mail is not null then
    insert into public.members (restaurant_id, user_id, role, email)
      select restaurant_id, me, 'staff', mail from public.invites where email = mail on conflict do nothing;
    delete from public.invites where email = mail;
  end if;
  return coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('role', m.role) order by r.created_at)
    from public.members m join public.restaurants r on r.id = m.restaurant_id where m.user_id = me), '[]'::jsonb);
end $$;

create function public.create_restaurant(p_name text, p_emoji text, p_tables int, p_sample_menu boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); rid uuid; tid uuid; cid uuid; n int := least(greatest(coalesce(p_tables, 6), 1), 24); cols int; row_count int; i int;
begin
  if me is null then raise exception 'Please sign in'; end if;
  if (select count(*) from public.members where user_id = me and role = 'owner') >= 20 then raise exception 'Restaurant limit reached'; end if;
  insert into public.restaurants (name, emoji) values (trim(p_name), coalesce(nullif(p_emoji, ''), '🍛')) returning id into rid;
  insert into public.members (restaurant_id, user_id, role, email)
    values (rid, me, 'owner', coalesce((select lower(email) from auth.users where id = me), ''));

  -- a tidy starting floor, with one QR per table
  cols := case when n <= 4 then 2 when n <= 9 then 3 when n <= 16 then 4 else 6 end;
  row_count := ceil(n::numeric / cols);
  for i in 0..n - 1 loop
    insert into public.dining_tables (restaurant_id, label, seats, shape, x, y)
      values (rid, (i + 1)::text, (array[4, 2, 6])[1 + i % 3], (array['square', 'round', 'long'])[1 + i % 3],
        (1000 * (i % cols + 0.5) / cols)::int, (640 * (i / cols + 0.5) / row_count)::int) returning id into tid;
    insert into public.qr_codes (restaurant_id, table_id) values (rid, tid);
  end loop;

  if p_sample_menu then
    insert into public.menu_categories (restaurant_id, name, emoji, sort) values (rid, 'Starters', '🔥', 1) returning id into cid;
    insert into public.menu_items (restaurant_id, category_id, name, description, price, diet, spice, emoji, popular, sort) values
      (rid, cid, 'Paneer Tikka', 'Charred cottage cheese, peppers, mint chutney', 26000, 'veg', 2, '🧀', true, 1),
      (rid, cid, 'Chicken 65', 'Curry leaves, red chilli, a squeeze of lime', 29000, 'nonveg', 3, '🍗', true, 2),
      (rid, cid, 'Crispy Corn', 'Tossed with pepper and spring onion', 19000, 'veg', 1, '🌽', false, 3);
    insert into public.menu_categories (restaurant_id, name, emoji, sort) values (rid, 'Mains', '🍛', 2) returning id into cid;
    insert into public.menu_items (restaurant_id, category_id, name, description, price, diet, spice, emoji, popular, sort) values
      (rid, cid, 'Butter Chicken', 'Slow-simmered tomato and butter gravy', 36000, 'nonveg', 1, '🍲', true, 1),
      (rid, cid, 'Dal Makhani', 'Black lentils, cooked overnight', 24000, 'veg', 1, '🥣', false, 2),
      (rid, cid, 'Hyderabadi Biryani', 'Dum-cooked with saffron, served with raita', 34000, 'nonveg', 2, '🍚', true, 3),
      (rid, cid, 'Egg Curry', 'Boiled eggs in onion masala', 21000, 'egg', 2, '🥚', false, 4);
    insert into public.menu_categories (restaurant_id, name, emoji, sort) values (rid, 'Breads', '🫓', 3) returning id into cid;
    insert into public.menu_items (restaurant_id, category_id, name, description, price, diet, emoji, sort) values
      (rid, cid, 'Butter Naan', 'Straight from the tandoor', 6000, 'veg', '🫓', 1),
      (rid, cid, 'Laccha Paratha', 'Flaky, layered whole wheat', 7000, 'veg', '🥞', 2);
    insert into public.menu_categories (restaurant_id, name, emoji, sort) values (rid, 'Drinks and Desserts', '🥭', 4) returning id into cid;
    insert into public.menu_items (restaurant_id, category_id, name, description, price, diet, emoji, popular, sort) values
      (rid, cid, 'Mango Lassi', 'Thick, cold, not too sweet', 12000, 'veg', '🥭', true, 1),
      (rid, cid, 'Masala Chai', 'Ginger and cardamom', 5000, 'veg', '☕', false, 2),
      (rid, cid, 'Gulab Jamun', 'Two pieces, served warm', 11000, 'veg', '🍮', false, 3);
  end if;
  return rid;
end $$;

-- ------------------------------------------------------------ who can call what
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.open_qr(text), public.join_table(text, text, text), public.table_state(uuid),
  public.place_order(uuid, uuid, jsonb, text), public.cancel_item(uuid, uuid), public.call_staff(uuid, text),
  public.claim_payment(uuid, text) to anon, authenticated;
grant execute on function public.staff_live(uuid), public.set_item_status(uuid[], text), public.finish_request(uuid),
  public.close_session(uuid, text, int), public.move_session(uuid, uuid), public.set_available(uuid, boolean),
  public.my_restaurants(), public.create_restaurant(text, text, int, boolean) to authenticated;
