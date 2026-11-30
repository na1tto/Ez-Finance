package db

import (
	"context"

	"ez-finance/api/internal/finance"
)

// CreateExpense returns the committed expense and whether it was created by this call.
func (s *Store) CreateExpense(ctx context.Context, subject string, input finance.ExpenseInput) (finance.Expense, bool, error) {
	row, created, err := s.createTransaction(ctx, subject, finance.Transaction{
		ID: input.ID,
		TransactionFields: finance.TransactionFields{
			Kind: finance.ExpenseKind, Description: input.Description, AmountCents: input.AmountCents,
			OccurredOn: input.OccurredOn, CategoryID: input.CategoryID,
		},
	})
	if err != nil {
		return finance.Expense{}, false, err
	}
	return finance.Expense{
		ExpenseInput: finance.ExpenseInput{
			ID: row.ID, Description: row.Description, AmountCents: row.AmountCents,
			OccurredOn: row.OccurredOn, CategoryID: row.CategoryID,
		},
		Kind: row.Kind,
	}, created, nil
}
