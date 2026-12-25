-- Run against a scratch database only. Everything rolls back.
begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-000000000001','owner@test.in',now()),('00000000-0000-0000-0000-000000000002','rival@test.in',now()),
 ('00000000-0000-0000-0000-000000000003','staff@test.in',now());
create temp table v(k text primary key, val text); grant all on v to anon, authenticated;
create function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not ilike '%'||want||'%' then raise exception 'wrong error for %: %', q, sqlerrm; end if; return; end;
  raise exception 'should have failed: %', q;
end $$;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %', m; end if; end $$;
create function pg_temp.g(x text) returns text language sql as $$ select val from v where k = x $$;

set local role authenticated; set local request.uid = '00000000-0000-0000-0000-000000000001';
insert into v values ('rid', create_restaurant('Test Dhaba','🍛',6,true));
insert into v select 'qr', code from qr_codes q join dining_tables t on t.id=q.table_id where t.label='1';
insert into v select 'spare', id from qr_codes q order by created_at, id desc limit 1;
insert into v select 't2', id from dining_tables where label='2';
insert into v select 'naan', id from menu_items where name='Butter Naan';
insert into v select 'dal', id from menu_items where name='Dal Makhani';
insert into invites(restaurant_id,email) values (pg_temp.g('rid')::uuid,'staff@test.in');
insert into v select 'inv', id from invites;
select pg_temp.fails($q$update qr_codes set code='AAAA'$q$,'permission denied');

insert into fees(restaurant_id,name,kind,value) values (pg_temp.g('rid')::uuid,'Packing','flat',2000),(pg_temp.g('rid')::uuid,'Zero','flat',0);
insert into fees(restaurant_id,name,kind,value,optional) values (pg_temp.g('rid')::uuid,'Service charge','percent',10,true);
insert into fees(restaurant_id,type,name,kind,value,optional,min_subtotal) values (pg_temp.g('rid')::uuid,'discount','Friends','percent',10,true,0),(pg_temp.g('rid')::uuid,'discount','Big table','flat',5000,false,100000);
select pg_temp.fails($q$update fees set value=101 where kind='percent'$q$,'check');
-- guest
set local role anon; select pg_temp.ok(invite_info(pg_temp.g('inv')::uuid)->>'restaurant'='Test Dhaba' and invite_info(pg_temp.g('inv')::uuid)->>'invited_by'='owner@test.in','invite says who and where');
select pg_temp.fails('select * from fees','permission denied'); set local request.uid = '';
select pg_temp.fails('select * from orders','permission denied');
select pg_temp.fails('select * from guest_tokens','permission denied');
select pg_temp.fails('select private.bill(gen_random_uuid())','permission denied');
select pg_temp.ok(open_qr('nope')->>'state'='unknown','unknown qr');
select pg_temp.ok(open_qr(lower(pg_temp.g('qr')))->>'table'='1','qr opens table 1');
select count_scan(lower(pg_temp.g('qr')));
insert into v select 'tok', join_table(pg_temp.g('qr'),'Asha','🦊')->>'token';
insert into v select 'tok2', join_table(pg_temp.g('qr'),'Ravi','🐼')->>'token';
insert into v values ('key', gen_random_uuid());
insert into v select 'o1', place_order(pg_temp.g('tok')::uuid, pg_temp.g('key')::uuid, jsonb_build_array(jsonb_build_object('id',pg_temp.g('naan'),'qty',3,'price',1),jsonb_build_object('id',pg_temp.g('dal'),'qty',1)),'less oil');
select pg_temp.ok(place_order(pg_temp.g('tok')::uuid, pg_temp.g('key')::uuid, '[]','')::text=pg_temp.g('o1'),'retry is idempotent');
select pg_temp.ok(jsonb_array_length(table_state(pg_temp.g('tok2')::uuid)->'orders')=1,'friend sees order');
select pg_temp.fails(format('select place_order(%L,gen_random_uuid(),%L)',pg_temp.g('tok'),jsonb_build_array(jsonb_build_object('id',pg_temp.g('naan'),'qty',-1))),'check');
select pg_temp.fails(format('select cancel_item(%L,%L)',pg_temp.g('tok2'),table_state(pg_temp.g('tok')::uuid)#>>'{orders,0,items,0,id}'),'Too late');
select pg_temp.fails(format('select claim_payment(%L,%L)',pg_temp.g('tok'),'upi'),'waiting');
select call_staff(pg_temp.g('tok')::uuid,'water'); select call_staff(pg_temp.g('tok2')::uuid,'water');
select pg_temp.fails(format('select staff_live(%L)',pg_temp.g('rid')),'permission denied');

-- rival owner sees and touches nothing
set local role authenticated; set local request.uid = '00000000-0000-0000-0000-000000000002';
select pg_temp.ok((select count(*) from order_items)=0 and (select count(*) from restaurants)=0,'rival sees nothing');
select pg_temp.fails(format('select staff_live(%L)',pg_temp.g('rid')),'access');
select pg_temp.fails(format('insert into menu_categories(restaurant_id,name) values(%L,%L)',pg_temp.g('rid'),'x'),'row-level');

-- staff by invite
set local request.uid = '00000000-0000-0000-0000-000000000003';
select pg_temp.ok(jsonb_array_length(my_restaurants())=0,'a matching email alone gives nothing');
select pg_temp.fails('select accept_invite(gen_random_uuid())','cancelled');
set local request.uid = '00000000-0000-0000-0000-000000000002';
select pg_temp.fails(format('select accept_invite(%L)',pg_temp.g('inv')),'another email');
set local request.uid = '00000000-0000-0000-0000-000000000003';
select pg_temp.ok(accept_invite(pg_temp.g('inv')::uuid)::text=pg_temp.g('rid'),'invite link works');
select pg_temp.ok(my_restaurants()#>>'{0,role}'='staff','joined as staff');
select pg_temp.ok(jsonb_array_length(staff_live(pg_temp.g('rid')::uuid)#>'{sessions,0,requests}')=1,'one water request');
insert into v select 'sid', staff_live(pg_temp.g('rid')::uuid)#>>'{sessions,0,id}';
select set_item_status(array(select id from order_items),'accepted');
select pg_temp.ok((staff_live(pg_temp.g('rid')::uuid)#>>'{sessions,0,bill,total}')::int=46100,'(3x60+240)*1.05 + 20 packing, optional off');
select pg_temp.ok(jsonb_array_length(staff_live(pg_temp.g('rid')::uuid)#>'{sessions,0,bill,fees}')=4,'zero fee and unmet minimum hidden');
set local role anon; set local request.uid=''; select pg_temp.ok(table_state(pg_temp.g('tok')::uuid)#>>'{bill,fees}' not like '%Friends%','guest not told of staff discount'); set local role authenticated; set local request.uid = '00000000-0000-0000-0000-000000000003';
insert into v select e->>'name', e->>'id' from jsonb_array_elements(staff_live(pg_temp.g('rid')::uuid)#>'{sessions,0,bill,fees}') e;
select pg_temp.fails(format('select staff_fee(%L,%L,false)',pg_temp.g('sid'),pg_temp.g('GST')),'not optional');
set local role anon; select guest_fee(pg_temp.g('tok')::uuid,pg_temp.g('Service charge')::uuid,true);
select pg_temp.ok((table_state(pg_temp.g('tok')::uuid)#>>'{bill,total}')::int=50300,'guest adds 42 service, not taxed');
select pg_temp.fails(format('select guest_fee(%L,%L,true)',pg_temp.g('tok'),pg_temp.g('Friends')),'Only the staff');
set local role authenticated; select staff_fee(pg_temp.g('sid')::uuid,pg_temp.g('Service charge')::uuid,false);
select staff_fee(pg_temp.g('sid')::uuid,pg_temp.g('Friends')::uuid,true);
select pg_temp.ok((staff_live(pg_temp.g('rid')::uuid)#>>'{sessions,0,bill,total}')::int=41690,'(420-42)*1.05 + 20: tax on the reduced price');
select staff_fee(pg_temp.g('sid')::uuid,pg_temp.g('Friends')::uuid,false);
select pg_temp.ok(jsonb_array_length(staff_bills(pg_temp.g('rid')::uuid,now()-interval '1 day',now()+interval '1 day'))=1,'open bill listed');
update fees set value=50;
update menu_items set price=1; -- silently filtered: staff are not owners
select pg_temp.ok((select max(price) from menu_items)>1,'staff cannot edit prices');
select pg_temp.fails(format('update dining_tables set archived=true; select close_session(%L,%L,1)',pg_temp.g('sid'),'cash'),'changed');
select move_session(pg_temp.g('sid')::uuid,pg_temp.g('t2')::uuid);

set local role anon;
select pg_temp.ok(table_state(pg_temp.g('tok')::uuid)->>'table'='2','guest follows the move');
select start_payment(pg_temp.g('tok')::uuid);
select pg_temp.ok(table_state(pg_temp.g('tok2')::uuid)#>>'{bill,paying}' = table_state(pg_temp.g('tok')::uuid)->>'me','friend sees who is paying');
select pg_temp.fails(format('select start_payment(%L)',pg_temp.g('tok2')),'Asha is paying');
select pg_temp.fails(format('select claim_payment(%L,%L)',pg_temp.g('tok2'),'upi'),'Asha is paying');
select stop_payment(pg_temp.g('tok2')::uuid);
select pg_temp.fails(format('select start_payment(%L)',pg_temp.g('tok2')),'Asha is paying');
select stop_payment(pg_temp.g('tok')::uuid);
select start_payment(pg_temp.g('tok2')::uuid);
reset role; update sessions set paying_until = now() - interval '1 second' where status='open'; set local role anon;
select start_payment(pg_temp.g('tok')::uuid);
select claim_payment(pg_temp.g('tok')::uuid,'upi');
select pg_temp.fails(format('select start_payment(%L)',pg_temp.g('tok2')),'already paid');
select pg_temp.fails(format('select guest_fee(%L,%L,true)',pg_temp.g('tok'),pg_temp.g('Service charge')),'already being paid');
set local role authenticated;
select close_session(pg_temp.g('sid')::uuid,'upi',46100);
select pg_temp.ok((staff_live(pg_temp.g('rid')::uuid)#>>'{today,total}')::int=46100,'today total');
set local role anon;
select pg_temp.ok(table_state(pg_temp.g('tok')::uuid)->>'status'='closed','guest sees closed');
select pg_temp.fails(format('select place_order(%L,gen_random_uuid(),%L)',pg_temp.g('tok'),'[]'),'closed');

-- QR lifecycle: scanned codes survive deletion, pause and re-point work
set local role authenticated; set local request.uid = '00000000-0000-0000-0000-000000000001';
select pg_temp.ok((select scan_count from qr_codes where code=pg_temp.g('qr'))=1,'opening the page is not a scan');
delete from qr_codes where code=pg_temp.g('qr');
select pg_temp.ok((select count(*) from qr_codes)=6,'scanned qr cannot be deleted');
update qr_codes set table_id=pg_temp.g('t2')::uuid where code=pg_temp.g('qr');
select pg_temp.ok(open_qr(pg_temp.g('qr'))->>'table'='2','same sticker, new table');
update dining_tables set archived=true where id=pg_temp.g('t2')::uuid;
select pg_temp.ok(open_qr(pg_temp.g('qr'))->>'state'='unassigned','archived table frees sticker');
update qr_codes set active=false where code=pg_temp.g('qr');
select pg_temp.ok(open_qr(pg_temp.g('qr'))->>'state'='paused','paused');

select pg_temp.ok((select (b->>'closed_by')='staff@test.in' and (b#>>'{bill,total}')::int=46100 and b->>'payer'='Asha' from jsonb_array_elements(staff_bills(pg_temp.g('rid')::uuid,now()-interval '1 day',now()+interval '1 day')) b),'closed bill keeps details');
set local request.uid = '00000000-0000-0000-0000-000000000002'; select pg_temp.fails(format('select staff_bills(%L,now(),now())',pg_temp.g('rid')),'access'); set local request.uid = '00000000-0000-0000-0000-000000000001';
-- platform settings
select pg_temp.ok((app_config()->>'is_super')='false','owner is not super');
select pg_temp.fails('select platform_overview()','platform owner');
select pg_temp.fails($q$select set_site_url('https://evil.in')$q$,'platform owner');
select pg_temp.fails('insert into super_admins values (auth.uid())','permission denied');
reset role; insert into super_admins values ('00000000-0000-0000-0000-000000000001'); set local role authenticated;
select set_site_url(' https://Chatpat.in/ ');
select pg_temp.ok(app_config()->>'site_url'='https://chatpat.in','site url is tidied');
select pg_temp.fails($q$select set_site_url('javascript:alert(1)')$q$,'check');
select pg_temp.ok(jsonb_array_length(platform_overview()->'restaurants')=1,'overview lists restaurants');
set local role anon; select pg_temp.fails('select app_config()','permission denied');
rollback;
\echo ALL PASSED
