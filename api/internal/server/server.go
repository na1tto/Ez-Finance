// Package server connects the HTTP routes to Auth and the database store.
package server

import (
	"context"
	"log/slog"
	"net/http"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/httpapi"
)

// Routes builds the HTTP handler with the configured services.
func Routes(logger *slog.Logger, sessions *auth.Verifier, store *db.Store) http.Handler {
	return httpapi.New(Dependencies(logger, sessions, store)).Routes()
}

// Dependencies exposes the store and session operations to the HTTP handlers.
func Dependencies(logger *slog.Logger, sessions *auth.Verifier, store *db.Store) httpapi.Dependencies {
	return httpapi.Dependencies{
		Logger:              logger,
		ProbeDatabase:       ReadinessProbe(store.CheckReadiness),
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

// ReadinessProbe keeps driver details behind the bootstrap boundary.
func ReadinessProbe(check func(context.Context) error) func(context.Context) string {
	return func(ctx context.Context) string {
		if err := check(ctx); err != nil {
			return db.FailureReason(err)
		}
		return ""
	}
}
