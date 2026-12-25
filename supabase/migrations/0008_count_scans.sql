-- Chatpat: loading the page is not a scan. The phone reports one scan per visit instead,
-- so refreshes and staff previews no longer inflate the number.

create or replace function public.open_qr(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q public.qr_codes; r public.restaurants; t public.dining_tables;
begin
  select * into q from public.qr_codes where code = upper(trim(p_code));
  if q.id is null then return jsonb_build_object('state', 'unknown'); end if;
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

create function public.count_scan(p_code text) returns void
language sql security definer set search_path = '' as $$
  update public.qr_codes set scan_count = scan_count + 1, last_scanned_at = now() where code = upper(trim(p_code));
$$;
revoke all on function public.count_scan(text) from public, anon, authenticated;
grant execute on function public.count_scan(text) to anon, authenticated;
