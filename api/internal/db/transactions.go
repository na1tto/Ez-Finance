package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ez-finance/api/internal/finance"
)

const transactionColumns = `id, kind, description, amount_cents, to_char(occurred_on, 'YYYY-MM-DD'), category_id`

// GetTransaction reads a transaction visible to the subject.
func (s *Store) GetTransaction(ctx context.Context, subject, id string) (finance.Transaction, error) {
	var result finance.Transaction
	err := s.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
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

// ReplaceTransaction replaces a transaction and records the resulting receipt.
func (s *Store) ReplaceTransaction(
	ctx context.Context,
	subject string,
	input finance.Replacement,
) (finance.OperationReceipt, error) {
	const query = `UPDATE public.transactions
	  SET kind = $2, description = $3, amount_cents = $4, occurred_on = $5::date, category_id = $6
	  WHERE id = $1 AND user_id = auth.uid()
	  RETURNING id`
	return s.receipts.Run(subject, input.Operation, "PUT", func() error {
		return s.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
			previousMonth, err := lockTransactionMonth(ctx, tx, input.ID)
			if err != nil {
				return err
			}
			if err := mutationResult(tx.QueryRowContext(
				ctx,
				query,
				input.ID,
				input.Fields.Kind,
				input.Fields.Description,
				input.Fields.AmountCents,
				input.Fields.OccurredOn,
				input.Fields.CategoryID,
			)); err != nil {
				return err
			}
			if month := input.Fields.Month(); month != previousMonth {
				return enforceMonthLimit(ctx, tx, month)
			}
			return nil
		})
	})
}

// GetOperationReceipt reads the process-local receipt without touching PostgreSQL.
func (s *Store) GetOperationReceipt(_ context.Context, subject string, op finance.Operation) (finance.OperationReceipt, error) {
	// Proof is scoped to the verified subject, including after the underlying row is deleted.
	return s.receipts.Lookup(subject, op)
}

// DeleteTransaction removes a transaction and records the resulting receipt.
func (s *Store) DeleteTransaction(
	ctx context.Context,
	subject string,
	op finance.Operation,
) (finance.OperationReceipt, error) {
	const query = `DELETE FROM public.transactions WHERE id = $1 AND user_id = auth.uid() RETURNING id`
	return s.receipts.Run(subject, op, "DELETE", func() error {
		return s.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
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

// rowScanner is satisfied by both *sql.Row and *sql.Rows.
type rowScanner interface {
	Scan(dest ...any) error
}

func scanTransaction(row rowScanner) (finance.Transaction, error) {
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
