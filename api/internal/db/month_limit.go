package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ez-finance/api/internal/finance"
)

// enforceMonthLimit refuses the change just made in tx when it leaves the subject's
// month above the limit; the caller's rollback then undoes it. Call it last: the lock
// makes writers of the same month count one at a time, and counting in a new READ
// COMMITTED statement sees every row committed by the earlier holders. Each
// transaction takes a single lock, after its row changes, so holders never wait.
func enforceMonthLimit(ctx context.Context, tx *sql.Tx, month string) error {
	const lock = `SELECT pg_advisory_xact_lock(hashtextextended('ez-finance/month/' || auth.uid()::text || '/' || $1::text, 0))`
	if _, err := tx.ExecContext(ctx, lock, month); err != nil {
		return fmt.Errorf("locking month: %w", err)
	}
	const query = `SELECT count(*) FROM (
	  SELECT FROM public.transactions
	  WHERE user_id = auth.uid()
	    AND occurred_on >= $1::date AND occurred_on < ($1::date + interval '1 month')::date
	  LIMIT $2) AS month_rows`
	var rows int
	if err := tx.QueryRowContext(ctx, query, month+"-01", finance.MaxMonthTransactions+1).Scan(&rows); err != nil {
		return fmt.Errorf("counting month: %w", err)
	}
	if rows > finance.MaxMonthTransactions {
		return finance.ErrMonthFull
	}
	return nil
}

// lockTransactionMonth locks the subject's row until the transaction ends and
// returns the month it is in.
func lockTransactionMonth(ctx context.Context, tx *sql.Tx, id string) (string, error) {
	const query = `SELECT to_char(occurred_on, 'YYYY-MM') FROM public.transactions
	  WHERE id = $1 AND user_id = auth.uid() FOR UPDATE`
	var month string
	err := tx.QueryRowContext(ctx, query, id).Scan(&month)
	if errors.Is(err, sql.ErrNoRows) {
		return "", finance.ErrTransactionNotFound
	}
	if err != nil {
		return "", fmt.Errorf("locking transaction: %w", err)
	}
	return month, nil
}
