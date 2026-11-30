package httpapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"time"

	"ez-finance/api/internal/finance"
)

const maxExpenseBody = 1 << 20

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
	input, err := decodeExpense(http.MaxBytesReader(w, r.Body, maxExpenseBody), time.Now())
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	expense, created, err := app.deps.CreateExpense(ctx, subject, input)
	response := transactionResponse{
		ID: expense.ID, Description: expense.Description, AmountCents: expense.AmountCents,
		OccurredOn: expense.OccurredOn, CategoryID: expense.CategoryID, Kind: expense.Kind,
	}
	switch {
	case errors.Is(err, finance.ErrExpenseConflict):
		writeError(w, http.StatusConflict, "conflict")
	case err != nil:
		writeError(w, http.StatusServiceUnavailable, "unavailable")
	case created:
		writeJSON(w, http.StatusCreated, response)
	default:
		writeJSON(w, http.StatusOK, response)
	}
}

func decodeExpense(body io.Reader, now time.Time) (finance.ExpenseInput, error) {
	var input expenseRequest
	fields := map[string]any{
		"id": &input.ID, "description": &input.Description, "amountCents": &input.AmountCents,
		"occurredOn": &input.OccurredOn, "categoryId": &input.CategoryID,
	}
	if !decodeRequiredFields(body, fields) {
		return finance.ExpenseInput{}, errExpenseInput
	}
	normalized, ok := finance.NormalizeExpense(
		finance.ExpenseInput{
			ID: input.ID, Description: input.Description, AmountCents: input.AmountCents,
			OccurredOn: input.OccurredOn, CategoryID: input.CategoryID,
		},
		now,
	)
	if !ok {
		return finance.ExpenseInput{}, errExpenseInput
	}
	return normalized, nil
}
