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
	"ez-finance/api/internal/server"
)

const (
	readHeaderTimeout = 5 * time.Second
	writeTimeout      = 10 * time.Second
	idleTimeout       = 60 * time.Second
	shutdownTimeout   = 5 * time.Second
)

func run(logger *slog.Logger) error {
	sessions, err := loadSessionVerifier()
	if err != nil && !errors.Is(err, errAuthDisabled) {
		return err
	}
	cfg, err := loadDBConfig()
	if err != nil {
		return err
	}
	pool, err := db.OpenPool(
		cfg.dsn,
		cfg.maxOpen,
		cfg.maxIdle,
		cfg.idleTime,
	)
	if err != nil {
		return errors.New("DATABASE_URL: could not open database pool")
	}
	defer func() {
		if err := pool.Close(); err != nil {
			logger.Warn("database pool close failed")
		}
	}()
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
	httpServer := http.Server{
		Addr:              env.GetString("API_ADDR", "127.0.0.1:8080"),
		Handler:           server.Routes(logger, sessions, store),
		ReadHeaderTimeout: readHeaderTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
	}
	done := make(chan error, 1)
	go func() { done <- httpServer.ListenAndServe() }()
	select {
	case err := <-done:
		var opErr *net.OpError
		if errors.As(err, &opErr) && opErr.Op == "listen" {
			return errors.New("API_ADDR: could not start HTTP listener")
		}
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancel()
		if err := httpServer.Shutdown(shutdown); err != nil {
			_ = httpServer.Close()
			return err
		}
		return nil
	}
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("startup or shutdown failed", "reason", err.Error())
		os.Exit(1)
	}
}
