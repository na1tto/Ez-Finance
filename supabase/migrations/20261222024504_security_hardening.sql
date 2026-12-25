-- Security hardening: description limit, Data API lockout and closed default privileges.
-- Compatible with the API version already running; no row is read, rewritten or validated.
-- To undo, in a new migration:
--   alter table public.transactions drop constraint transactions_description_max_length;
--   drop policy transactions_block_data_api on public.transactions;
--   drop policy categories_block_data_api on public.categories;
--   alter default privileges for role postgres grant execute on functions to public;
--   alter default privileges for role postgres in schema public grant all on tables to anon, authenticated;
--   (repeat the last line for sequences and functions)

-- The locks below last milliseconds, but waiting for them would queue every request behind us.
-- Fail the deploy instead; nothing is applied and it can be retried.
set local lock_timeout = '5s';

-- Counts characters, not bytes, after the BEFORE trigger has trimmed the text.
-- NOT VALID: checks new writes only. An older, longer row can still be read and deleted,
-- but any update to it must also shorten the description.
alter table public.transactions add constraint transactions_description_max_length
check (char_length(description) <= 500) not valid;

-- Only the Go API may reach financial data. PostgREST (REST, RPC and GraphQL) shares the
-- authenticated role with it, but sets request.method on every request; the Go API never does.
-- Empty counts as absent: a pooled session keeps '' after a transaction-local setting ends.
-- RESTRICTIVE is ANDed with the owner policies, so it can only remove access.
create policy transactions_block_data_api on public.transactions as restrictive for all to authenticated
using ((select coalesce(current_setting('request.method', true), '')) = '')
with check ((select coalesce(current_setting('request.method', true), '')) = '');
create policy categories_block_data_api on public.categories as restrictive for all to authenticated
using ((select coalesce(current_setting('request.method', true), '')) = '')
with check ((select coalesce(current_setting('request.method', true), '')) = '');

-- Future objects created by postgres in public start closed; each migration grants what it needs.
-- Existing objects and service_role grants do not change.
alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated;
-- PUBLIC gets EXECUTE from the built-in global default, which a per-schema revoke cannot remove.
-- So this one covers every schema, but only functions that postgres itself creates from now on.
alter default privileges for role postgres revoke execute on functions from public;
