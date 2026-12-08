package httpapi

import (
	"context"
	"net/http"

	"ez-finance/api/internal/finance"
)

func (app *Handler) createIncomeHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := app.requireSession(w, r)
	if !ok {
		return
	}
	var rawID string
	fields, ok := decodeTransactionFields(http.MaxBytesReader(w, r.Body, maxTransactionBody), &rawID)
	id, idOK := finance.NormalizeID(rawID)
	if !ok || !idOK || fields.Kind != finance.IncomeKind {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	input := finance.Transaction{ID: id, TransactionFields: fields}
	row, created, err := app.deps.CreateIncome(ctx, subject, input)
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
