-- Chatpat: settings that belong to whoever runs the platform, not to one restaurant.

create table public.platform (
  id boolean primary key default true check (id), -- only ever one row
  site_url text not null default '' check (site_url = '' or site_url ~ '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$'),
  updated_at timestamptz not null default now()
);
insert into public.platform default values;

-- Rows are added by hand in the SQL editor. Nothing in the app can create a super admin.
create table public.super_admins (
  user_id uuid primary key references auth.users on delete cascade
);

alter table public.platform enable row level security;
alter table public.super_admins enable row level security;
revoke all on public.platform, public.super_admins from anon, authenticated;

create function private.is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.super_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_super() from public;

create function public.app_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('site_url', p.site_url, 'is_super', private.is_super()) from public.platform p;
$$;

create function public.platform_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_super() then raise exception 'This page is for the platform owner'; end if;
  return jsonb_build_object(
    'site_url', (select site_url from public.platform),
    'printed', (select count(*) from public.qr_codes where printed_at is not null),
    'restaurants', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'emoji', r.emoji, 'logo_url', r.logo_url, 'created_at', r.created_at, 'accepting', r.accepting_orders,
        'owner', (select m.email from public.members m where m.restaurant_id = r.id and m.role = 'owner' order by m.created_at limit 1),
        'tables', (select count(*) from public.dining_tables t where t.restaurant_id = r.id and not t.archived),
        'orders', (select count(*) from public.orders o where o.restaurant_id = r.id and o.created_at > now() - interval '30 days'),
        'last_order', (select max(o.created_at) from public.orders o where o.restaurant_id = r.id)) order by r.created_at desc)
      from public.restaurants r), '[]'::jsonb));
end $$;

create function public.set_site_url(p_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_super() then raise exception 'This page is for the platform owner'; end if;
  update public.platform set site_url = lower(rtrim(trim(p_url), '/')), updated_at = now() where id;
end $$;

revoke all on function public.app_config(), public.platform_overview(), public.set_site_url(text) from public, anon, authenticated;
grant execute on function public.app_config(), public.platform_overview(), public.set_site_url(text) to authenticated;
