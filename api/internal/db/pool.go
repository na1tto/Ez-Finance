// Package db persists financial operations in PostgreSQL under transaction-local RLS identity.
// Mutation receipts live in package receipts; Store only delegates to them.
package db

import (
	"database/sql"
	"time"

	_ "github.com/lib/pq" // Register the PostgreSQL database/sql driver.
)

// OpenPool configures a PostgreSQL connection pool without dialing the server.
func OpenPool(dsn string, open, idle int, idleTime time.Duration) (*sql.DB, error) {
	pool, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, err
	}
	pool.SetMaxOpenConns(open)
	pool.SetMaxIdleConns(idle)
	pool.SetConnMaxIdleTime(idleTime)
	return pool, nil
}
