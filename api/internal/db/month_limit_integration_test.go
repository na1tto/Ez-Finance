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
	"ez-finance/api/internal/finance"
)

// TestMonthLimitInPostgres never commits, so it leaves nothing for the runner to clean up.
func TestMonthLimitInPostgres(t *testing.T) {
	const subject = "94151700-0000-4000-8000-000000000001"
	const month = "1997-03"
	password := os.Getenv("EZ_RLS_PASSWORD")
	if password == "" {
		t.Fatal("prepare local fixtures with scripts/integration/run.ps1")
	}
	dsn := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword("ez_rls_probe", password),
		Host:     env.GetString("EZ_TEST_DB_HOST", "127.0.0.1:55322"),
		Path:     "/postgres",
		RawQuery: "sslmode=disable&connect_timeout=3",
	}
	pool, err := OpenPool(dsn.String(), 2, 2, 0)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pool.Close() })
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	store := NewStore(pool)
	rollback := errors.New("rollback fixtures")
	input := func(n int) finance.Transaction {
		return finance.Transaction{ID: fmt.Sprintf("94151700-0000-4000-9000-%012x", n), TransactionFields: finance.TransactionFields{
			Kind: "expense", Description: "month limit probe", AmountCents: 1, OccurredOn: month + "-31", CategoryID: "expense-other",
		}}
	}

	err = store.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `INSERT INTO public.transactions(kind, description, amount_cents, category_id, occurred_on)
		  SELECT 'expense', 'month limit probe', 1, 'expense-other', $1::date FROM generate_series(1, $2)`,
			month+"-01", finance.MaxMonthTransactions-1); err != nil {
			return err
		}
		if _, created, err := insertOrResumeTransaction(ctx, tx, input(1)); err != nil || !created {
			return fmt.Errorf("last free slot: created=%t: %w", created, err)
		}
		var full finance.Month
		if err := readMonth(ctx, tx, finance.MonthFilter{Month: month}, &full); err != nil || len(full.Items) != finance.MaxMonthTransactions {
			return fmt.Errorf("full month returned %d rows: %w", len(full.Items), err)
		}
		if _, _, err := insertOrResumeTransaction(ctx, tx, input(2)); !errors.Is(err, finance.ErrMonthFull) {
			return fmt.Errorf("above the limit: %w", err)
		}
		if _, created, err := insertOrResumeTransaction(ctx, tx, input(1)); err != nil || created {
			return fmt.Errorf("replay in a full month: created=%t: %w", created, err)
		}
		if previous, err := lockTransactionMonth(ctx, tx, input(1).ID); err != nil || previous != month {
			return fmt.Errorf("previous month %q: %w", previous, err)
		}
		// This transaction still holds the month: another writer waits up to lock_timeout.
		started := time.Now()
		blocked := store.withVerifiedIdentity(ctx, subject, func(other *sql.Tx) error {
			return enforceMonthLimit(ctx, other, month)
		})
		var denied *pq.Error
		if !errors.As(blocked, &denied) || denied.Code != "55P03" || time.Since(started) > 4*time.Second {
			return fmt.Errorf("second writer was not stopped by lock_timeout after %s: %w", time.Since(started), blocked)
		}
		if err := store.withVerifiedIdentity(ctx, subject, func(other *sql.Tx) error {
			return enforceMonthLimit(ctx, other, "1997-04")
		}); err != nil {
			return fmt.Errorf("another month was blocked: %w", err)
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal(err)
	}
}
