// Package httpapi owns the Chi routes and the public HTTP contract.
package httpapi

import (
	"context"
	"log/slog"
	"net/http"

	"ez-finance/api/internal/finance"

	"github.com/go-chi/chi/v5"
)

// Dependencies lists the operations used by the routes. The bootstrap owns their lifecycle.
type Dependencies struct {
	Logger *slog.Logger
	// ProbeDatabase returns an empty string on success, or a log-safe failure label.
	ProbeDatabase       func(context.Context) string
	VerifySession       func(context.Context, []string) (string, error)
	CreateExpense       func(context.Context, string, finance.Transaction) (finance.Transaction, bool, error)
	GetMonth            func(context.Context, string, finance.MonthFilter) (finance.Month, error)
	CreateIncome        func(context.Context, string, finance.Transaction) (finance.Transaction, bool, error)
	GetTransaction      func(context.Context, string, string) (finance.Transaction, error)
	GetOperationReceipt func(context.Context, string, finance.Operation) (finance.OperationReceipt, error)
	ReplaceTransaction  func(context.Context, string, finance.Replacement) (finance.OperationReceipt, error)
	DeleteTransaction   func(context.Context, string, finance.Operation) (finance.OperationReceipt, error)
}

// Handler joins the route handlers without constructing their dependencies.
type Handler struct {
	deps Dependencies
}

// New prepares the route handlers with explicit, replaceable operations.
func New(deps Dependencies) *Handler {
	return &Handler{deps: deps}
}

// Routes mounts the public probes and authenticated financial operations.
func (app *Handler) Routes() http.Handler {
	r := chi.NewRouter()
	r.Use(app.requestLoggerMiddleware)

	r.Route("/v1", func(r chi.Router) {
		r.Get("/health", app.healthCheckHandler)
		r.Get("/ready", app.readinessCheckHandler)
		r.Post("/expenses", app.createHandler(finance.ExpenseKind))
		r.Post("/incomes", app.createHandler(finance.IncomeKind))
		r.Get("/transactions/{id}", app.getTransactionHandler)
		r.Put("/transactions/{id}", app.replaceTransactionHandler)
		r.Delete("/transactions/{id}", app.deleteTransactionHandler)
		r.Get("/monthly", app.getMonthHandler)
	})

	return r
}
