package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ez-finance/api/internal/finance"
)

const transactionColumns = `id, kind, description, amount_cents, to_char(occurred_on, 'YYYY-MM-DD'), category_id`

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
	err := s.withTransactionIdentity(ctx, subject, func(tx *sql.Tx) error {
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

func (s *Store) GetTransaction(ctx context.Context, subject, id string) (finance.Transaction, error) {
	var result finance.Transaction
	err := s.withTransactionIdentity(ctx, subject, func(tx *sql.Tx) error {
		var err error
		result, err = readTransaction(ctx, tx, id)
		return err
	})
	if err != nil {
		return finance.Transaction{}, fmt.Errorf("reading transaction with identity: %w", err)
	}
	return result, nil
}

func readTransaction(ctx context.Context, tx *sql.Tx, id string) (finance.Transaction, error) {
	const query = `SELECT ` + transactionColumns + `
	  FROM public.transactions WHERE id = $1 AND user_id = auth.uid()`
	result, err := scanTransaction(tx.QueryRowContext(ctx, query, id))
	if errors.Is(err, sql.ErrNoRows) {
		return finance.Transaction{}, finance.ErrTransactionNotFound
	}
	if err != nil {
		return finance.Transaction{}, fmt.Errorf("querying transaction: %w", err)
	}
	return result, nil
}

func (s *Store) GetOperationReceipt(_ context.Context, subject string, op finance.Operation) (finance.OperationReceipt, error) {
	// Proof is scoped to the verified subject, including after the underlying row is deleted.
	return s.receipts.lookup(subject, op)
}

func (s *Store) ReplaceTransaction(
	ctx context.Context,
	subject string,
	input finance.Replacement,
) (finance.OperationReceipt, error) {
	const query = `UPDATE public.transactions
	  SET kind = $2, description = $3, amount_cents = $4, occurred_on = $5::date, category_id = $6
	  WHERE id = $1 AND user_id = auth.uid()
	  RETURNING id`
	return s.receipts.run(subject, input.Operation, "PUT", func() error {
		return s.withTransactionIdentity(ctx, subject, func(tx *sql.Tx) error {
			return mutationResult(tx.QueryRowContext(
				ctx,
				query,
				input.ID,
				input.Fields.Kind,
				input.Fields.Description,
				input.Fields.AmountCents,
				input.Fields.OccurredOn,
				input.Fields.CategoryID,
			))
		})
	})
}

func (s *Store) DeleteTransaction(
	ctx context.Context,
	subject string,
	op finance.Operation,
) (finance.OperationReceipt, error) {
	const query = `DELETE FROM public.transactions WHERE id = $1 AND user_id = auth.uid() RETURNING id`
	return s.receipts.run(subject, op, "DELETE", func() error {
		return s.withTransactionIdentity(ctx, subject, func(tx *sql.Tx) error {
			return mutationResult(tx.QueryRowContext(ctx, query, op.ID))
		})
	})
}

func mutationResult(row *sql.Row) error {
	var id string
	if err := row.Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return finance.ErrTransactionNotFound
		}
		return fmt.Errorf("mutating transaction: %w", err)
	}
	return nil
}

func scanTransaction(row *sql.Row) (finance.Transaction, error) {
	var txn finance.Transaction
	err := row.Scan(
		&txn.ID,
		&txn.Kind,
		&txn.Description,
		&txn.AmountCents,
		&txn.OccurredOn,
		&txn.CategoryID,
	)
	return txn, err
}
