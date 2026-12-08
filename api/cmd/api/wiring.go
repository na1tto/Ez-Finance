package main

import (
	"context"
	"log/slog"
	"net/http"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/httpapi"
)

func apiRoutes(logger *slog.Logger, sessions *auth.Verifier, store *db.Store) http.Handler {
	return httpapi.New(apiDependencies(logger, sessions, store)).Routes()
}

func apiDependencies(logger *slog.Logger, sessions *auth.Verifier, store *db.Store) httpapi.Dependencies {
	return httpapi.Dependencies{
		Logger:              logger,
		ProbeDatabase:       readinessProbe(store.CheckReadiness),
		VerifySession:       sessions.Verify,
		CreateExpense:       store.CreateExpense,
		GetMonth:            store.GetMonth,
		CreateIncome:        store.CreateIncome,
		GetTransaction:      store.GetTransaction,
		GetOperationReceipt: store.GetOperationReceipt,
		ReplaceTransaction:  store.ReplaceTransaction,
		DeleteTransaction:   store.DeleteTransaction,
	}
}

// readinessProbe keeps driver details behind the bootstrap boundary.
func readinessProbe(check func(context.Context) error) func(context.Context) string {
	return func(ctx context.Context) string {
		if err := check(ctx); err != nil {
			return db.FailureReason(err)
		}
		return ""
	}
}
