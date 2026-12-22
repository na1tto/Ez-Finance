package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata" // Windows need not have an IANA timezone database installed.

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/server"
)

const (
	readHeaderTimeout = 5 * time.Second
	readTimeout       = 5 * time.Second // headers and body together
	// writeTimeout covers a slow body, session verification and the database operation.
	writeTimeout    = 15 * time.Second
	idleTimeout     = 60 * time.Second
	shutdownTimeout = 5 * time.Second
	maxHeaderBytes  = 32 << 10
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
	listen, err := loadListenConfig()
	if err != nil {
		return err
	}
	limits, err := loadRateLimitConfig()
	if err != nil {
		return err
	}
	site, err := loadWebSite()
	if err != nil && !errors.Is(err, errWebDisabled) {
		return err
	}
	pool, err := db.OpenPool(
		cfg.dsn,
		cfg.maxOpen,
		cfg.maxIdle,
		cfg.idleTime,
	)
	if errors.Is(err, db.ErrUnverifiedTLS) {
		return fmt.Errorf("DATABASE_URL: %w", err)
	}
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
	handler := newHandler(logger, sessions, store, limits, site)
	return serveHTTP(ctx, newHTTPServer(listen.addr, handler), listen.setting)
}

// newHandler puts the API and, when configured, the SPA behind one origin.
func newHandler(
	logger *slog.Logger, sessions *auth.Verifier, store *db.Store, limits server.RateLimitConfig, site fs.FS,
) http.Handler {
	api := server.RoutesWithConfig(logger, sessions, store, limits)
	web := server.WebConfig{Logger: logger, ConnectOrigin: sessions.Origin()}
	return server.WithHSTS(server.WithWeb(api, site, web), limits.TrustedProxyHops)
}

// newHTTPServer bounds how long and how much one connection may hold, session or not.
func newHTTPServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: readHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       idleTimeout,
		MaxHeaderBytes:    maxHeaderBytes,
	}
}

// serveHTTP serves until the listener fails or ctx ends, then shuts down gracefully.
// A listen failure names only the configuration setting, never the address value.
func serveHTTP(ctx context.Context, httpServer *http.Server, setting string) error {
	done := make(chan error, 1)
	go func() { done <- httpServer.ListenAndServe() }()
	select {
	case err := <-done:
		var opErr *net.OpError
		if errors.As(err, &opErr) && opErr.Op == "listen" {
			return errors.New(setting + ": could not start HTTP listener")
		}
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.WithoutCancel(ctx), shutdownTimeout)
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
