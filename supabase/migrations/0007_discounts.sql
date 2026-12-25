-- Chatpat: discounts live beside fees and are copied onto a visit the same way.
-- They come off the food first, so percentage fees and GST are charged on the reduced amount.
-- optional means "guests choose" for a fee, and "staff add it" for a discount.

alter table public.fees
  add column type text not null default 'fee' check (type in ('fee','discount')),
  add column min_subtotal int not null default 0 check (min_subtotal between 0 and 100000000);

create or replace function private.snapshot_fees() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'type', f.type, 'name', f.name, 'kind', f.kind, 'value', f.value, 'min', f.min_subtotal,
      'optional', f.optional, 'on', not f.optional) order by f.type = 'fee', f.created_at, f.name), '[]'::jsonb)
    into new.fees from public.fees f where f.restaurant_id = new.restaurant_id and f.active and f.value > 0;
  return new;
end $$;

create or replace function private.bill(sid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.sessions; e jsonb; list jsonb := '[]'; sub int; waiting int; net int; extra int := 0; amt int; is_on boolean;
begin
  select * into s from public.sessions where id = sid;
  select coalesce(sum(i.price * i.qty) filter (where i.status in ('accepted','cooking','ready','served')), 0)::int, count(*) filter (where i.status = 'placed')::int
    into sub, waiting from public.order_items i where i.session_id = sid;
  net := sub;
  for e in select x.v from jsonb_array_elements(s.fees) with ordinality x(v, n) order by coalesce(x.v->>'type', 'fee') = 'fee', x.n loop
    e := jsonb_build_object('type', 'fee') || e;
    is_on := (e->>'on')::boolean;
    if e->>'type' = 'discount' then
      amt := case when sub < coalesce((e->>'min')::int, 0) then 0 when e->>'kind' = 'flat' then (e->>'value')::numeric::int
        else round(sub * (e->>'value')::numeric / 100)::int end;
      amt := least(amt, net); -- never below zero
      if is_on then net := net - amt; end if;
      -- guests are not told about discounts that staff have not given
      if amt > 0 and (is_on or auth.uid() is not null) then list := list || jsonb_build_array(e || jsonb_build_object('amount', amt)); end if;
    else
      amt := case when sub = 0 then 0 when e->>'kind' = 'flat' then (e->>'value')::numeric::int else round(net * (e->>'value')::numeric / 100)::int end;
      if is_on then extra := extra + amt; end if;
      if amt > 0 then list := list || jsonb_build_array(e || jsonb_build_object('amount', amt)); end if;
    end if;
  end loop;
  return jsonb_build_object('subtotal', sub, 'fees', list, 'total', net + extra, 'waiting', waiting,
    'paying', case when s.paying_until > now() then s.paying_guest end,
    -- read by app versions from before fees existed
    'tax', net + extra - sub, 'tax_percent', case when sub = 0 then 0 else round((net + extra - sub) * 100.0 / sub, 2) end);
end $$;

create or replace function public.guest_fee(p_token uuid, p_fee uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests; s public.sessions;
begin
  s := private.lock_session(p_token);
  g := private.guest_from(p_token);
  perform private.check_payer(s, g.id);
  if exists (select 1 from public.payments where session_id = s.id) then raise exception 'The bill is already being paid. Please ask the staff'; end if;
  if exists (select 1 from jsonb_array_elements(s.fees) e where (e->>'id')::uuid = p_fee and e->>'type' = 'discount') then raise exception 'Only the staff can add a discount'; end if;
  perform private.switch_fee(s.id, p_fee, p_on);
end $$;

-- as before, but a meal discounted to nothing still leaves a bill behind
create or replace function public.staff_bills(p_restaurant uuid, p_from timestamptz, p_to timestamptz) returns jsonb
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
               else s.closed_at >= p_from and s.closed_at < p_to
                 and exists (select 1 from public.order_items i where i.session_id = s.id and i.status in ('accepted','cooking','ready','served')) end
    order by coalesce(s.closed_at, now()) desc limit 1000) b), '[]'::jsonb);
end $$;
