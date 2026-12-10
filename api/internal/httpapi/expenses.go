package httpapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"time"

	"ez-finance/api/internal/finance"
)

var errExpenseInput = errors.New("invalid expense input")

type expenseRequest struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	AmountCents int64  `json:"amountCents"`
	OccurredOn  string `json:"occurredOn"`
	CategoryID  string `json:"categoryId"`
}

func (app *Handler) createExpenseHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := app.requireSession(w, r)
	if !ok {
		return
	}
	input, err := decodeExpense(http.MaxBytesReader(w, r.Body, maxTransactionBody), time.Now())
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	row, created, err := app.deps.CreateExpense(ctx, subject, input)
	if err != nil {
		writeTransactionError(w, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	writeJSON(w, status, transactionDTO(row))
}

func decodeExpense(body io.Reader, now time.Time) (finance.Transaction, error) {
	var input expenseRequest
	fields := map[string]any{
		"id": &input.ID, "description": &input.Description, "amountCents": &input.AmountCents,
		"occurredOn": &input.OccurredOn, "categoryId": &input.CategoryID,
	}
	if !decodeRequiredFields(body, fields) {
		return finance.Transaction{}, errExpenseInput
	}
	id, ok := finance.NormalizeID(input.ID)
	if !ok {
		return finance.Transaction{}, errExpenseInput
	}
	normalized, ok := finance.NormalizeTransactionFields(finance.TransactionFields{
		Kind: finance.ExpenseKind, Description: input.Description, AmountCents: input.AmountCents,
		OccurredOn: input.OccurredOn, CategoryID: input.CategoryID,
	}, now)
	if !ok {
		return finance.Transaction{}, errExpenseInput
	}
	return finance.Transaction{ID: id, TransactionFields: normalized}, nil
}
