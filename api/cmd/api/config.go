// Command api serves the Ez-Finance HTTP API.
package main

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/env"
)

const sessionVerificationTimeout = 2 * time.Second

var errAuthDisabled = errors.New("session verification is disabled")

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
