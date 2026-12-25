-- Chatpat: staff join through a private link the owner sends them.
-- Sign-up does not verify emails, so an email address alone must never grant access.

alter table public.invites add column used_at timestamptz;

create or replace function public.my_restaurants() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Please sign in'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('role', m.role) order by r.created_at)
    from public.members m join public.restaurants r on r.id = m.restaurant_id where m.user_id = me), '[]'::jsonb);
end $$;

-- The invite id is the secret, and it only works once, for the email it was made for.
create function public.accept_invite(p_invite uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); mail text; v public.invites;
begin
  if me is null then raise exception 'Please sign in'; end if;
  select lower(email) into mail from auth.users where id = me;
  select * into v from public.invites where id = p_invite for update;
  if v.id is null then raise exception 'This invite was cancelled. Ask the owner for a new one'; end if;
  if v.email is distinct from mail then raise exception 'This invite is for another email address'; end if;
  if v.used_at is not null then
    if exists (select 1 from public.members m where m.restaurant_id = v.restaurant_id and m.user_id = me) then return v.restaurant_id; end if;
    raise exception 'This invite was already used. Ask the owner for a new one';
  end if;
  insert into public.members (restaurant_id, user_id, role, email) values (v.restaurant_id, me, 'staff', mail) on conflict do nothing;
  update public.invites set used_at = now() where id = v.id;
  return v.restaurant_id;
end $$;

revoke all on function public.accept_invite(uuid) from public, anon, authenticated;
grant execute on function public.accept_invite(uuid) to authenticated;
