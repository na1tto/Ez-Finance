//go:build integration

package db

import (
	"context"
	"net/url"
	"os"
	"slices"
	"testing"
	"time"

	"ez-finance/api/internal/env"
	"ez-finance/api/internal/finance"
)

// TestBudgetInPostgres relies on the fixture seeded by scripts/integration/run.ps1,
// which also removes the limits of both users: user A has expense-food at 50000 from
// 2000-01 and at 60000 from 2000-03.
func TestBudgetInPostgres(t *testing.T) {
	const a = "94151700-0000-4000-8000-000000000001"
	const b = "94151700-0000-4000-8000-000000000002"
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
	pool, err := OpenPool(dsn.String(), 1, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pool.Close() })
	ctx, cancel := context.WithTimeout(t.Context(), 30*time.Second)
	defer cancel()
	store := NewStore(pool)

	current, err := finance.CurrentMonth(time.Now())
	if err != nil {
		t.Fatal(err)
	}
	start, err := time.Parse("2006-01", current)
	if err != nil {
		t.Fatal(err)
	}
	next := start.AddDate(0, 1, 0).Format("2006-01")

	food := func(cents int64) []finance.BudgetLimit {
		return []finance.BudgetLimit{{CategoryID: "expense-food", LimitCents: cents}}
	}
	expect := func(who, month string, want []finance.BudgetLimit) {
		t.Helper()
		got, err := store.GetBudget(ctx, who, month)
		if err != nil || !slices.Equal(got.Limits, want) {
			t.Fatalf("GetBudget(%s, %s) = %+v, %v; want %+v", who, month, got.Limits, err, want)
		}
	}
	set := func(who, month string, limit *int64) error {
		return store.SetBudgetLimit(ctx, who, finance.BudgetChange{Month: month, CategoryID: "expense-food", LimitCents: limit})
	}
	write := func(who string, limit *int64) {
		t.Helper()
		if err := set(who, current, limit); err != nil {
			t.Fatalf("SetBudgetLimit(%s): %v", who, err)
		}
	}
	cents := func(value int64) *int64 { return &value }
	none := []finance.BudgetLimit{}

	expect(a, "1999-12", none)
	expect(a, "2000-02", food(50000))
	expect(a, "2000-04", food(60000))
	expect(b, "2000-04", none)
	expect(b, current, none)

	write(a, cents(70000))
	expect(a, current, food(70000))
	expect(a, next, food(70000))
	write(a, cents(80000))
	write(a, cents(80000))
	expect(a, current, food(80000))
	expect(a, next, food(80000))
	expect(a, "2000-04", food(60000))
	expect(b, current, none)

	// B's own limit does not touch A's row for the same category and month.
	write(b, cents(1234))
	expect(b, current, food(1234))
	expect(a, current, food(80000))

	// The removal hides the older limit from this month on, and only from then.
	write(a, nil)
	write(a, nil)
	expect(a, current, none)
	expect(a, next, none)
	expect(a, "2000-04", food(60000))
	expect(b, current, food(1234))

	// The database itself refuses a write outside the current month.
	if err := set(a, "2000-04", cents(1)); err == nil {
		t.Fatal("a past month was written")
	}
	expect(a, "2000-04", food(60000))
}
