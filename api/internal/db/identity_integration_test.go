//go:build integration

package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/lib/pq"

	"ez-finance/api/internal/env"
)

//nolint:gocyclo,funlen // The proof checks changes and rollbacks in order using one restricted connection pool.
func TestIdentityIsolation(t *testing.T) {
	const login = "ez_rls_probe"
	const a = "94151700-0000-4000-8000-000000000001"
	const b = "94151700-0000-4000-8000-000000000002"
	password := os.Getenv("EZ_RLS_PASSWORD")
	if password == "" {
		t.Fatal("prepare local fixtures with scripts/integration/run.ps1")
	}
	dsn := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword(login, password),
		Host:     env.GetString("EZ_TEST_DB_HOST", "127.0.0.1:55322"),
		Path:     "/postgres",
		RawQuery: "sslmode=disable&connect_timeout=3",
	}
	pool, err := OpenPool(dsn.String(), 1, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := pool.Close(); err != nil {
			t.Error("could not close fixture database pool")
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	var pid int
	var safe bool
	err = pool.QueryRowContext(ctx, `select pg_backend_pid(), session_user = $1 and current_user = session_user
 and (select count(*)=2 and bool_and(not (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)) from pg_roles where rolname in (session_user,'authenticated'))
 and (select not rolinherit from pg_roles where rolname=session_user)
 and (select count(*)=1 and bool_and(roleid='authenticated'::regrole and not admin_option) from pg_auth_members where member=session_user::regrole)
 and (select bool_and(relrowsecurity and relowner not in (session_user::regrole,'authenticated'::regrole)) from pg_class where oid in ('public.transactions'::regclass,'public.categories'::regclass))
 and not has_table_privilege(session_user,'public.transactions','SELECT')
 and not has_any_column_privilege(session_user,'public.transactions','INSERT,UPDATE')`, login).Scan(&pid, &safe)
	if err != nil || !safe {
		t.Fatalf("unsafe login/effective role or missing RLS: safe=%t err=%v", safe, err)
	}
	t.Logf("pid=%d login=%s NOINHERIT; only membership=authenticated; neither role privileged or financial table owner; RLS enabled", pid, login)
	clean := func(stage string) {
		t.Helper()
		var ok bool
		err := pool.QueryRowContext(ctx, `select pg_backend_pid()=$1 and current_user=session_user and current_user=$2
   and nullif(current_setting('request.jwt.claims',true),'') is null and nullif(current_setting('request.jwt.claim.sub',true),'') is null`, pid, login).Scan(&ok)
		if err != nil || !ok {
			t.Fatalf("%s: dirty or replaced backend: %v", stage, err)
		}
		t.Logf("%s: pid=%d role=%s claims empty", stage, pid, login)
	}
	clean("baseline")
	run := func(who string, work func(*sql.Tx) error) error {
		t.Helper()
		return WithIdentity(ctx, pool, who, func(tx *sql.Tx) error {
			var ok bool
			if err := tx.QueryRowContext(ctx, `select pg_backend_pid()=$1 and current_user='authenticated' and session_user=$2 and auth.uid()=$3::uuid`, pid, login, who).Scan(&ok); err != nil {
				return err
			}
			if !ok {
				return errors.New("wrong backend, role or identity")
			}
			return work(tx)
		})
	}
	const fields = `'expense','ez-finance-rls-probe',1,'expense-other',date '2000-01-01'`
	ids := map[string]string{}
	for _, who := range []string{a, b} {
		var id, owner string
		err := run(who, func(tx *sql.Tx) error {
			return tx.QueryRowContext(ctx, `insert into public.transactions(kind,description,amount_cents,category_id,occurred_on) values (`+fields+`) returning id,user_id`).Scan(&id, &owner)
		})
		if err != nil || owner != who {
			t.Fatalf("own insert %s: owner=%s err=%v", who, owner, err)
		}
		ids[who] = id
		clean("commit " + who)
	}
	for _, pair := range [][2]string{{a, b}, {b, a}} {
		who, other := pair[0], pair[1]
		var denied *pq.Error
		err := run(who, func(tx *sql.Tx) error {
			var own, foreign int
			if err := tx.QueryRowContext(ctx, `select count(*) filter(where id=$1),count(*) filter(where id=$2) from public.transactions where id in ($1,$2)`, ids[who], ids[other]).Scan(&own, &foreign); err != nil {
				return err
			}
			if own != 1 || foreign != 0 {
				return fmt.Errorf("visibility own=%d foreign=%d", own, foreign)
			}
			res, err := tx.ExecContext(ctx, `update public.transactions set amount_cents=2 where id=$1`, ids[other])
			if err != nil {
				return err
			}
			n, err := res.RowsAffected()
			if err != nil {
				return err
			}
			if n != 0 {
				return fmt.Errorf("foreign update affected %d", n)
			}
			_, err = tx.ExecContext(ctx, `insert into public.transactions(user_id,kind,description,amount_cents,category_id,occurred_on) values ($1,`+fields+`)`, other)
			if !errors.As(err, &denied) || denied.Code != "42501" || denied.Routine != "ExecWithCheckOptions" {
				return fmt.Errorf("expected RLS WITH CHECK rejection, got %w", err)
			}
			return denied
		})
		if denied == nil || !errors.Is(err, denied) {
			t.Fatalf("%s: %v", who, err)
		}
		t.Logf("%s: own read=1 foreign read/update=0 foreign insert rejected by RLS (%s)", who, denied.Code)
		clean("rollback " + who)
	}
}
