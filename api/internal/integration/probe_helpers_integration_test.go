//go:build integration

package integration

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"os"
	"testing"
	"time"

	"ez-finance/api/internal/db"
)

// Keep the legacy role so the runner can clean up interrupted runs.
const probeLogin = "ez_expenses_probe"

type probePayload struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	AmountCents int    `json:"amountCents"`
	OccurredOn  string `json:"occurredOn"`
	CategoryID  string `json:"categoryId"`
	Kind        string `json:"kind,omitempty"`
}

type probeResponse struct {
	status int
	body   []byte
	err    error
}

type probeAccount struct{ id, token string }

// Keep the runner's legacy namespace for interrupted-run compatibility.
func probeAccountsFromEnvironment() [2]probeAccount {
	return [2]probeAccount{
		{id: os.Getenv("EZ_EXPENSE_USER_A"), token: os.Getenv("EZ_EXPENSE_TOKEN_A")},
		{id: os.Getenv("EZ_EXPENSE_USER_B"), token: os.Getenv("EZ_EXPENSE_TOKEN_B")},
	}
}

func assertProbeError(t *testing.T, res probeResponse, wantStatus int, code string) {
	t.Helper()
	if res.err != nil || res.status != wantStatus {
		t.Fatalf("expense error: got HTTP %d (transport/body error=%t), want %d",
			res.status, res.err != nil, wantStatus)
	}
	var body map[string]json.RawMessage
	want, _ := json.Marshal(code)
	if json.Unmarshal(res.body, &body) != nil || len(body) != 1 || !bytes.Equal(body["code"], want) {
		t.Fatal("expected only the public error code; response body withheld")
	}
}

func assertProbeRole(t *testing.T, ctx context.Context, pool *sql.DB) {
	t.Helper()
	var safe bool
	err := pool.QueryRowContext(ctx, `
		SELECT session_user = $1 AND current_user = session_user
		  AND (SELECT count(*) = 2 AND bool_and(NOT (rolsuper OR rolbypassrls OR rolcreaterole
		    OR rolcreatedb OR rolreplication)) FROM pg_roles WHERE rolname IN (session_user, 'authenticated'))
		  AND (SELECT NOT rolinherit FROM pg_roles WHERE rolname = session_user)
		  AND (SELECT count(*) = 1 AND bool_and(roleid = 'authenticated'::regrole AND NOT admin_option)
		    FROM pg_auth_members WHERE member = session_user::regrole)
		  AND (SELECT count(*) = 2 AND bool_and(relrowsecurity
		    AND relowner NOT IN (session_user::regrole, 'authenticated'::regrole))
		    FROM pg_class WHERE oid IN ('public.transactions'::regclass, 'public.categories'::regclass))
		  AND NOT has_table_privilege(session_user, 'public.transactions', 'DELETE,TRUNCATE,TRIGGER,REFERENCES')
		  AND NOT has_any_column_privilege(session_user, 'public.transactions', 'SELECT,INSERT,UPDATE,REFERENCES')
		  AND NOT has_any_column_privilege(session_user, 'public.categories', 'SELECT,INSERT,UPDATE,REFERENCES')
		  AND NOT has_table_privilege(session_user, 'public.categories', 'DELETE,TRUNCATE,TRIGGER,REFERENCES')`,
		probeLogin,
	).Scan(&safe)
	if err != nil || !safe {
		t.Fatalf("unsafe probe login or missing RLS: verified=%t, query failed=%t", safe, err != nil)
	}
}

func removeProbeRows(t *testing.T, pool *sql.DB, accounts [2]probeAccount, ids []string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for _, who := range accounts {
		err := db.WithIdentity(ctx, pool, who.id, func(tx *sql.Tx) error {
			for _, id := range ids {
				_, err := tx.ExecContext(ctx,
					`DELETE FROM public.transactions WHERE id = $1::uuid AND user_id = $2::uuid`, id, who.id)
				if err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Error("could not remove the fixture account's transaction rows")
			continue
		}
		for _, id := range ids {
			assertExpenseProbeRow(t, ctx, pool, who, probePayload{ID: id, OccurredOn: "2000-01-01"}, 0)
		}
	}
	t.Logf("checked fixture row cleanup under both owners for %d UUIDs", len(ids))
}

func TestProbeAccountsFromEnvironment(t *testing.T) {
	t.Setenv("EZ_EXPENSE_USER_A", "owner-a")
	t.Setenv("EZ_EXPENSE_TOKEN_A", "token-a")
	t.Setenv("EZ_EXPENSE_USER_B", "owner-b")
	t.Setenv("EZ_EXPENSE_TOKEN_B", "token-b")
	want := [2]probeAccount{{"owner-a", "token-a"}, {"owner-b", "token-b"}}
	if got := probeAccountsFromEnvironment(); got != want {
		t.Fatal("fixture account/token pairs differ")
	}
}
