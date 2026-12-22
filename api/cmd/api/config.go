// Command api serves the Ez-Finance HTTP API.
package main

import (
	"errors"
	"fmt"
	"io/fs"
	"net"
	"os"
	"strconv"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/env"
	"ez-finance/api/internal/server"
)

const (
	sessionVerificationTimeout = 2 * time.Second
	// maxTrustedProxyHops rejects typos that would move the client IP to a spoofable entry.
	maxTrustedProxyHops = 3
)

var (
	errAuthDisabled = errors.New("session verification is disabled")
	errWebDisabled  = errors.New("web serving is disabled")
)

type listenConfig struct {
	addr    string
	setting string // The variable named in listener errors.
}

type dbConfig struct {
	dsn      string
	maxOpen  int
	maxIdle  int
	idleTime time.Duration
}

func loadSessionVerifier() (*auth.Verifier, error) {
	baseURL, hasURL := os.LookupEnv("SUPABASE_URL")
	publicKey, hasKey := os.LookupEnv("SUPABASE_PUBLIC_KEY")
	if !hasURL && !hasKey {
		return nil, errAuthDisabled
	}
	verifier, err := auth.New(baseURL, publicKey, sessionVerificationTimeout)
	switch {
	case errors.Is(err, auth.ErrConfigURL):
		return nil, fmt.Errorf("SUPABASE_URL: %w", err)
	case errors.Is(err, auth.ErrConfigKey):
		return nil, fmt.Errorf("SUPABASE_PUBLIC_KEY: %w", err)
	default:
		return verifier, err
	}
}

func loadDBConfig() (dbConfig, error) {
	dsn, exists := os.LookupEnv("DATABASE_URL")
	if !exists {
		var err error
		dsn, err = env.ReadDotEnvValue("DATABASE_URL")
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return dbConfig{}, errors.New("DATABASE_URL: could not read .env")
		}
	}
	if dsn == "" {
		return dbConfig{}, errors.New("DATABASE_URL: must not be empty")
	}
	open, err := strconv.Atoi(env.GetString("DB_MAX_OPEN", "5"))
	if err != nil || open < 1 {
		return dbConfig{}, errors.New("DB_MAX_OPEN: must be a positive integer")
	}
	idle, err := strconv.Atoi(env.GetString("DB_MAX_IDLE", "2"))
	if err != nil || idle < 0 {
		return dbConfig{}, errors.New("DB_MAX_IDLE: must be a non-negative integer")
	}
	if idle > open {
		return dbConfig{}, errors.New("DB_MAX_IDLE: must not exceed DB_MAX_OPEN")
	}
	idleTime, err := time.ParseDuration(env.GetString("DB_MAX_IDLE_TIME", "5m"))
	if err != nil || idleTime <= 0 {
		return dbConfig{}, errors.New("DB_MAX_IDLE_TIME: must be a positive duration")
	}
	return dbConfig{dsn: dsn, maxOpen: open, maxIdle: idle, idleTime: idleTime}, nil
}

// loadListenConfig keeps loopback by default. API_ADDR wins; otherwise a PORT injected by
// the platform (Cloud Run) opens every interface on that port.
func loadListenConfig() (listenConfig, error) {
	if addr, ok := os.LookupEnv("API_ADDR"); ok {
		return listenConfig{addr: addr, setting: "API_ADDR"}, nil
	}
	port, ok := os.LookupEnv("PORT")
	if !ok {
		return listenConfig{addr: "127.0.0.1:8080", setting: "API_ADDR"}, nil
	}
	if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
		return listenConfig{}, errors.New("PORT: must be a TCP port between 1 and 65535")
	}
	return listenConfig{addr: net.JoinHostPort("0.0.0.0", port), setting: "PORT"}, nil
}

// loadWebSite returns the built SPA named by WEB_DIR, served on the API origin.
func loadWebSite() (fs.FS, error) {
	dir, ok := os.LookupEnv("WEB_DIR")
	if !ok {
		return nil, errWebDisabled
	}
	if dir == "" {
		return nil, errors.New("WEB_DIR: must not be empty")
	}
	site := os.DirFS(dir)
	if err := server.CheckWeb(site); err != nil {
		return nil, fmt.Errorf("WEB_DIR: %w", err)
	}
	return site, nil
}

// loadRateLimitConfig reads the optional rate limit variables over the server
// defaults. Errors name the variable, never its value.
func loadRateLimitConfig() (server.RateLimitConfig, error) {
	cfg := server.DefaultRateLimitConfig()
	hops, err := strconv.Atoi(env.GetString("TRUSTED_PROXY_HOPS", strconv.Itoa(cfg.TrustedProxyHops)))
	if err != nil || hops < 0 || hops > maxTrustedProxyHops {
		return server.RateLimitConfig{}, errors.New("TRUSTED_PROXY_HOPS: must be an integer between 0 and 3")
	}
	cfg.TrustedProxyHops = hops
	for _, setting := range []struct {
		name  string
		value *int
	}{
		{"RATE_LIMIT_IP_PER_MIN", &cfg.IP.PerMinute},
		{"RATE_LIMIT_IP_BURST", &cfg.IP.Burst},
		{"RATE_LIMIT_READ_PER_MIN", &cfg.Read.PerMinute},
		{"RATE_LIMIT_READ_BURST", &cfg.Read.Burst},
		{"RATE_LIMIT_WRITE_PER_MIN", &cfg.Write.PerMinute},
		{"RATE_LIMIT_WRITE_BURST", &cfg.Write.Burst},
	} {
		n, err := strconv.Atoi(env.GetString(setting.name, strconv.Itoa(*setting.value)))
		if err != nil || n < 1 {
			return server.RateLimitConfig{}, errors.New(setting.name + ": must be a positive integer")
		}
		*setting.value = n
	}
	return cfg, nil
}
