package db

import (
	"context"

	"ez-finance/api/internal/finance"
)

// CreateExpense returns the committed expense and whether it was created by this call.
func (s *Store) CreateExpense(ctx context.Context, subject string, input finance.Transaction) (finance.Transaction, bool, error) {
	input.Kind = finance.ExpenseKind
	return s.createTransaction(ctx, subject, input)
}
