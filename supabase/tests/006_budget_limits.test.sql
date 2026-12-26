-- All fixtures, objects and the test extension are rolled back. Local disposable stack only.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- A ends in 61 and B in 62. Months are computed with the same clock rule as the policies.
-- The month is captured once: a run crossing midnight of its last day in Sao Paulo may fail.
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000061'),
  ('00000000-0000-4000-8000-000000000062');
select set_config('test.month', date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date::text, true);
select set_config('test.past', (current_setting('test.month')::date - interval '1 month')::date::text, true);
select set_config('test.future', (current_setting('test.month')::date + interval '1 month')::date::text, true);

-- History seeded as postgres: the API can only write the current month.
insert into public.budget_limits(user_id,category_id,effective_month,amount_cents) values
  ('00000000-0000-4000-8000-000000000061','expense-food','2000-01-01',50000),
  ('00000000-0000-4000-8000-000000000061','expense-food','2000-03-01',60000),
  ('00000000-0000-4000-8000-000000000061','expense-food','2000-05-01',null),
  ('00000000-0000-4000-8000-000000000062','expense-health','2000-01-01',70000),
  ('00000000-0000-4000-8000-000000000062','expense-food',current_setting('test.month')::date,80000);

-- S: structure and privileges.
select ok((select relrowsecurity from pg_class where oid='public.budget_limits'::regclass),'S01: RLS enabled');
select ok(not has_table_privilege('anon','public.budget_limits','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
  and not has_any_column_privilege('anon','public.budget_limits','SELECT,INSERT,UPDATE,REFERENCES'),'S02: anon has no privilege');
select ok(not has_table_privilege('authenticated','public.budget_limits','DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'),'S03: no DELETE or other table privilege');
select is((select string_agg(attname::text, ',' order by attnum) from pg_attribute where attrelid='public.budget_limits'::regclass and attnum>0 and not attisdropped
  and has_column_privilege('authenticated',attrelid,attnum,'INSERT')),'user_id,category_id,effective_month,amount_cents','S04: INSERT columns');
select is((select string_agg(attname::text, ',' order by attnum) from pg_attribute where attrelid='public.budget_limits'::regclass and attnum>0 and not attisdropped
  and has_column_privilege('authenticated',attrelid,attnum,'UPDATE')),'amount_cents','S05: only the amount can be updated');

-- C: constraints, checked as postgres so no policy answers first.
select throws_ok($$insert into public.budget_limits(user_id,category_id,effective_month,amount_cents) values ('00000000-0000-4000-8000-000000000061','expense-other','2000-01-02',1)$$,'23514',null,'C01: day other than 1 rejected');
select throws_ok($$insert into public.budget_limits(user_id,category_id,effective_month,amount_cents) values ('00000000-0000-4000-8000-000000000061','expense-other','10000-01-01',1)$$,'23514',null,'C02: month after 9999-12 rejected');
select throws_ok($$insert into public.budget_limits(user_id,category_id,effective_month,amount_cents) values ('00000000-0000-4000-8000-000000000061','expense-other','0001-01-01 BC',1)$$,'23514',null,'C02: month before year 1 rejected');
select throws_ok($$insert into public.budget_limits(user_id,category_id,kind,effective_month,amount_cents) values ('00000000-0000-4000-8000-000000000061','income-salary','income','2000-01-01',1)$$,'23514',null,'C03: income kind rejected');

set local role anon;
select throws_ok('select * from public.budget_limits','42501',null,'S06: anon cannot read');
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-food',current_setting('test.month')::date,1)$$,'42501',null,'S06: anon cannot insert');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000061","role":"authenticated"}',true);

-- V: a limit applies from its month on, until replaced or removed. Same query as the API.
prepare limits_at(date) as
SELECT category_id, amount_cents FROM (
  SELECT DISTINCT ON (category_id) category_id, amount_cents
  FROM public.budget_limits
  WHERE user_id = auth.uid() AND effective_month <= $1::date
  ORDER BY category_id, effective_month DESC) AS current_limits
WHERE amount_cents IS NOT NULL ORDER BY category_id;
select is_empty($$execute limits_at('1999-12-01')$$,'V01: nothing before the first month');
select results_eq($$execute limits_at('2000-01-01')$$,$$values ('expense-food'::text,50000)$$,'V02: applies in its month');
select results_eq($$execute limits_at('2000-02-01')$$,$$values ('expense-food'::text,50000)$$,'V03: carries to the next month');
select results_eq($$execute limits_at('2000-04-01')$$,$$values ('expense-food'::text,60000)$$,'V04: replaced from the new month on');
select is_empty($$execute limits_at('2000-06-01')$$,'V05: removed from the null month on');

-- W: only the current month is writable.
select lives_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-food',current_setting('test.month')::date,1)$$,'W01: owner writes the current month, minimum value');
select results_eq($$execute limits_at(current_setting('test.month')::date)$$,$$values ('expense-food'::text,1)$$,'W01: written limit is read');
select lives_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-food',current_setting('test.month')::date,99999999)
  on conflict (user_id,category_id,effective_month) do update set amount_cents=excluded.amount_cents$$,'W02: upsert replaces, maximum value');
select results_eq($$execute limits_at(current_setting('test.month')::date)$$,$$values ('expense-food'::text,99999999)$$,'W02: new value is read');
select lives_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-food',current_setting('test.month')::date,null)
  on conflict (user_id,category_id,effective_month) do update set amount_cents=excluded.amount_cents$$,'W03: null removes the limit');
select is_empty($$execute limits_at(current_setting('test.month')::date)$$,'W03: removed limit is not read');
select results_eq($$execute limits_at('2000-04-01')$$,$$values ('expense-food'::text,60000)$$,'W03: earlier months are unchanged');
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-other',current_setting('test.past')::date,1)$$,'42501',null,'W04: past month rejected');
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-other',current_setting('test.future')::date,1)$$,'42501',null,'W05: future month rejected');
with changed as (update public.budget_limits set amount_cents=1 where effective_month < current_setting('test.month')::date returning 1)
select is((select count(*)::integer from changed),0,'W06: update reaches no past row');
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-food','2000-01-01',1)
  on conflict (user_id,category_id,effective_month) do update set amount_cents=excluded.amount_cents$$,'42501',null,'W06: upsert cannot rewrite a past row');
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-other',current_setting('test.month')::date,0)$$,'23514',null,'W07: zero rejected');
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-other',current_setting('test.month')::date,100000000)$$,'23514',null,'W07: above maximum rejected');
select throws_ok($$update public.budget_limits set amount_cents=0 where effective_month=current_setting('test.month')::date$$,'23514',null,'W07: update to zero rejected');
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('income-salary',current_setting('test.month')::date,1)$$,'23503',null,'W08: income category rejected');
select throws_ok($$update public.budget_limits set effective_month=current_setting('test.past')::date$$,'42501',null,'W09: month cannot be updated');
select throws_ok('delete from public.budget_limits','42501',null,'W10: no delete');

-- I: isolation. B owns a row in the current month and one in the past.
select is((select count(*)::integer from public.budget_limits where user_id<>'00000000-0000-4000-8000-000000000061'),0,'I01: A reads no row of B');
select throws_ok($$insert into public.budget_limits(user_id,category_id,effective_month,amount_cents) values ('00000000-0000-4000-8000-000000000062','expense-other',current_setting('test.month')::date,1)$$,'42501',null,'I02: A cannot create a row for B');
select throws_ok($$insert into public.budget_limits(user_id,category_id,effective_month,amount_cents) values ('00000000-0000-4000-8000-000000000062','expense-food',current_setting('test.month')::date,1)
  on conflict (user_id,category_id,effective_month) do update set amount_cents=excluded.amount_cents$$,'42501',null,'I03: A cannot upsert over a row of B');
with changed as (update public.budget_limits set amount_cents=1 where user_id='00000000-0000-4000-8000-000000000062' returning 1)
select is((select count(*)::integer from changed),0,'I04: A cannot update a row of B');
-- No WHERE or RETURNING: the SELECT policy does not apply, so only the UPDATE policy protects B (see I06).
select lives_ok($$update public.budget_limits set amount_cents=2$$,'I04: unfiltered update runs');
select is((select amount_cents from public.budget_limits where effective_month=current_setting('test.month')::date),2,'I04: it changes the own current row');
select throws_ok($$delete from public.budget_limits where user_id='00000000-0000-4000-8000-000000000062'$$,'42501',null,'I05: A cannot delete a row of B');

-- D: Data API lockout. PostgREST always sets request.method.
select set_config('request.method','GET',true);
select is((select count(*)::integer from public.budget_limits),0,'D01: GET reads nothing');
select set_config('request.method','POST',true);
select throws_ok($$insert into public.budget_limits(category_id,effective_month,amount_cents) values ('expense-other',current_setting('test.month')::date,1)$$,'42501','new row violates row-level security policy "budget_limits_block_data_api" for table "budget_limits"','D02: insert rejected by the lockout policy');
select set_config('request.method','PATCH',true);
with changed as (update public.budget_limits set amount_cents=1 returning 1)
select is((select count(*)::integer from changed),0,'D03: update reaches no row');
select set_config('request.method','',true);
select is((select count(*)::integer from public.budget_limits),4,'D04: empty request.method reads own rows');
reset role;

select results_eq($$select amount_cents from public.budget_limits where user_id='00000000-0000-4000-8000-000000000062' order by effective_month$$,
  $$values (70000),(80000)$$,'I06: rows of B are untouched');

-- E: limits are settings; they go away with the account.
delete from auth.users where id='00000000-0000-4000-8000-000000000061';
select is((select count(*)::integer from public.budget_limits where user_id='00000000-0000-4000-8000-000000000061'),0,'E01: deleting the user deletes the limits');
select is((select count(*)::integer from public.budget_limits where user_id='00000000-0000-4000-8000-000000000062'),2,'E01: other limits stay');
select * from finish();
rollback;
