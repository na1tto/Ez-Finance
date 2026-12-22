-- All fixtures, objects and the test extension are rolled back. Local disposable stack only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users (id) values ('00000000-0000-4000-8000-000000000006');

-- L: description limit.
select is((select convalidated from pg_constraint where conrelid='public.transactions'::regclass and conname='transactions_description_max_length'),false,'L01: limit exists and was not validated');

-- Simulate a row written before the limit, then restore the very same constraint.
create temporary table saved_limit as select pg_get_constraintdef(oid) as definition from pg_constraint
where conrelid='public.transactions'::regclass and conname='transactions_description_max_length';
alter table public.transactions drop constraint transactions_description_max_length;
insert into public.transactions(id,user_id,kind,description,amount_cents,category_id,occurred_on) values
  ('60000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000006','expense',repeat('a',600),1,'expense-food','2024-02-29');
do $$ begin
  execute 'alter table public.transactions add constraint transactions_description_max_length ' || (select definition from saved_limit);
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000006","role":"authenticated"}',true);
select is((select char_length(description) from public.transactions where id='60000000-0000-4000-8000-000000000001'),600,'L02: older long row stays readable');
select throws_ok($$update public.transactions set amount_cents=2 where id='60000000-0000-4000-8000-000000000001'$$,'23514','new row for relation "transactions" violates check constraint "transactions_description_max_length"','L02: older long row cannot be updated without shortening it');
with changed as (delete from public.transactions where id='60000000-0000-4000-8000-000000000001' returning id)
select is((select count(*)::integer from changed),1,'L02: older long row can be deleted');

select lives_ok($$insert into public.transactions(id,kind,description,amount_cents,category_id,occurred_on) values ('60000000-0000-4000-8000-000000000002','expense',repeat('ç',499)||'💰',1,'expense-food','2024-02-29')$$,'L03: insert accepts 500 multibyte characters');
select ok((select char_length(description)=500 and octet_length(description)=1002 from public.transactions where id='60000000-0000-4000-8000-000000000002'),'L03: characters are counted, not bytes');
select throws_ok($$insert into public.transactions(kind,description,amount_cents,category_id,occurred_on) values ('expense',repeat('💰',501),1,'expense-food','2024-02-29')$$,'23514','new row for relation "transactions" violates check constraint "transactions_description_max_length"','L04: insert rejects 501 characters');
select lives_ok($$update public.transactions set description=repeat('💰',500) where id='60000000-0000-4000-8000-000000000002'$$,'L03: update accepts 500 multibyte characters');
select throws_ok($$update public.transactions set description=repeat('ç',501) where id='60000000-0000-4000-8000-000000000002'$$,'23514','new row for relation "transactions" violates check constraint "transactions_description_max_length"','L04: update rejects 501 characters');
select lives_ok($$insert into public.transactions(id,kind,description,amount_cents,category_id,occurred_on) values ('60000000-0000-4000-8000-000000000003','expense',E' \t'||repeat('ç',500)||U&'\00A0\FEFF ',1,'expense-food','2024-02-29')$$,'L05: insert is trimmed before the limit is checked');
select lives_ok($$update public.transactions set description='  '||repeat('é',500)||'  ' where id='60000000-0000-4000-8000-000000000003'$$,'L05: update is trimmed before the limit is checked');
select is((select description from public.transactions where id='60000000-0000-4000-8000-000000000003'),repeat('é',500),'L05: trimmed text is stored whole');

-- B: Data API lockout. Two rows exist and are visible to their owner at this point.
select is((select count(*)::integer from public.transactions),2,'B01: owner reads own rows without request.method');
select is((select count(*)::integer from public.categories),10,'B01: catalog readable without request.method');
select set_config('request.method','GET',true);
select is((select count(*)::integer from public.transactions),0,'B02: GET reads no transaction');
select is((select count(*)::integer from public.categories),0,'B02: GET reads no category');
select set_config('request.method','POST',true);
select is((select count(*)::integer from public.transactions),0,'B02: RPC and GraphQL (POST) read no transaction');
select throws_ok($$insert into public.transactions(kind,description,amount_cents,category_id,occurred_on) values ('expense','via data api',1,'expense-food','2024-02-29')$$,'42501','new row violates row-level security policy "transactions_block_data_api" for table "transactions"','B03: insert rejected by the lockout policy');
select set_config('request.method','PATCH',true);
with changed as (update public.transactions set amount_cents=99 returning id)
select is((select count(*)::integer from changed),0,'B04: update reaches no row');
select set_config('request.method','DELETE',true);
with changed as (delete from public.transactions returning id)
select is((select count(*)::integer from changed),0,'B05: delete reaches no row');

select set_config('request.method','',true);
select is((select count(*)::integer from public.transactions where amount_cents=1),2,'B06: empty request.method reads the untouched rows');
select is((select count(*)::integer from public.categories),10,'B06: empty request.method reads the catalog');
select lives_ok($$insert into public.transactions(id,kind,description,amount_cents,category_id,occurred_on) values ('60000000-0000-4000-8000-000000000004','expense','api',1,'expense-food','2024-02-29')$$,'B06: insert works');
with changed as (update public.transactions set amount_cents=2 where id='60000000-0000-4000-8000-000000000004' returning id)
select is((select count(*)::integer from changed),1,'B06: update works');
with changed as (delete from public.transactions where id='60000000-0000-4000-8000-000000000004' returning id)
select is((select count(*)::integer from changed),1,'B06: delete works');
reset role;

-- P: objects created by postgres start closed. A role check also covers grants to PUBLIC.
select is(current_user::text,'postgres','P01: default privileges are tested as postgres');
create table public.hardening_probe (id bigint generated always as identity, note text);
create sequence public.hardening_probe_seq;
create function public.hardening_probe_fn() returns integer language sql as 'select 1';
select ok(not has_table_privilege(who,'public.hardening_probe','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'),'P02: new table closed to '||who) from unnest(array['anon','authenticated']) who;
select ok(not has_any_column_privilege(who,'public.hardening_probe','SELECT,INSERT,UPDATE,REFERENCES'),'P02: new columns closed to '||who) from unnest(array['anon','authenticated']) who;
select ok(not has_sequence_privilege(who,'public.hardening_probe_seq','USAGE,SELECT,UPDATE'),'P03: new sequence closed to '||who) from unnest(array['anon','authenticated']) who;
select ok(not has_function_privilege(who,'public.hardening_probe_fn()','EXECUTE'),'P04: new function closed to '||who) from unnest(array['anon','authenticated']) who;
select ok(has_table_privilege('service_role','public.hardening_probe','SELECT') and has_sequence_privilege('service_role','public.hardening_probe_seq','USAGE') and has_function_privilege('service_role','public.hardening_probe_fn()','EXECUTE'),'P05: service_role defaults unchanged');
set local role authenticated;
select throws_ok('select * from public.hardening_probe','42501',null,'P02: authenticated cannot read the new table');
select throws_ok($$select nextval('public.hardening_probe_seq')$$,'42501',null,'P03: authenticated cannot use the new sequence');
select throws_ok('select public.hardening_probe_fn()','42501',null,'P04: authenticated cannot call the new function');
reset role;
select * from finish();
rollback;
