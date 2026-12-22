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
	backend := &fakeBackend{safe: true, respond: func(query string, args []driver.NamedValue) fakeResponse {
		if !strings.Contains(query, "interval '1 month'") || !strings.Contains(query, "user_id = auth.uid()") {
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
	if len(gotArgs) != 3 || gotArgs[0].Value != "2026-12-01" || gotArgs[1].Value != "food" || gotArgs[2].Value != int64(5001) {
		t.Fatalf("query args = %+v", gotArgs)
	}
	want := finance.MonthTotals{IncomeCents: 5000, ExpenseCents: 1200, BalanceCents: 3800}
	if got.Month != "2026-12" || len(got.Items) != 2 || got.Totals != want {
		t.Fatalf("GetMonth() = %+v", got)
	}
	if !backend.ran("current_user = 'authenticated'") {
		t.Fatal("monthly read skipped the runtime role verification")
	}
}

func TestGetMonthRejectsUnsafeRole(t *testing.T) {
	backend := &fakeBackend{respond: func(string, []driver.NamedValue) fakeResponse {
		t.Error("monthly query ran before the role check")
		return transactionRows()
	}}
	_, err := newFakeStore(t, backend).GetMonth(context.Background(), fixtureSubject, finance.MonthFilter{Month: "2026-12"})
	if !errors.Is(err, errUnsafeTransactionRole) {
		t.Fatalf("GetMonth() error = %v, want unsafe role", err)
	}
}

func TestGetMonthRowLimit(t *testing.T) {
	for _, tc := range []struct {
		rows  int
		valid bool
	}{{5000, true}, {5001, false}} {
		items := make([][]driver.Value, tc.rows)
		for i := range items {
			items[i] = transactionRow(fixtureID, "expense", 1)
		}
		backend := &fakeBackend{safe: true, respond: func(string, []driver.NamedValue) fakeResponse { return transactionRows(items...) }}
		got, err := newFakeStore(t, backend).GetMonth(context.Background(), fixtureSubject, finance.MonthFilter{Month: "2026-12"})
		if tc.valid && (err != nil || len(got.Items) != tc.rows) {
			t.Errorf("%d rows: got %d items, %v", tc.rows, len(got.Items), err)
		}
		if !tc.valid && (err == nil || got.Items != nil) {
			t.Errorf("%d rows: got %d items, %v; want an error without a partial month", tc.rows, len(got.Items), err)
		}
	}
}

func TestGetMonthEmptyReturnsNonNilItems(t *testing.T) {
	backend := &fakeBackend{safe: true, respond: func(string, []driver.NamedValue) fakeResponse { return transactionRows() }}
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
			backend := &fakeBackend{safe: true, respond: func(string, []driver.NamedValue) fakeResponse { return tc.response }}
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
