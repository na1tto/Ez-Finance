package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ez-finance/api/internal/finance"
)

// GetMonth reads the full civil month under the verified request identity. A month
// above finance.MaxMonthTransactions fails instead of returning a partial result.
func (s *Store) GetMonth(ctx context.Context, subject string, filter finance.MonthFilter) (finance.Month, error) {
	result := finance.Month{Month: filter.Month, Items: []finance.Transaction{}}
	err := s.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
		return readMonth(ctx, tx, filter, &result)
	})
	if err != nil {
		return finance.Month{}, fmt.Errorf("reading month with identity: %w", err)
	}
	return result, nil
}

func readMonth(ctx context.Context, tx *sql.Tx, filter finance.MonthFilter, result *finance.Month) error {
	// PostgreSQL can express the exclusive upper bound 10000-01-01 for 9999-12.
	const query = `SELECT ` + transactionColumns + `
	  FROM public.transactions
	  WHERE user_id = auth.uid()
	    AND occurred_on >= $1::date AND occurred_on < ($1::date + interval '1 month')::date
	    AND ($2::text = '' OR category_id = $2)
	  ORDER BY occurred_on DESC, id DESC
	  LIMIT $3`
	rows, err := tx.QueryContext(
		ctx,
		query,
		filter.Month+"-01",
		filter.CategoryID,
		finance.MaxMonthTransactions+1,
	)
	if err != nil {
		return fmt.Errorf("querying monthly transactions: %w", err)
	}
	// Exhaustion errors are checked with rows.Err; early exits already carry an error.
	defer func() { _ = rows.Close() }()

	// Sum the rows we return, so a concurrent commit cannot change only the totals.
	for rows.Next() {
		if len(result.Items) == finance.MaxMonthTransactions {
			return errors.New("monthly rows exceed the limit")
		}
		item, err := scanTransaction(rows)
		if err != nil {
			return fmt.Errorf("scanning monthly transaction: %w", err)
		}
		if !result.Totals.Add(item) {
			return errors.New("monthly totals exceed contract range")
		}
		result.Items = append(result.Items, item)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterating monthly transactions: %w", err)
	}
	return nil
}
