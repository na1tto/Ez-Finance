-- Monthly spending limit per expense category.
-- A row applies from effective_month on, until a later row of the same category replaces it.
-- A null amount_cents is that later row for "removed": deleting instead would bring the
-- previous limit back and would change what earlier months showed.
-- Additive: the API version already running does not use this table.
-- To undo, first roll the API back to a version that does not list this table: verifyRuntimeRole
-- casts it to regclass before every financial operation and in /v1/ready, so dropping it earlier
-- breaks them all. Only then, in a new migration (the limits are lost):
--   drop table public.budget_limits;

-- The foreign keys lock auth.users and categories briefly. Fail the deploy instead of queueing.
set local lock_timeout = '5s';

create table public.budget_limits (
  -- A setting with no value of its own: it goes away with the account.
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id text not null,
  kind text not null default 'expense' check (kind = 'expense'),
  effective_month date not null check (
    extract(day from effective_month) = 1
    and effective_month between date '0001-01-01' and date '9999-12-01'
  ),
  amount_cents integer check (amount_cents between 1 and 99999999),
  created_at timestamptz not null default statement_timestamp(),
  primary key (user_id, category_id, effective_month),
  foreign key (category_id, kind) references public.categories(id, kind)
);

alter table public.budget_limits enable row level security;
revoke all on public.budget_limits from public, anon, authenticated;
grant select on public.budget_limits to authenticated;
grant insert (user_id, category_id, effective_month, amount_cents) on public.budget_limits to authenticated;
grant update (amount_cents) on public.budget_limits to authenticated;

-- Writes are limited to the current month in Sao Paulo, so past months never change.
create policy budget_limits_owner_read on public.budget_limits for select to authenticated
using ((select auth.uid()) = user_id);
create policy budget_limits_owner_insert on public.budget_limits for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and effective_month = date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date
);
create policy budget_limits_owner_update on public.budget_limits for update to authenticated
using (
  (select auth.uid()) = user_id
  and effective_month = date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date
)
with check (
  (select auth.uid()) = user_id
  and effective_month = date_trunc('month', statement_timestamp() at time zone 'America/Sao_Paulo')::date
);
-- Same lockout as transactions: only the Go API, which never sets request.method, gets through.
create policy budget_limits_block_data_api on public.budget_limits as restrictive for all to authenticated
using ((select coalesce(current_setting('request.method', true), '')) = '')
with check ((select coalesce(current_setting('request.method', true), '')) = '');
