package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"ez-finance/api/internal/finance"
)

// GetMonth reads the full civil month under the verified identity.
func (s *Store) GetMonth(ctx context.Context, subject string, filter finance.MonthFilter) (finance.Month, error) {
	result := finance.Month{Month: filter.Month, Items: []finance.MonthItem{}}
	err := WithIdentity(ctx, s.pool, subject, func(tx *sql.Tx) error {
		return readMonth(ctx, tx, filter, &result)
	})
	if err != nil {
		return finance.Month{}, fmt.Errorf("reading month with identity: %w", err)
	}
	return result, nil
}

func readMonth(ctx context.Context, tx *sql.Tx, filter finance.MonthFilter, result *finance.Month) error {
	// PostgreSQL can express the exclusive upper bound 10000-01-01 for 9999-12.
	const query = `SELECT id, description, amount_cents, to_char(occurred_on, 'YYYY-MM-DD'), category_id, kind
	  FROM public.transactions
	  WHERE occurred_on >= $1::date AND occurred_on < ($1::date + interval '1 month')::date
	    AND ($2::text = '' OR category_id = $2)
	  ORDER BY occurred_on DESC, id DESC`
	rows, err := tx.QueryContext(
		ctx,
		query,
		filter.Month+"-01",
		filter.CategoryID,
	)
	if err != nil {
		return fmt.Errorf("querying monthly transactions: %w", err)
	}
	defer rows.Close()

	// Sum the rows we return, so a concurrent commit cannot change only the totals.
	for rows.Next() {
		var item finance.MonthItem
		if err := rows.Scan(
			&item.ID,
			&item.Description,
			&item.AmountCents,
			&item.OccurredOn,
			&item.CategoryID,
			&item.Kind,
		); err != nil {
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
