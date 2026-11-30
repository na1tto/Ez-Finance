package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata" // Windows need not have an IANA timezone database installed.

	"ez-finance/api/internal/db"
	"ez-finance/api/internal/env"
	"ez-finance/api/internal/httpapi"
)

// readinessProbe keeps driver details behind the bootstrap boundary.
func readinessProbe(check func(context.Context) error) func(context.Context) string {
	return func(ctx context.Context) string {
		if err := check(ctx); err != nil {
			return db.FailureReason(err)
		}
		return ""
	}
}

func run(logger *slog.Logger) error {
	sessions, err := loadSessionVerifier()
	if err != nil {
		return err
	}
	cfg, err := loadDBConfig()
	if err != nil {
		return err
	}
	pool, err := db.New(
		cfg.dsn,
		cfg.maxOpen,
		cfg.maxIdle,
		cfg.idleTime,
	)
	if err != nil {
		return errors.New("DATABASE_URL: could not open database pool")
	}
	defer pool.Close()
	store := db.NewStore(pool)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := store.CheckReadiness(ctx); err != nil {
		logger.Warn("database probe",
			"ready", false,
			"reason", db.FailureReason(err),
			"setting", "DATABASE_URL",
		)
	} else {
		logger.Info("database probe", "ready", true)
	}
	server := http.Server{
		Addr:              env.GetString("API_ADDR", "127.0.0.1:8080"),
		Handler:           apiRoutes(logger, sessions.Verify, store),
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	done := make(chan error, 1)
	go func() { done <- server.ListenAndServe() }()
	select {
	case err := <-done:
		var opErr *net.OpError
		if errors.As(err, &opErr) && opErr.Op == "listen" {
			return errors.New("API_ADDR: could not start HTTP listener")
		}
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdown); err != nil {
			_ = server.Close()
			return err
		}
		return nil
	}
}

func apiRoutes(logger *slog.Logger, verify func(*http.Request) (string, error), store *db.Store) http.Handler {
	return httpapi.New(httpapi.Dependencies{
		Logger:              logger,
		ProbeDatabase:       readinessProbe(store.CheckReadiness),
		VerifySession:       verify,
		CreateExpense:       store.CreateExpense,
		GetMonth:            store.GetMonth,
		CreateIncome:        store.CreateIncome,
		GetTransaction:      store.GetTransaction,
		GetOperationReceipt: store.GetOperationReceipt,
		ReplaceTransaction:  store.ReplaceTransaction,
		DeleteTransaction:   store.DeleteTransaction,
	}).Routes()
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("startup or shutdown failed", "reason", err.Error())
		os.Exit(1)
	}
}
