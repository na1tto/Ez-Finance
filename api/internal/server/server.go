// Package server connects the HTTP routes to Auth and the database store.
package server

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/httpapi"
)

// Routes builds the HTTP handler with the configured services and the default rate limits.
func Routes(logger *slog.Logger, sessions *auth.Verifier, store *db.Store) http.Handler {
	return RoutesWithConfig(logger, sessions, store, DefaultRateLimitConfig())
}

// RoutesWithConfig builds the HTTP handler with explicit rate limits.
func RoutesWithConfig(
	logger *slog.Logger, sessions *auth.Verifier, store *db.Store, limits RateLimitConfig,
) http.Handler {
	return httpapi.New(DependenciesWithConfig(logger, sessions, store, limits)).Routes()
}

// Dependencies exposes the store and session operations to the HTTP handlers,
// with the default rate limits.
func Dependencies(logger *slog.Logger, sessions *auth.Verifier, store *db.Store) httpapi.Dependencies {
	return DependenciesWithConfig(logger, sessions, store, DefaultRateLimitConfig())
}

// DependenciesWithConfig is Dependencies with explicit rate limits. Each call
// starts empty limiters, held by the returned value.
func DependenciesWithConfig(
	logger *slog.Logger, sessions *auth.Verifier, store *db.Store, limits RateLimitConfig,
) httpapi.Dependencies {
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
		RateLimits:          rateLimits(limits, time.Now),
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
