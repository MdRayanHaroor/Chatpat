-- Chatpat: only one person at a table can be paying at a time.
-- The hold ends when they back out, or after 5 minutes if their phone dies.

alter table public.sessions add column paying_guest uuid references public.guests on delete set null, add column paying_until timestamptz;

create or replace function private.bill(sid uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (
    select coalesce(sum(i.price * i.qty) filter (where i.status in ('accepted','cooking','ready','served')), 0)::int as subtotal,
           count(*) filter (where i.status = 'placed')::int as waiting
    from public.order_items i where i.session_id = sid
  ), s as (select tax_percent, case when paying_until > now() then paying_guest end as paying from public.sessions where id = sid)
  select jsonb_build_object(
    'subtotal', t.subtotal,
    'tax_percent', s.tax_percent,
    'tax', round(t.subtotal * s.tax_percent / 100)::int,
    'total', t.subtotal + round(t.subtotal * s.tax_percent / 100)::int,
    'waiting', t.waiting,
    'paying', s.paying)
  from t, s;
$$;

-- Stops anyone but the person already paying. The visit row must be locked first.
create function private.check_payer(s public.sessions, gid uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare who text;
begin
  if s.paying_until > now() and s.paying_guest <> gid then
    select name into who from public.guests where id = s.paying_guest;
    raise exception '% is paying right now', who;
  end if;
  select g.name into who from public.payments p join public.guests g on g.id = p.guest_id where p.session_id = s.id and p.guest_id <> gid;
  if who is not null then raise exception '% has already paid or asked to pay. Please check with the staff', who; end if;
end $$;
revoke all on function private.check_payer(public.sessions, uuid) from public;

create function public.start_payment(p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests; s public.sessions; b jsonb;
begin
  s := private.lock_session(p_token);
  g := private.guest_from(p_token);
  perform private.check_payer(s, g.id);
  b := private.bill(s.id);
  if (b->>'waiting')::int > 0 then raise exception 'Some items are still waiting for the staff to accept'; end if;
  if (b->>'total')::int = 0 then raise exception 'There is nothing to pay yet'; end if;
  update public.sessions set paying_guest = g.id, paying_until = now() + interval '5 minutes' where id = s.id;
end $$;

create function public.stop_payment(p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests;
begin
  g := private.guest_from(p_token);
  update public.sessions set paying_guest = null, paying_until = null where id = g.session_id and paying_guest = g.id;
end $$;

create or replace function public.claim_payment(p_token uuid, p_method text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.guests; s public.sessions; b jsonb;
begin
  s := private.lock_session(p_token);
  g := private.guest_from(p_token);
  perform private.check_payer(s, g.id);
  b := private.bill(s.id);
  if (b->>'waiting')::int > 0 then raise exception 'Some items are still waiting for the staff to accept'; end if;
  if (b->>'total')::int = 0 then raise exception 'There is nothing to pay yet'; end if;
  insert into public.payments (session_id, restaurant_id, guest_id, method, amount)
    values (s.id, s.restaurant_id, g.id, p_method, (b->>'total')::int)
    on conflict (session_id) do update set guest_id = excluded.guest_id, method = excluded.method, amount = excluded.amount, created_at = now();
  update public.sessions set paying_guest = null, paying_until = null where id = s.id;
end $$;

revoke all on function public.start_payment(uuid), public.stop_payment(uuid) from public, anon, authenticated;
grant execute on function public.start_payment(uuid), public.stop_payment(uuid) to anon, authenticated;
