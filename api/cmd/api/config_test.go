package main

import (
	"errors"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"ez-finance/api/internal/server"
)

func unsetEnv(t *testing.T, names ...string) {
	t.Helper()
	for _, name := range names {
		t.Setenv(name, "")
		if err := os.Unsetenv(name); err != nil {
			t.Fatal(err)
		}
	}
}

func TestLoadListenConfig(t *testing.T) {
	for _, tc := range []struct {
		name      string
		vars      map[string]string
		addr, set string
	}{
		{name: "local default", addr: "127.0.0.1:8080", set: "API_ADDR"},
		{name: "explicit address", vars: map[string]string{"API_ADDR": "127.0.0.1:9000"}, addr: "127.0.0.1:9000", set: "API_ADDR"},
		{name: "address wins over port", vars: map[string]string{"API_ADDR": "127.0.0.1:9000", "PORT": "8080"}, addr: "127.0.0.1:9000", set: "API_ADDR"},
		{name: "platform port", vars: map[string]string{"PORT": "8080"}, addr: "0.0.0.0:8080", set: "PORT"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			unsetEnv(t, "API_ADDR", "PORT")
			for name, value := range tc.vars {
				t.Setenv(name, value)
			}
			got, err := loadListenConfig()
			if err != nil || got.addr != tc.addr || got.setting != tc.set {
				t.Fatalf("got %+v, %v", got, err)
			}
		})
	}
	for _, port := range []string{"", "0", "65536", "-1", "80a", "DO_NOT_LOG_FIXTURE"} {
		unsetEnv(t, "API_ADDR")
		t.Setenv("PORT", port)
		_, err := loadListenConfig()
		if err == nil || !strings.HasPrefix(err.Error(), "PORT:") || strings.Contains(err.Error(), "DO_NOT_LOG") {
			t.Errorf("PORT=%q: got %v", port, err)
		}
	}
}

func TestLoadWebSite(t *testing.T) {
	unsetEnv(t, "WEB_DIR")
	if site, err := loadWebSite(); !errors.Is(err, errWebDisabled) || site != nil {
		t.Fatalf("unset WEB_DIR: %v, %v", site, err)
	}
	dir := t.TempDir()
	for _, value := range []string{"", dir, filepath.Join(dir, "missing")} {
		t.Setenv("WEB_DIR", value)
		if _, err := loadWebSite(); err == nil || !strings.HasPrefix(err.Error(), "WEB_DIR:") {
			t.Errorf("WEB_DIR=%q: got %v", value, err)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<!doctype html>"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("WEB_DIR", dir)
	if site, err := loadWebSite(); err != nil || site == nil {
		t.Fatalf("valid WEB_DIR: %v", err)
	}
}

func TestRunRejectsInvalidPlatformConfig(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://fixture@127.0.0.1:1/postgres?sslmode=disable&connect_timeout=1")
	unsetEnv(t, "API_ADDR", "SUPABASE_URL", "SUPABASE_PUBLIC_KEY", "DB_MAX_OPEN", "DB_MAX_IDLE", "DB_MAX_IDLE_TIME")
	t.Setenv("PORT", "0")
	t.Setenv("WEB_DIR", t.TempDir())
	if err := run(slog.New(slog.NewJSONHandler(io.Discard, nil))); err == nil || !strings.HasPrefix(err.Error(), "PORT:") {
		t.Fatalf("invalid PORT: %v", err)
	}
	t.Setenv("PORT", "8080")
	if err := run(slog.New(slog.NewJSONHandler(io.Discard, nil))); err == nil || !strings.HasPrefix(err.Error(), "WEB_DIR:") {
		t.Fatalf("WEB_DIR without index.html: %v", err)
	}
}

var rateLimitVars = []string{
	"TRUSTED_PROXY_HOPS",
	"RATE_LIMIT_IP_PER_MIN", "RATE_LIMIT_IP_BURST",
	"RATE_LIMIT_READ_PER_MIN", "RATE_LIMIT_READ_BURST",
	"RATE_LIMIT_WRITE_PER_MIN", "RATE_LIMIT_WRITE_BURST",
}

func TestLoadRateLimitConfigDefaults(t *testing.T) {
	unsetEnv(t, rateLimitVars...)
	got, err := loadRateLimitConfig()
	if err != nil || got != server.DefaultRateLimitConfig() {
		t.Fatalf("got %+v, %v", got, err)
	}
	if got.TrustedProxyHops != 0 || got.IP != (server.RateLimitRule{PerMinute: 300, Burst: 100}) ||
		got.Read != (server.RateLimitRule{PerMinute: 120, Burst: 30}) ||
		got.Write != (server.RateLimitRule{PerMinute: 120, Burst: 100}) {
		t.Fatalf("unexpected defaults %+v", got)
	}
}

func TestLoadRateLimitConfigOverrides(t *testing.T) {
	unsetEnv(t, rateLimitVars...)
	for i, name := range rateLimitVars {
		t.Setenv(name, strconv.Itoa(i+1))
	}
	got, err := loadRateLimitConfig()
	want := server.RateLimitConfig{
		TrustedProxyHops: 1,
		IP:               server.RateLimitRule{PerMinute: 2, Burst: 3},
		Read:             server.RateLimitRule{PerMinute: 4, Burst: 5},
		Write:            server.RateLimitRule{PerMinute: 6, Burst: 7},
	}
	if err != nil || got != want {
		t.Fatalf("got %+v, %v; want %+v", got, err, want)
	}
	for hops, value := range []string{"0", "1", "2", "3"} {
		t.Setenv("TRUSTED_PROXY_HOPS", value)
		if got, err := loadRateLimitConfig(); err != nil || got.TrustedProxyHops != hops {
			t.Fatalf("%s hops: %+v, %v", value, got, err)
		}
	}
}

func TestLoadRateLimitConfigRejectsInvalid(t *testing.T) {
	for _, name := range rateLimitVars {
		invalid := []string{"", "1.5", "abc", "DO_NOT_LOG_FIXTURE", "-1", " 2"}
		if name == "TRUSTED_PROXY_HOPS" {
			invalid = append(invalid, "4", "1000000")
		} else {
			invalid = append(invalid, "0")
		}
		for _, value := range invalid {
			unsetEnv(t, rateLimitVars...)
			t.Setenv(name, value)
			_, err := loadRateLimitConfig()
			if err == nil || !strings.HasPrefix(err.Error(), name+":") || strings.Contains(err.Error(), "DO_NOT_LOG") {
				t.Errorf("%s=%q: got %v", name, value, err)
			}
		}
	}
}

func TestRunRejectsInvalidRateLimit(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://fixture@127.0.0.1:1/postgres?sslmode=disable&connect_timeout=1")
	unsetEnv(t, append([]string{"API_ADDR", "PORT", "WEB_DIR", "SUPABASE_URL", "SUPABASE_PUBLIC_KEY",
		"DB_MAX_OPEN", "DB_MAX_IDLE", "DB_MAX_IDLE_TIME"}, rateLimitVars...)...)
	t.Setenv("RATE_LIMIT_WRITE_BURST", "0")
	if err := run(slog.New(slog.NewJSONHandler(io.Discard, nil))); err == nil ||
		!strings.HasPrefix(err.Error(), "RATE_LIMIT_WRITE_BURST:") {
		t.Fatalf("invalid RATE_LIMIT_WRITE_BURST: %v", err)
	}
}
