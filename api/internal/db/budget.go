package db

import (
	"context"
	"database/sql"
	"fmt"

	"ez-finance/api/internal/finance"
)

// GetBudget reads the limits in force in month: for each category, the latest row
// up to that month, unless it records a removal.
func (s *Store) GetBudget(ctx context.Context, subject, month string) (finance.Budget, error) {
	result := finance.Budget{Month: month, Limits: []finance.BudgetLimit{}}
	err := s.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
		return readBudget(ctx, tx, &result)
	})
	if err != nil {
		return finance.Budget{}, fmt.Errorf("reading budget with identity: %w", err)
	}
	return result, nil
}

func readBudget(ctx context.Context, tx *sql.Tx, result *finance.Budget) error {
	const query = `SELECT category_id, amount_cents FROM (
	  SELECT DISTINCT ON (category_id) category_id, amount_cents
	  FROM public.budget_limits
	  WHERE user_id = auth.uid() AND effective_month <= $1::date
	  ORDER BY category_id, effective_month DESC) AS current_limits
	WHERE amount_cents IS NOT NULL ORDER BY category_id`
	rows, err := tx.QueryContext(ctx, query, result.Month+"-01")
	if err != nil {
		return fmt.Errorf("querying budget limits: %w", err)
	}
	// Exhaustion errors are checked with rows.Err; early exits already carry an error.
	defer func() { _ = rows.Close() }()

	for rows.Next() {
		var limit finance.BudgetLimit
		if err := rows.Scan(&limit.CategoryID, &limit.LimitCents); err != nil {
			return fmt.Errorf("scanning budget limit: %w", err)
		}
		result.Limits = append(result.Limits, limit)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterating budget limits: %w", err)
	}
	return nil
}

// SetBudgetLimit records the limit of a category from change.Month on; a nil limit
// records its removal. PostgreSQL accepts only the current month.
func (s *Store) SetBudgetLimit(ctx context.Context, subject string, change finance.BudgetChange) error {
	const query = `INSERT INTO public.budget_limits (user_id, category_id, effective_month, amount_cents)
	  VALUES (auth.uid(), $1, $2::date, $3)
	  ON CONFLICT (user_id, category_id, effective_month) DO UPDATE SET amount_cents = excluded.amount_cents`
	err := s.withVerifiedIdentity(ctx, subject, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, query, change.CategoryID, change.Month+"-01", change.LimitCents)
		return err
	})
	if err != nil {
		return fmt.Errorf("saving budget limit with identity: %w", err)
	}
	return nil
}
