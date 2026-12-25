package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLoadDBConfigFallsBackToDotEnv(t *testing.T) {
	const fileDSN = "postgres://fixture@127.0.0.1:54322/postgres?sslmode=disable&connect_timeout=2"
	const processDSN = "postgres://process@localhost/postgres"
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("DATABASE_URL", "")
	if err := os.Unsetenv("DATABASE_URL"); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte("# local fixture\r\nDATABASE_URL="+fileDSN+"\r\n"), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DB_MAX_OPEN", "5")
	t.Setenv("DB_MAX_IDLE", "2")
	t.Setenv("DB_MAX_IDLE_TIME", "5m")
	for _, tc := range []struct {
		name string
		set  bool
		dsn  string
		want string
	}{
		{name: "from file", want: fileDSN},
		{name: "from process", set: true, dsn: processDSN, want: processDSN},
		{name: "explicit empty process value", set: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if tc.set {
				t.Setenv("DATABASE_URL", tc.dsn)
			}
			cfg, err := loadDBConfig()
			if tc.want == "" {
				if err == nil || !strings.HasPrefix(err.Error(), "DATABASE_URL:") {
					t.Fatal("expected a DATABASE_URL error")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if cfg.dsn != tc.want || os.Getenv("DATABASE_URL") != tc.dsn {
				t.Fatal("wrong database URL source or process environment was modified")
			}
		})
	}
}

func TestRunNamesInvalidConfigWithoutValues(t *testing.T) {
	const invalid = "DO_NOT_LOG_FIXTURE"
	const fixtureDSN = "postgres://fixture@127.0.0.1:1/postgres?sslmode=disable&connect_timeout=1"

	for _, tc := range []struct {
		name string
		vars map[string]string
		want string
	}{
		{name: "missing database URL", vars: map[string]string{"DATABASE_URL": ""}, want: "DATABASE_URL:"},
		{name: "remote database without verified TLS", vars: map[string]string{
			"DATABASE_URL": "postgres://user:" + invalid + "@db.example.test/postgres?sslmode=require",
			"API_ADDR":     "127.0.0.1:0",
		}, want: "DATABASE_URL: hosts outside loopback"},
		{name: "malformed database URL", vars: map[string]string{
			"DATABASE_URL": "postgres://user:" + invalid + "@127.0.0.1:port/postgres",
			"API_ADDR":     "127.0.0.1:0",
		}, want: "DATABASE_URL: could not open"},
		{name: "malformed open limit", vars: map[string]string{"DB_MAX_OPEN": invalid}, want: "DB_MAX_OPEN:"},
		{name: "zero open limit", vars: map[string]string{"DB_MAX_OPEN": "0"}, want: "DB_MAX_OPEN:"},
		{name: "malformed idle limit", vars: map[string]string{"DB_MAX_IDLE": invalid}, want: "DB_MAX_IDLE:"},
		{name: "negative idle limit", vars: map[string]string{"DB_MAX_IDLE": "-1"}, want: "DB_MAX_IDLE:"},
		{name: "idle above open", vars: map[string]string{"DB_MAX_OPEN": "1"}, want: "DB_MAX_IDLE:"},
		{name: "malformed idle duration", vars: map[string]string{"DB_MAX_IDLE_TIME": invalid}, want: "DB_MAX_IDLE_TIME:"},
		{name: "zero idle duration", vars: map[string]string{"DB_MAX_IDLE_TIME": "0s"}, want: "DB_MAX_IDLE_TIME:"},
		{name: "missing auth URL", vars: map[string]string{"SUPABASE_PUBLIC_KEY": "fixture-key"}, want: "SUPABASE_URL:"},
		{name: "missing auth key", vars: map[string]string{"SUPABASE_URL": "https://example.test"}, want: "SUPABASE_PUBLIC_KEY:"},
		{name: "explicitly empty auth URL", vars: map[string]string{"SUPABASE_URL": ""}, want: "SUPABASE_URL:"},
		{name: "malformed auth URL", vars: map[string]string{
			"SUPABASE_URL":        "https://example.test/?" + invalid,
			"SUPABASE_PUBLIC_KEY": "fixture-key",
		}, want: "SUPABASE_URL:"},
		{name: "secret auth key", vars: map[string]string{
			"SUPABASE_URL":        "https://example.test",
			"SUPABASE_PUBLIC_KEY": "sb_secret_" + invalid,
		}, want: "SUPABASE_PUBLIC_KEY:"},
		{name: "invalid listen address", vars: map[string]string{
			"API_ADDR":            invalid,
			"SUPABASE_URL":        "https://example.test",
			"SUPABASE_PUBLIC_KEY": "fixture-key",
		}, want: "API_ADDR:"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("DATABASE_URL", fixtureDSN)
			t.Setenv("API_ADDR", invalid)
			for _, name := range []string{"DB_MAX_OPEN", "DB_MAX_IDLE", "DB_MAX_IDLE_TIME", "SUPABASE_URL", "SUPABASE_PUBLIC_KEY", "PORT", "WEB_DIR"} {
				t.Setenv(name, "")
				if err := os.Unsetenv(name); err != nil {
					t.Fatal(err)
				}
			}
			for name, value := range tc.vars {
				t.Setenv(name, value)
			}
			err := run(slog.New(slog.NewJSONHandler(io.Discard, nil)))
			if err == nil || !strings.HasPrefix(err.Error(), tc.want) || strings.Contains(err.Error(), invalid) {
				t.Errorf("expected a sanitized error starting with %q, got %v", tc.want, err)
			}
		})
	}
}

func TestBootstrapTimeouts(t *testing.T) {
	if sessionVerificationTimeout != 2*time.Second || readHeaderTimeout != 5*time.Second || readTimeout != 5*time.Second || writeTimeout != 15*time.Second || idleTimeout != 60*time.Second || shutdownTimeout != 5*time.Second {
		t.Fatal("bootstrap timeouts differ from the operating contract")
	}
}

func TestLoadSessionVerifier(t *testing.T) {
	t.Run("configured", func(t *testing.T) {
		t.Setenv("SUPABASE_URL", "https://example.test")
		t.Setenv("SUPABASE_PUBLIC_KEY", "fixture")
		if _, err := loadSessionVerifier(); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("degraded", func(t *testing.T) {
		for _, key := range []string{"SUPABASE_URL", "SUPABASE_PUBLIC_KEY"} {
			t.Setenv(key, "")
			if err := os.Unsetenv(key); err != nil {
				t.Fatal(err)
			}
		}
		sessions, err := loadSessionVerifier()
		if !errors.Is(err, errAuthDisabled) || sessions != nil {
			t.Fatalf("degraded config: verifier=%v err=%v", sessions, err)
		}
	})
}

func TestServeHTTPNamesListenFailureBySetting(t *testing.T) {
	occupied, err := (&net.ListenConfig{}).Listen(context.Background(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = occupied.Close() })
	addr := occupied.Addr().String()

	err = serveHTTP(context.Background(), &http.Server{Addr: addr, ReadHeaderTimeout: time.Second}, "API_ADDR")
	if err == nil || err.Error() != "API_ADDR: could not start HTTP listener" || strings.Contains(err.Error(), addr) {
		t.Fatalf("serveHTTP() error = %v, want a sanitized listener error", err)
	}
}

func TestServeHTTPShutsDownWhenContextEnds(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	httpServer := &http.Server{Addr: "127.0.0.1:0", ReadHeaderTimeout: time.Second}
	done := make(chan error, 1)
	go func() { done <- serveHTTP(ctx, httpServer, "API_ADDR") }()
	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("serveHTTP() error = %v, want graceful shutdown", err)
		}
	case <-time.After(shutdownTimeout + time.Second):
		t.Fatal("serveHTTP did not return after the context ended")
	}
	if err := httpServer.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		t.Fatalf("server reused after shutdown: %v", err)
	}
}
