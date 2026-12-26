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

type budgetResponse struct {
	Month  string                `json:"month"`
	Limits []budgetLimitResponse `json:"limits"`
}

type budgetLimitResponse struct {
	CategoryID string `json:"categoryId"`
	LimitCents int64  `json:"limitCents"`
}

type budgetChangeResponse struct {
	Month      string `json:"month"`
	CategoryID string `json:"categoryId"`
	LimitCents *int64 `json:"limitCents"`
}

func (h *Handler) getBudgetHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	month, _, ok := parseMonthQuery(r.URL.RawQuery)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	budget, err := h.deps.GetBudget(ctx, subject, month)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "unavailable")
		return
	}
	limits := make([]budgetLimitResponse, 0, len(budget.Limits))
	for _, limit := range budget.Limits {
		limits = append(limits, budgetLimitResponse{CategoryID: limit.CategoryID, LimitCents: limit.LimitCents})
	}
	writeJSON(w, http.StatusOK, budgetResponse{Month: budget.Month, Limits: limits})
}

func (h *Handler) setBudgetHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	var month string
	var limitCents int64
	if !decodeRequiredFields(limitedBody(w, r), map[string]any{"month": &month, "limitCents": &limitCents}) {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	h.saveBudgetLimit(w, r, subject, finance.BudgetChange{
		Month: month, CategoryID: chi.URLParam(r, "categoryId"), LimitCents: &limitCents,
	})
}

func (h *Handler) removeBudgetHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	month, _, ok := parseMonthQuery(r.URL.RawQuery)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	// The contract has no body here; a small one is ignored, a large one refused.
	if _, err := io.Copy(io.Discard, limitedBody(w, r)); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	h.saveBudgetLimit(w, r, subject, finance.BudgetChange{Month: month, CategoryID: chi.URLParam(r, "categoryId")})
}

// saveBudgetLimit validates the change and refuses a closed month before the database.
func (h *Handler) saveBudgetLimit(w http.ResponseWriter, r *http.Request, subject string, change finance.BudgetChange) {
	if !finance.ValidBudgetChange(change) {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	err := finance.CheckBudgetMonth(change.Month, time.Now())
	if errors.Is(err, finance.ErrBudgetMonthClosed) {
		writeError(w, http.StatusConflict, "conflict")
		return
	}
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "unavailable")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	if err := h.deps.SetBudgetLimit(ctx, subject, change); err != nil {
		writeError(w, http.StatusServiceUnavailable, "unavailable")
		return
	}
	writeJSON(w, http.StatusOK, budgetChangeResponse{
		Month: change.Month, CategoryID: change.CategoryID, LimitCents: change.LimitCents,
	})
}
