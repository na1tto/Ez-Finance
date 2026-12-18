package db

import (
	"context"
	"database/sql/driver"
	"errors"
	"strings"
	"testing"

	"ez-finance/api/internal/finance"
)

func fixtureTransaction(kind string) finance.Transaction {
	return finance.Transaction{ID: fixtureID, TransactionFields: finance.TransactionFields{
		Kind: kind, Description: "Fixture", AmountCents: 1250, OccurredOn: "2026-12-01", CategoryID: "food",
	}}
}

// createBackend answers the insert and the reconciliation read independently.
func createBackend(insert, read fakeResponse) *fakeBackend {
	return &fakeBackend{safe: true, respond: func(query string, _ []driver.NamedValue) fakeResponse {
		switch {
		case strings.HasPrefix(query, "INSERT INTO public.transactions"):
			return insert
		case strings.Contains(query, "user_id = auth.uid()"):
			return read
		}
		return fakeResponse{err: errors.New("unexpected query: " + query)}
	}}
}

func TestCreateTransactionFlows(t *testing.T) {
	insertFailure := errors.New("insert failure")
	readFailure := errors.New("read failure")
	stored := transactionRows(transactionRow(fixtureID, "expense", 1250))
	different := transactionRows(transactionRow(fixtureID, "expense", 999))
	for _, tc := range []struct {
		name        string
		insert      fakeResponse
		read        fakeResponse
		wantCreated bool
		want        error
		wantCommits int
	}{
		{name: "inserted", insert: stored, wantCreated: true, wantCommits: 1},
		{name: "identical replay", insert: transactionRows(), read: stored, wantCommits: 1},
		{name: "visible row differs", insert: transactionRows(), read: different, want: finance.ErrCreateConflict},
		{name: "UUID owned by another subject", insert: transactionRows(), read: transactionRows(), want: finance.ErrCreateConflict},
		{name: "insert fails", insert: fakeResponse{err: insertFailure}, want: insertFailure},
		{name: "reconciliation fails", insert: transactionRows(), read: fakeResponse{err: readFailure}, want: readFailure},
	} {
		t.Run(tc.name, func(t *testing.T) {
			backend := createBackend(tc.insert, tc.read)
			got, created, err := newFakeStore(t, backend).CreateExpense(context.Background(), fixtureSubject, fixtureTransaction("income"))
			if !errors.Is(err, tc.want) || (tc.want == nil && err != nil) {
				t.Fatalf("CreateExpense() error = %v, want %v", err, tc.want)
			}
			if created != tc.wantCreated {
				t.Fatalf("created = %v, want %v", created, tc.wantCreated)
			}
			if tc.want == nil && got != fixtureTransaction("expense") {
				t.Fatalf("CreateExpense() = %+v", got)
			}
			if tc.want != nil && got != (finance.Transaction{}) {
				t.Fatalf("CreateExpense() returned a partial row on error: %+v", got)
			}
			if commits, _ := backend.counts(); commits != tc.wantCommits {
				t.Fatalf("commits = %d, want %d", commits, tc.wantCommits)
			}
		})
	}
}

func TestCreateIncomeForcesKind(t *testing.T) {
	var gotKind any
	backend := &fakeBackend{safe: true, respond: func(_ string, args []driver.NamedValue) fakeResponse {
		gotKind = args[1].Value
		return transactionRows(transactionRow(fixtureID, "income", 1250))
	}}
	got, created, err := newFakeStore(t, backend).CreateIncome(context.Background(), fixtureSubject, fixtureTransaction("expense"))
	if err != nil || !created {
		t.Fatalf("CreateIncome() created=%v err=%v", created, err)
	}
	if gotKind != finance.IncomeKind || got.Kind != finance.IncomeKind {
		t.Fatalf("kind sent=%v returned=%q, want income", gotKind, got.Kind)
	}
}

func TestCreateRejectsUnsafeRoleBeforeInsert(t *testing.T) {
	backend := &fakeBackend{respond: func(string, []driver.NamedValue) fakeResponse {
		t.Error("insert ran before the role check")
		return transactionRows()
	}}
	_, _, err := newFakeStore(t, backend).CreateExpense(context.Background(), fixtureSubject, fixtureTransaction("expense"))
	if !errors.Is(err, errUnsafeTransactionRole) {
		t.Fatalf("CreateExpense() error = %v, want unsafe role", err)
	}
}
