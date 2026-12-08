// Package db persists financial operations in PostgreSQL under transaction-local RLS identity.
// It also owns the process-local registry of mutation receipts.
package db

import (
	"database/sql"
	"time"

	_ "github.com/lib/pq"
)

func New(dsn string, open, idle int, idleTime time.Duration) (*sql.DB, error) {
	pool, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, err
	}
	pool.SetMaxOpenConns(open)
	pool.SetMaxIdleConns(idle)
	pool.SetConnMaxIdleTime(idleTime)
	return pool, nil
}
