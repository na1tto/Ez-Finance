package httpapi

import (
	"context"

	"net/http"
	"net/url"
	"time"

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

func (app *Handler) getMonthlyHandler(w http.ResponseWriter, r *http.Request) {
	subject, ok := app.requireSession(w, r)
	if !ok {
		return
	}
	filter, ok := parseMonthFilter(r.URL.RawQuery)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid_input")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	month, err := app.deps.GetMonth(ctx, subject, filter)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "unavailable")
		return
	}
	items := make([]transactionResponse, 0, len(month.Items))
	for _, item := range month.Items {
		items = append(items, transactionResponse{
			ID: item.ID, Description: item.Description, AmountCents: item.AmountCents,
			OccurredOn: item.OccurredOn, CategoryID: item.CategoryID, Kind: item.Kind,
		})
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

func parseMonthFilter(rawQuery string) (finance.MonthFilter, bool) {
	query, err := url.ParseQuery(rawQuery)
	if err != nil || len(query["month"]) != 1 {
		return finance.MonthFilter{}, false
	}
	month := query.Get("month")
	if !finance.ValidMonth(month) {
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
