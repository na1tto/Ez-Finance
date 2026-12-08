//go:build integration

package main

import (
	"context"
	"database/sql"
	"os"
	"testing"
	"time"

	"ez-finance/api/internal/db"
)

type probeAccount struct{ id, token string }

// Keep the runner's legacy namespace for interrupted-run compatibility.
func probeAccountsFromEnvironment() [2]probeAccount {
	return [2]probeAccount{
		{id: os.Getenv("EZ_EXPENSE_USER_A"), token: os.Getenv("EZ_EXPENSE_TOKEN_A")},
		{id: os.Getenv("EZ_EXPENSE_USER_B"), token: os.Getenv("EZ_EXPENSE_TOKEN_B")},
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
			assertExpenseProbeRow(t, ctx, pool, who, expenseProbePayload{ID: id, OccurredOn: "2000-01-01"}, 0)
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
