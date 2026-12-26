package httpapi

import (
	"context"
	"net/http"
	"net/url"

	"ez-finance/api/internal/finance"
)

type monthlyResponse struct {
	Month  string                `json:"month"`
	Items  []transactionResponse `json:"items"`
	Totals monthlyTotalsResponse `json:"totals"`
}

type monthlyTotalsResponse struct {
	IncomeCents  int64 `json:"incomeCents"`
	ExpenseCents int64 `json:"expenseCents"`
	BalanceCents int64 `json:"balanceCents"`
}

func (h *Handler) getMonthHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := h.requireSession(w, r)
	if !ok {
		return
	}
	filter, ok := parseMonthFilter(r.URL.RawQuery)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), financialOperationTimeout)
	defer cancel()
	month, err := h.deps.GetMonth(ctx, subject, filter)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "unavailable")
		return
	}
	items := make([]transactionResponse, 0, len(month.Items))
	for _, item := range month.Items {
		items = append(items, transactionDTO(item))
	}
	writeJSON(w, http.StatusOK, monthlyResponse{
		Month: month.Month,
		Items: items,
		Totals: monthlyTotalsResponse{
			IncomeCents: month.Totals.IncomeCents, ExpenseCents: month.Totals.ExpenseCents,
			BalanceCents: month.Totals.BalanceCents,
		},
	})
}

// parseMonthQuery requires exactly one valid month and returns the parsed query.
func parseMonthQuery(rawQuery string) (string, url.Values, bool) {
	query, err := url.ParseQuery(rawQuery)
	if err != nil || len(query["month"]) != 1 {
		return "", nil, false
	}
	month := query.Get("month")
	return month, query, finance.ValidMonth(month)
}

func parseMonthFilter(rawQuery string) (finance.MonthFilter, bool) {
	month, query, ok := parseMonthQuery(rawQuery)
	if !ok {
		return finance.MonthFilter{}, false
	}
	filter := finance.MonthFilter{Month: month}
	if categories := query["categoryId"]; len(categories) != 0 {
		if len(categories) != 1 || !finance.ValidMonthCategory(categories[0]) {
			return finance.MonthFilter{}, false
		}
		filter.CategoryID = categories[0]
	}
	return filter, true
}
