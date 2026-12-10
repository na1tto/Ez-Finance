package httpapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"time"

	"ez-finance/api/internal/finance"
)

var errCreateInput = errors.New("invalid create input")

// createHandler serves POST /v1/expenses and POST /v1/incomes.
func (app *Handler) createHandler(kind string) http.HandlerFunc {
	create := app.deps.CreateExpense
	if kind == finance.IncomeKind {
		create = app.deps.CreateIncome
	}
	return func(w http.ResponseWriter, r *http.Request) {
		subject, ok := app.requireSession(w, r)
		if !ok {
			return
		}
		input, err := decodeCreate(http.MaxBytesReader(w, r.Body, maxTransactionBody), kind, time.Now())
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid_input")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
		defer cancel()
		row, created, err := create(ctx, subject, input)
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
}

// decodeCreate reads a creation body for kind. The contracts differ on "kind":
// an expense body must not carry it, while an income body must send "income".
func decodeCreate(body io.Reader, kind string, now time.Time) (finance.Transaction, error) {
	var rawID, description, occurredOn, categoryID string
	var amountCents int64
	bodyKind := kind
	fields := map[string]any{
		"id": &rawID, "description": &description, "amountCents": &amountCents,
		"occurredOn": &occurredOn, "categoryId": &categoryID,
	}
	if kind == finance.IncomeKind {
		bodyKind = ""
		fields["kind"] = &bodyKind
	}
	if !decodeRequiredFields(body, fields) || bodyKind != kind {
		return finance.Transaction{}, errCreateInput
	}
	id, ok := finance.NormalizeID(rawID)
	if !ok {
		return finance.Transaction{}, errCreateInput
	}
	normalized, ok := finance.NormalizeTransactionFields(finance.TransactionFields{
		Kind: kind, Description: description, AmountCents: amountCents,
		OccurredOn: occurredOn, CategoryID: categoryID,
	}, now)
	if !ok {
		return finance.Transaction{}, errCreateInput
	}
	return finance.Transaction{ID: id, TransactionFields: normalized}, nil
}
