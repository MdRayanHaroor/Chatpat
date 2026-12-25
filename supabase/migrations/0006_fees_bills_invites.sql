-- Chatpat: any number of fees, a detailed bills page, and invites that say who they are from.

-- ----------------------------------------------------------------------- fees
-- Every fee is worked out on the food only, never on another fee.
-- optional = starts off; a guest (or staff, when asked) turns it on for that bill.
create table public.fees (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  kind text not null default 'percent' check (kind in ('percent','flat')),
  value numeric(10,2) not null default 0, -- percent, or paise when flat
  optional boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (value >= 0 and (kind = 'flat' and value <= 1000000 or kind = 'percent' and value <= 100))
);
create index on public.fees (restaurant_id);
alter table public.fees enable row level security;
revoke all on public.fees from anon, authenticated;
grant select, insert, update, delete on public.fees to authenticated;
create policy "members read" on public.fees for select to authenticated using (private.is_member(restaurant_id));
create policy "owner insert" on public.fees for insert to authenticated with check (private.is_owner(restaurant_id));
create policy "owner update" on public.fees for update to authenticated using (private.is_owner(restaurant_id)) with check (private.is_owner(restaurant_id));
create policy "owner delete" on public.fees for delete to authenticated using (private.is_owner(restaurant_id));

-- restaurants.tax_percent is no longer read; the first fee takes its place
insert into public.fees (restaurant_id, name, kind, value) select id, 'GST', 'percent', tax_percent from public.restaurants;
create function private.seed_fees() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.fees (restaurant_id, name, kind, value) values (new.id, 'GST', 'percent', 5);
  return null;
end $$;
create trigger seed_fees after insert on public.restaurants for each row execute function private.seed_fees();

-- A visit keeps the fees it started with, so changing prices never alters a bill in progress.
alter table public.sessions add column fees jsonb not null default '[]', add column closed_by text not null default '';
update public.sessions set fees = jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'name', 'GST', 'kind', 'percent', 'value', tax_percent, 'optional', false, 'on', true))
  where tax_percent > 0;
create function private.snapshot_fees() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'kind', f.kind, 'value', f.value, 'optional', f.optional, 'on', not f.optional) order by f.created_at, f.name), '[]'::jsonb)
    into new.fees from public.fees f where f.restaurant_id = new.restaurant_id and f.active and f.value > 0;
  return new;
end $$;
create trigger snapshot_fees before insert on public.sessions for each row execute function private.snapshot_fees();

create or replace function private.bill(sid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (
    select coalesce(sum(i.price * i.qty) filter (where i.status in ('accepted','cooking','ready','served')), 0)::int as subtotal,
           count(*) filter (where i.status = 'placed')::int as waiting
    from public.order_items i where i.session_id = sid
  ), s as (select fees, case when paying_until > now() then paying_guest end as paying from public.sessions where id = sid),
  f as (
    select e.fee || jsonb_build_object('amount', e.amount) as fee, e.amount, (e.fee->>'on')::boolean as is_on, e.n
    from (select x.fee, x.n, case when t.subtotal = 0 then 0 when x.fee->>'kind' = 'flat' then (x.fee->>'value')::numeric::int
        else round(t.subtotal * (x.fee->>'value')::numeric / 100)::int end as amount
      from s, t, jsonb_array_elements(s.fees) with ordinality x(fee, n)) e
    where e.amount > 0
  ), extra as (select coalesce(sum(amount) filter (where is_on), 0)::int as total, coalesce(jsonb_agg(fee order by n), '[]'::jsonb) as list from f)
  select jsonb_build_object(
    'subtotal', t.subtotal,
    'fees', extra.list,
    'total', t.subtotal + extra.total,
    'waiting', t.waiting,
    'paying', s.paying,
    -- read by app versions from before fees existed
    'tax', extra.total,
    'tax_percent', case when t.subtotal = 0 then 0 else round(extra.total * 100.0 / t.subtotal, 2) end)
  from t, s, extra;
$$;

create function private.switch_fee(sid uuid, p_fee uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.sessions s, jsonb_array_elements(s.fees) e where s.id = sid and (e->>'id')::uuid = p_fee and (e->>'optional')::boolean) then
    raise exception 'That fee is not optional'; end if;
  update public.sessions s set fees = (select jsonb_agg(case when (e.fee->>'id')::uuid = p_fee then e.fee || jsonb_build_object('on', p_on) else e.fee end order by e.n)
    from jsonb_array_elements(s.fees) with ordinality e(fee, n)) where s.id = sid;
end $$;
revoke all on function private.switch_fee(uuid, uuid, boolean) from public;

create function public.guest_fee(p_token uuid, p_fee uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests; s public.sessions;
begin
  s := private.lock_session(p_token);
  g := private.guest_from(p_token);
  perform private.check_payer(s, g.id);
  if exists (select 1 from public.payments where session_id = s.id) then raise exception 'The bill is already being paid. Please ask the staff'; end if;
  perform private.switch_fee(s.id, p_fee, p_on);
end $$;

create function public.staff_fee(p_session uuid, p_fee uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sessions;
begin
  select * into s from public.sessions where id = p_session for update;
  perform private.need_member(s.restaurant_id);
  if s.status <> 'open' then raise exception 'This bill is already closed'; end if;
  perform private.switch_fee(s.id, p_fee, p_on);
end $$;

-- ---------------------------------------------------------------------- bills
create function private.note_closer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.closed_by := coalesce((select m.email from public.members m where m.restaurant_id = new.restaurant_id and m.user_id = auth.uid()), '');
  return new;
end $$;
create trigger note_closer before update on public.sessions for each row
  when (new.status = 'closed' and old.status = 'open') execute function private.note_closer();

-- Bills finished in a period, plus every table still open if the period reaches now.
create function public.staff_bills(p_restaurant uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need_member(p_restaurant);
  return coalesce((select jsonb_agg(b.row order by b.at desc) from (
    select coalesce(s.closed_at, now()) as at, jsonb_build_object(
      'id', s.id, 'table_label', s.table_label, 'status', s.status, 'opened_at', s.opened_at, 'closed_at', s.closed_at, 'closed_by', s.closed_by,
      'method', coalesce(s.paid_method, (select p.method from public.payments p where p.session_id = s.id)),
      'payer', (select g.name from public.payments p join public.guests g on g.id = p.guest_id where p.session_id = s.id),
      'guests', (select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'avatar', g.avatar) order by g.joined_at) from public.guests g where g.session_id = s.id),
      'dishes', (select coalesce(sum(i.qty), 0) from public.order_items i where i.session_id = s.id and i.status in ('accepted','cooking','ready','served')),
      'bill', private.bill(s.id)) as row
    from public.sessions s
    where s.restaurant_id = p_restaurant
      and case when s.status = 'open' then p_to >= now() and exists (select 1 from public.orders o where o.session_id = s.id)
               else s.total > 0 and s.closed_at >= p_from and s.closed_at < p_to end
    order by coalesce(s.closed_at, now()) desc limit 1000) b), '[]'::jsonb);
end $$;

-- -------------------------------------------------------------------- invites
alter table public.invites add column invited_by uuid default auth.uid() references auth.users on delete set null;
revoke insert on public.invites from authenticated;
grant insert (restaurant_id, email) on public.invites to authenticated;

-- Safe to show before sign-in: only someone holding the secret link can ask.
create function public.invite_info(p_invite uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('email', v.email, 'used', v.used_at is not null,
    'restaurant', r.name, 'emoji', r.emoji, 'logo_url', r.logo_url, 'theme_color', r.theme_color,
    'invited_by', coalesce((select u.email from auth.users u where u.id = v.invited_by),
      (select m.email from public.members m where m.restaurant_id = r.id and m.role = 'owner' order by m.created_at limit 1)))
  from public.invites v join public.restaurants r on r.id = v.restaurant_id where v.id = p_invite;
$$;

revoke all on function public.guest_fee(uuid, uuid, boolean), public.staff_fee(uuid, uuid, boolean),
  public.staff_bills(uuid, timestamptz, timestamptz), public.invite_info(uuid) from public, anon, authenticated;
grant execute on function public.guest_fee(uuid, uuid, boolean), public.invite_info(uuid) to anon, authenticated;
grant execute on function public.staff_fee(uuid, uuid, boolean), public.staff_bills(uuid, timestamptz, timestamptz) to authenticated;
