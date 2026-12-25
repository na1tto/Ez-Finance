package db

import (
	"context"
	"database/sql/driver"
	"errors"
	"strings"
	"testing"

	"ez-finance/api/internal/finance"
)

func monthRow(month string) fakeResponse {
	return fakeResponse{columns: []string{"month"}, rows: [][]driver.Value{{month}}}
}

// assertLimitOrder proves the count sees every earlier writer: it must be a new
// statement, after both the row change and the lock held until the commit.
func assertLimitOrder(t *testing.T, backend *fakeBackend, change string) {
	t.Helper()
	changed, locked, counted := backend.position(change), backend.position("pg_advisory_xact_lock"), backend.position("SELECT count(*) FROM (")
	if changed < 0 || locked < changed || counted < locked {
		t.Fatalf("change=%d lock=%d count=%d, want that order", changed, locked, counted)
	}
}

func TestCreateRespectsMonthLimit(t *testing.T) {
	stored := transactionRows(transactionRow(fixtureID, "expense", 1250))
	lockFailure := errors.New("lock timeout")
	for _, tc := range []struct {
		name        string
		insert      fakeResponse
		monthRows   int64
		lockErr     error
		want        error
		wantCreated bool
		wantCommits int
	}{
		{name: "last free slot", insert: stored, monthRows: 5000, wantCreated: true, wantCommits: 1},
		{name: "above the limit", insert: stored, monthRows: 5001, want: finance.ErrMonthFull},
		{name: "replay in a full month", insert: transactionRows(), monthRows: 5001, wantCommits: 1},
		{name: "lock fails", insert: stored, lockErr: lockFailure, want: lockFailure},
	} {
		t.Run(tc.name, func(t *testing.T) {
			backend := createBackend(tc.insert, stored)
			backend.monthRows, backend.lockErr = tc.monthRows, tc.lockErr
			_, created, err := newFakeStore(t, backend).CreateExpense(context.Background(), fixtureSubject, fixtureTransaction("expense"))
			if !errors.Is(err, tc.want) || (tc.want == nil && err != nil) || created != tc.wantCreated {
				t.Fatalf("created=%t err=%v, want %t and %v", created, err, tc.wantCreated, tc.want)
			}
			if commits, _ := backend.counts(); commits != tc.wantCommits {
				t.Fatalf("commits = %d, want %d", commits, tc.wantCommits)
			}
			if tc.wantCreated {
				assertLimitOrder(t, backend, "INSERT INTO")
			}
		})
	}
}

func TestReplaceRespectsMonthLimit(t *testing.T) {
	for _, tc := range []struct {
		name, from string
		monthRows  int64
		want       error
		wantLock   bool
	}{
		{name: "moves into the last free slot", from: "2026-11", monthRows: 5000, wantLock: true},
		{name: "moves above the limit", from: "2026-11", monthRows: 5001, want: finance.ErrMonthFull, wantLock: true},
		// Editing never removes access that already exists, even in an oversized month.
		{name: "stays in a full month", from: "2026-12", monthRows: 6000},
	} {
		t.Run(tc.name, func(t *testing.T) {
			backend := &fakeBackend{safe: true, monthRows: tc.monthRows, respond: func(query string, _ []driver.NamedValue) fakeResponse {
				if strings.Contains(query, "FOR UPDATE") {
					return monthRow(tc.from)
				}
				return fakeResponse{columns: []string{"id"}, rows: [][]driver.Value{{fixtureID}}}
			}}
			store := newFakeStore(t, backend)
			input := finance.Replacement{
				Operation: finance.Operation{ID: fixtureID, OperationID: "22222222-2222-4222-8222-222222222222"},
				Fields:    fixtureTransaction("expense").TransactionFields,
			}
			_, err := store.ReplaceTransaction(context.Background(), fixtureSubject, input)
			if !errors.Is(err, tc.want) || (tc.want == nil && err != nil) {
				t.Fatalf("ReplaceTransaction() error = %v, want %v", err, tc.want)
			}
			if commits, _ := backend.counts(); (commits == 1) != (tc.want == nil) {
				t.Fatalf("commits = %d with error %v", commits, tc.want)
			}
			if tc.wantLock {
				assertLimitOrder(t, backend, "UPDATE public.transactions")
			} else if backend.ran("pg_advisory_xact_lock") {
				t.Fatal("an edit inside the same month took the month lock")
			}
			if tc.want != nil {
				// The refusal was rolled back: once there is room, the same operation ID works.
				backend.monthRows = finance.MaxMonthTransactions
				if _, err := store.ReplaceTransaction(context.Background(), fixtureSubject, input); err != nil {
					t.Fatalf("same operation after a full month: %v", err)
				}
			}
		})
	}
}
