package db

import (
	"context"
	"database/sql/driver"
	"errors"
	"slices"
	"strings"
	"testing"

	"ez-finance/api/internal/finance"
)

func budgetRows(items ...[]driver.Value) fakeResponse {
	return fakeResponse{columns: []string{"category_id", "amount_cents"}, rows: items}
}

func argValues(args []driver.NamedValue) []driver.Value {
	values := make([]driver.Value, len(args))
	for i, arg := range args {
		values[i] = arg.Value
	}
	return values
}

func TestGetBudgetReadsLimitsInForce(t *testing.T) {
	var gotArgs []driver.Value
	backend := &fakeBackend{safe: true, respond: func(query string, args []driver.NamedValue) fakeResponse {
		for _, fragment := range []string{
			"DISTINCT ON (category_id)", "user_id = auth.uid()", "effective_month <= $1::date",
			"ORDER BY category_id, effective_month DESC", "amount_cents IS NOT NULL ORDER BY category_id",
		} {
			if !strings.Contains(query, fragment) {
				return fakeResponse{err: errors.New("query lacks " + fragment)}
			}
		}
		gotArgs = argValues(args)
		return budgetRows([]driver.Value{"expense-food", int64(80000)}, []driver.Value{"expense-health", int64(1)})
	}}
	got, err := newFakeStore(t, backend).GetBudget(context.Background(), fixtureSubject, "2026-12")
	if err != nil {
		t.Fatal(err)
	}
	want := []finance.BudgetLimit{{CategoryID: "expense-food", LimitCents: 80000}, {CategoryID: "expense-health", LimitCents: 1}}
	if got.Month != "2026-12" || !slices.Equal(got.Limits, want) || !slices.Equal(gotArgs, []driver.Value{"2026-12-01"}) {
		t.Fatalf("GetBudget() = %+v with args %v", got, gotArgs)
	}
	if !backend.ran("current_user = 'authenticated'") {
		t.Fatal("budget read skipped the runtime role verification")
	}
}

func TestGetBudgetEmptyAndFailures(t *testing.T) {
	empty := &fakeBackend{safe: true, respond: func(string, []driver.NamedValue) fakeResponse { return budgetRows() }}
	got, err := newFakeStore(t, empty).GetBudget(context.Background(), fixtureSubject, "2026-12")
	if err != nil || got.Limits == nil || len(got.Limits) != 0 {
		t.Fatalf("GetBudget() = %#v, %v; want an empty non-nil list", got.Limits, err)
	}
	failure := errors.New("query failure")
	for name, response := range map[string]fakeResponse{
		"query":     {err: failure},
		"iteration": {columns: []string{"category_id", "amount_cents"}, iterErr: failure},
	} {
		backend := &fakeBackend{safe: true, respond: func(string, []driver.NamedValue) fakeResponse { return response }}
		if _, err := newFakeStore(t, backend).GetBudget(context.Background(), fixtureSubject, "2026-12"); !errors.Is(err, failure) {
			t.Errorf("%s: error = %v", name, err)
		}
	}
	bad := &fakeBackend{safe: true, respond: func(string, []driver.NamedValue) fakeResponse {
		return budgetRows([]driver.Value{"expense-food", "not a number"})
	}}
	if _, err := newFakeStore(t, bad).GetBudget(context.Background(), fixtureSubject, "2026-12"); err == nil {
		t.Error("an unreadable row was accepted")
	}
}

func TestSetBudgetLimitUpsertsTheMonth(t *testing.T) {
	cents := int64(80000)
	for name, tc := range map[string]struct {
		limit *int64
		want  driver.Value
	}{"set": {&cents, int64(80000)}, "remove": {nil, nil}} {
		var gotArgs []driver.Value
		backend := &fakeBackend{safe: true, respond: func(query string, args []driver.NamedValue) fakeResponse {
			for _, fragment := range []string{
				"INSERT INTO public.budget_limits (user_id, category_id, effective_month, amount_cents)",
				"VALUES (auth.uid(), $1, $2::date, $3)",
				"ON CONFLICT (user_id, category_id, effective_month) DO UPDATE SET amount_cents = excluded.amount_cents",
			} {
				if !strings.Contains(query, fragment) {
					return fakeResponse{err: errors.New("query lacks " + fragment)}
				}
			}
			gotArgs = argValues(args)
			return fakeResponse{}
		}}
		change := finance.BudgetChange{Month: "2026-12", CategoryID: "expense-food", LimitCents: tc.limit}
		if err := newFakeStore(t, backend).SetBudgetLimit(context.Background(), fixtureSubject, change); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if want := []driver.Value{"expense-food", "2026-12-01", tc.want}; !slices.Equal(gotArgs, want) {
			t.Errorf("%s: args = %v, want %v", name, gotArgs, want)
		}
		if commits, _ := backend.counts(); commits != 1 {
			t.Errorf("%s: commits = %d", name, commits)
		}
	}
}

func TestBudgetOperationsStopBeforeWork(t *testing.T) {
	change := finance.BudgetChange{Month: "2026-12", CategoryID: "expense-food"}
	backend := &fakeBackend{respond: func(string, []driver.NamedValue) fakeResponse {
		t.Error("a budget statement ran before the role check")
		return fakeResponse{}
	}}
	store := newFakeStore(t, backend)
	if _, err := store.GetBudget(context.Background(), fixtureSubject, "2026-12"); !errors.Is(err, errUnsafeTransactionRole) {
		t.Errorf("GetBudget() error = %v, want unsafe role", err)
	}
	if err := store.SetBudgetLimit(context.Background(), fixtureSubject, change); !errors.Is(err, errUnsafeTransactionRole) {
		t.Errorf("SetBudgetLimit() error = %v, want unsafe role", err)
	}
	failure := errors.New("write failure")
	failing := &fakeBackend{safe: true, respond: func(string, []driver.NamedValue) fakeResponse { return fakeResponse{err: failure} }}
	if err := newFakeStore(t, failing).SetBudgetLimit(context.Background(), fixtureSubject, change); !errors.Is(err, failure) {
		t.Errorf("SetBudgetLimit() error = %v, want the write failure", err)
	}
	if commits, _ := failing.counts(); commits != 0 {
		t.Errorf("a failed write committed %d times", commits)
	}
}

// The role check must cover every table the API writes, or readiness would miss an open grant.
func TestRuntimeRoleCoversBudgetLimits(t *testing.T) {
	backend := &fakeBackend{safe: true}
	if err := newFakeStore(t, backend).CheckReadiness(context.Background()); err != nil {
		t.Fatal(err)
	}
	if !backend.ran("count(*) = 3 AND bool_and(row_security_active(oid)") ||
		!backend.ran("'public.transactions'::regclass, 'public.categories'::regclass, 'public.budget_limits'::regclass") {
		t.Fatal("runtime role check does not cover public.budget_limits")
	}
}
