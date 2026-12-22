package db

import (
	"context"
	"database/sql/driver"
	"errors"
	"strings"
	"testing"

	"ez-finance/api/internal/finance"
)

const (
	fixtureSubject = "00000000-0000-4000-8000-000000000001"
	fixtureID      = "11111111-1111-4111-8111-111111111111"
)

type scriptedScanner struct {
	values []any
	err    error
}

func (s scriptedScanner) Scan(dest ...any) error {
	if s.err != nil {
		return s.err
	}
	for i, value := range s.values {
		switch target := dest[i].(type) {
		case *string:
			*target, _ = value.(string)
		case *int64:
			*target, _ = value.(int64)
		}
	}
	return nil
}

func TestScanTransactionMapsColumnsInOrder(t *testing.T) {
	got, err := scanTransaction(scriptedScanner{values: []any{fixtureID, "income", "Salary", int64(500), "2026-12-05", "salary"}})
	if err != nil {
		t.Fatal(err)
	}
	want := finance.Transaction{ID: fixtureID, TransactionFields: finance.TransactionFields{
		Kind: "income", Description: "Salary", AmountCents: 500, OccurredOn: "2026-12-05", CategoryID: "salary",
	}}
	if got != want {
		t.Fatalf("scanTransaction() = %+v, want %+v", got, want)
	}

	scanFailure := errors.New("scan failure")
	if _, err := scanTransaction(scriptedScanner{err: scanFailure}); !errors.Is(err, scanFailure) {
		t.Fatalf("scanTransaction() error = %v, want scan failure", err)
	}
}

func TestGetTransaction(t *testing.T) {
	queryFailure := errors.New("query failure")
	for _, tc := range []struct {
		name     string
		response fakeResponse
		want     error
	}{
		{name: "found", response: transactionRows(transactionRow(fixtureID, "expense", 1250))},
		{name: "not visible", response: transactionRows(), want: finance.ErrTransactionNotFound},
		{name: "query fails", response: fakeResponse{err: queryFailure}, want: queryFailure},
	} {
		t.Run(tc.name, func(t *testing.T) {
			backend := &fakeBackend{safe: true, respond: func(query string, args []driver.NamedValue) fakeResponse {
				if !strings.Contains(query, "user_id = auth.uid()") || args[0].Value != fixtureID {
					return fakeResponse{err: errors.New("unexpected read")}
				}
				return tc.response
			}}
			got, err := newFakeStore(t, backend).GetTransaction(context.Background(), fixtureSubject, fixtureID)
			if !errors.Is(err, tc.want) || (tc.want == nil && err != nil) {
				t.Fatalf("GetTransaction() error = %v, want %v", err, tc.want)
			}
			if tc.want == nil && (got.ID != fixtureID || got.AmountCents != 1250) {
				t.Fatalf("GetTransaction() = %+v", got)
			}
			if tc.want != nil && got != (finance.Transaction{}) {
				t.Fatalf("GetTransaction() returned a partial row on error: %+v", got)
			}
		})
	}
}

func TestGetTransactionRejectsUnsafeRole(t *testing.T) {
	backend := &fakeBackend{respond: func(string, []driver.NamedValue) fakeResponse {
		t.Error("financial query ran before the role check")
		return transactionRows()
	}}
	_, err := newFakeStore(t, backend).GetTransaction(context.Background(), fixtureSubject, fixtureID)
	if !errors.Is(err, errUnsafeTransactionRole) {
		t.Fatalf("GetTransaction() error = %v, want unsafe role", err)
	}
}

func TestMutationsRecordReceipts(t *testing.T) {
	queryFailure := errors.New("query failure")
	op := finance.Operation{ID: fixtureID, OperationID: "22222222-2222-4222-8222-222222222222"}
	for _, tc := range []struct {
		name     string
		response fakeResponse
		want     error
	}{
		{name: "row changed", response: fakeResponse{columns: []string{"id"}, rows: [][]driver.Value{{fixtureID}}}},
		{name: "row missing", response: fakeResponse{columns: []string{"id"}}, want: finance.ErrTransactionNotFound},
		{name: "query fails", response: fakeResponse{err: queryFailure}, want: queryFailure},
	} {
		for _, method := range []string{"PUT", "DELETE"} {
			t.Run(tc.name+" "+method, func(t *testing.T) {
				backend := &fakeBackend{safe: true, respond: func(query string, args []driver.NamedValue) fakeResponse {
					// PUT locks the row first; a failure there must behave like one in the change.
					if strings.Contains(query, "FOR UPDATE") {
						if tc.want == nil {
							return monthRow("2026-12")
						}
						return tc.response
					}
					verb := map[string]string{"PUT": "UPDATE", "DELETE": "DELETE"}[method]
					if !strings.HasPrefix(query, verb) || args[0].Value != fixtureID {
						return fakeResponse{err: errors.New("unexpected mutation")}
					}
					return tc.response
				}}
				store := newFakeStore(t, backend)
				var receipt finance.OperationReceipt
				var err error
				if method == "PUT" {
					receipt, err = store.ReplaceTransaction(context.Background(), fixtureSubject, finance.Replacement{
						Operation: op,
						Fields:    finance.TransactionFields{Kind: "expense", Description: "Fixture", AmountCents: 10, OccurredOn: "2026-12-01", CategoryID: "food"},
					})
				} else {
					receipt, err = store.DeleteTransaction(context.Background(), fixtureSubject, op)
				}
				if !errors.Is(err, tc.want) || (tc.want == nil && err != nil) {
					t.Fatalf("mutation error = %v, want %v", err, tc.want)
				}
				if tc.want == nil && receipt != (finance.OperationReceipt{Operation: op, Method: method}) {
					t.Fatalf("receipt = %+v", receipt)
				}
				lookup, lookupErr := store.GetOperationReceipt(context.Background(), fixtureSubject, op)
				if tc.want == nil && (lookupErr != nil || lookup != receipt) {
					t.Fatalf("GetOperationReceipt() = %+v, %v", lookup, lookupErr)
				}
				_, replayErr := store.DeleteTransaction(context.Background(), fixtureSubject, op)
				// A missing row is certain: nothing changed, so the operation ID is free again.
				if released := !errors.Is(replayErr, finance.ErrOperationConflict); released != errors.Is(tc.want, finance.ErrTransactionNotFound) {
					t.Fatalf("operation replay error = %v after %v", replayErr, tc.want)
				}
			})
		}
	}
}
