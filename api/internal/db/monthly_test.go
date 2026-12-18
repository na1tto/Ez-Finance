package db

import (
	"context"
	"database/sql/driver"
	"errors"
	"strings"
	"testing"

	"ez-finance/api/internal/finance"
)

func TestGetMonthSumsReturnedRows(t *testing.T) {
	var gotArgs []driver.NamedValue
	backend := &fakeBackend{respond: func(query string, args []driver.NamedValue) fakeResponse {
		if !strings.Contains(query, "interval '1 month'") {
			return fakeResponse{err: errors.New("unexpected query")}
		}
		gotArgs = args
		return transactionRows(
			transactionRow("33333333-3333-4333-8333-333333333333", "income", 5000),
			transactionRow("44444444-4444-4444-8444-444444444444", "expense", 1200),
		)
	}}
	got, err := newFakeStore(t, backend).GetMonth(context.Background(), fixtureSubject, finance.MonthFilter{Month: "2026-12", CategoryID: "food"})
	if err != nil {
		t.Fatal(err)
	}
	if len(gotArgs) != 2 || gotArgs[0].Value != "2026-12-01" || gotArgs[1].Value != "food" {
		t.Fatalf("query args = %+v", gotArgs)
	}
	want := finance.MonthTotals{IncomeCents: 5000, ExpenseCents: 1200, BalanceCents: 3800}
	if got.Month != "2026-12" || len(got.Items) != 2 || got.Totals != want {
		t.Fatalf("GetMonth() = %+v", got)
	}
	if backend.ran("current_user = 'authenticated'") {
		t.Fatal("monthly reads must not run the runtime role verification")
	}
}

func TestGetMonthEmptyReturnsNonNilItems(t *testing.T) {
	backend := &fakeBackend{respond: func(string, []driver.NamedValue) fakeResponse { return transactionRows() }}
	got, err := newFakeStore(t, backend).GetMonth(context.Background(), fixtureSubject, finance.MonthFilter{Month: "2026-12"})
	if err != nil {
		t.Fatal(err)
	}
	if got.Items == nil || len(got.Items) != 0 {
		t.Fatalf("Items = %#v, want an empty non-nil slice", got.Items)
	}
}

func TestGetMonthFailures(t *testing.T) {
	queryFailure := errors.New("query failure")
	iterFailure := errors.New("iteration failure")
	huge := int64(1) << 62
	for _, tc := range []struct {
		name     string
		response fakeResponse
		want     error
		wantText string
	}{
		{name: "query fails", response: fakeResponse{err: queryFailure}, want: queryFailure},
		{name: "scan fails", response: transactionRows([]driver.Value{fixtureID, "expense", "Fixture", "not-a-number", "2026-12-01", "food"}), wantText: "scanning monthly transaction"},
		{name: "iteration fails", response: fakeResponse{columns: transactionColumnNames, iterErr: iterFailure}, want: iterFailure},
		{name: "totals overflow", response: transactionRows(
			transactionRow("33333333-3333-4333-8333-333333333333", "income", huge),
			transactionRow("44444444-4444-4444-8444-444444444444", "income", huge),
		), wantText: "monthly totals exceed contract range"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			backend := &fakeBackend{respond: func(string, []driver.NamedValue) fakeResponse { return tc.response }}
			got, err := newFakeStore(t, backend).GetMonth(context.Background(), fixtureSubject, finance.MonthFilter{Month: "2026-12"})
			if err == nil || (tc.want != nil && !errors.Is(err, tc.want)) || !strings.Contains(err.Error(), tc.wantText) {
				t.Fatalf("GetMonth() error = %v, want %v %q", err, tc.want, tc.wantText)
			}
			if got.Month != "" || got.Items != nil {
				t.Fatalf("GetMonth() returned a partial month on error: %+v", got)
			}
			if commits, rollbacks := backend.counts(); commits != 0 || rollbacks != 1 {
				t.Fatalf("commits=%d rollbacks=%d, want 0 and 1", commits, rollbacks)
			}
		})
	}
}
