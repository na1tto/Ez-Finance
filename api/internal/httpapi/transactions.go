package httpapi

import (
	"context"
	"errors"
	"io"
	"net/http"
	"time"

	"ez-finance/api/internal/finance"

	"github.com/go-chi/chi/v5"
)

const operationIDHeader = "X-Operation-Id"

type operationReceiptResponse struct {
	OperationID string `json:"operationId"`
	ID          string `json:"id"`
	Method      string `json:"method"`
}

func (app *Handler) getTransactionHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := app.requireSession(w, r)
	if !ok {
		return
	}
	op, ok := parseOperation(r, false)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	if op.OperationID != "" {
		receipt, err := app.deps.GetOperationReceipt(ctx, subject, op)
		writeOperationReceipt(w, receipt, err)
		return
	}
	row, err := app.deps.GetTransaction(ctx, subject, op.ID)
	if err != nil {
		writeTransactionError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, transactionDTO(row))
}

func (app *Handler) replaceTransactionHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := app.requireSession(w, r)
	if !ok {
		return
	}
	op, ok := parseOperation(r, true)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	fields, ok := decodeTransactionFields(http.MaxBytesReader(w, r.Body, maxTransactionBody))
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	receipt, err := app.deps.ReplaceTransaction(ctx, subject, finance.Replacement{Operation: op, Fields: fields})
	writeOperationReceipt(w, receipt, err)
}

func (app *Handler) deleteTransactionHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := app.requireSession(w, r)
	if !ok {
		return
	}
	op, ok := parseOperation(r, true)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	receipt, err := app.deps.DeleteTransaction(ctx, subject, op)
	writeOperationReceipt(w, receipt, err)
}

func decodeTransactionFields(body io.Reader) (finance.TransactionFields, bool) {
	var kind, description, occurredOn, categoryID string
	var amountCents int64
	fields := map[string]any{
		"kind": &kind, "description": &description, "amountCents": &amountCents,
		"occurredOn": &occurredOn, "categoryId": &categoryID,
	}
	if !decodeRequiredFields(body, fields) {
		return finance.TransactionFields{}, false
	}
	return finance.NormalizeTransactionFields(finance.TransactionFields{
		Kind: kind, Description: description, AmountCents: amountCents,
		OccurredOn: occurredOn, CategoryID: categoryID,
	}, time.Now())
}

func parseOperation(r *http.Request, required bool) (finance.Operation, bool) {
	id, ok := finance.NormalizeID(chi.URLParam(r, "id"))
	if !ok {
		return finance.Operation{}, false
	}
	values := r.Header.Values(operationIDHeader)
	if len(values) == 0 && !required {
		return finance.Operation{ID: id}, true
	}
	if len(values) != 1 {
		return finance.Operation{}, false
	}
	opID, ok := finance.NormalizeID(values[0])
	return finance.Operation{ID: id, OperationID: opID}, ok
}

func writeOperationReceipt(w http.ResponseWriter, receipt finance.OperationReceipt, err error) {
	if err != nil {
		writeTransactionError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, operationReceiptResponse{
		OperationID: receipt.OperationID, ID: receipt.ID, Method: receipt.Method,
	})
}

func writeTransactionError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, finance.ErrTransactionNotFound):
		writeError(w, http.StatusNotFound, "not_found")
	case errors.Is(err, finance.ErrCreateConflict), errors.Is(err, finance.ErrOperationConflict):
		writeError(w, http.StatusConflict, "conflict")
	default:
		writeError(w, http.StatusServiceUnavailable, "unavailable")
	}
}
