package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ez-finance/api/internal/finance"
)

// CreateExpense returns the committed expense and whether it was created by this call.
func (s *Store) CreateExpense(ctx context.Context, subject string, input finance.Transaction) (finance.Transaction, bool, error) {
	input.Kind = finance.ExpenseKind
	return s.createTransaction(ctx, subject, input)
}

// CreateIncome creates or replays an income for the authenticated subject.
func (s *Store) CreateIncome(ctx context.Context, subject string, input finance.Transaction) (finance.Transaction, bool, error) {
	input.Kind = finance.IncomeKind
	return s.createTransaction(ctx, subject, input)
}

func (s *Store) createTransaction(
	ctx context.Context,
	subject string,
	input finance.Transaction,
) (finance.Transaction, bool, error) {
	var result finance.Transaction
	var created bool
	err := s.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
		var err error
		result, created, err = insertOrResumeTransaction(ctx, tx, input)
		return err
	})
	if err != nil {
		return finance.Transaction{}, false, fmt.Errorf("creating transaction: %w", err)
	}
	return result, created, nil
}

func insertOrResumeTransaction(
	ctx context.Context,
	tx *sql.Tx,
	input finance.Transaction,
) (finance.Transaction, bool, error) {
	const insert = `INSERT INTO public.transactions (id, kind, description, amount_cents, occurred_on, category_id)
	  VALUES ($1, $2, $3, $4, $5::date, $6)
	  ON CONFLICT (id) DO NOTHING
	  RETURNING ` + transactionColumns
	result, err := scanTransaction(tx.QueryRowContext(
		ctx,
		insert,
		input.ID,
		input.Kind,
		input.Description,
		input.AmountCents,
		input.OccurredOn,
		input.CategoryID,
	))
	if err == nil {
		// A replay never gets here, so it still succeeds when the month is full.
		if err := enforceMonthLimit(ctx, tx, input.Month()); err != nil {
			return finance.Transaction{}, false, err
		}
		return result, true, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return finance.Transaction{}, false, fmt.Errorf("inserting transaction: %w", err)
	}

	// A second READ COMMITTED statement sees a concurrent winner after the unique index wait.
	// An inaccessible UUID and a visible row with different fields are the same public conflict.
	result, err = readTransaction(ctx, tx, input.ID)
	if errors.Is(err, finance.ErrTransactionNotFound) {
		return finance.Transaction{}, false, finance.ErrCreateConflict
	}
	if err != nil {
		return finance.Transaction{}, false, fmt.Errorf("reconciling transaction: %w", err)
	}
	if result != input {
		return finance.Transaction{}, false, finance.ErrCreateConflict
	}
	return result, false, nil
}
