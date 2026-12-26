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
	GetBudget           func(context.Context, string, string) (finance.Budget, error)
	SetBudgetLimit      func(context.Context, string, finance.BudgetChange) error
	// RateLimits throttles the financial routes; nil leaves them unlimited.
	RateLimits *RateLimits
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
func (h *Handler) Routes() http.Handler {
	r := chi.NewRouter()
	r.Use(h.requestLoggerMiddleware, headersMiddleware)

	r.Route("/v1", func(r chi.Router) {
		r.Get("/health", h.healthCheckHandler)
		r.Get("/ready", h.readinessCheckHandler)
		r.Post("/expenses", h.createHandler(finance.ExpenseKind))
		r.Post("/incomes", h.createHandler(finance.IncomeKind))
		r.Get("/transactions/{id}", h.getTransactionHandler)
		r.Put("/transactions/{id}", h.replaceTransactionHandler)
		r.Delete("/transactions/{id}", h.deleteTransactionHandler)
		r.Get("/monthly", h.getMonthHandler)
		r.Get("/budgets", h.getBudgetHandler)
		r.Put("/budgets/{categoryId}", h.setBudgetHandler)
		r.Delete("/budgets/{categoryId}", h.removeBudgetHandler)
	})

	return r
}
