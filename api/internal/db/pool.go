// Package db persists financial operations in PostgreSQL under transaction-local RLS identity.
// Mutation receipts live in package receipts; Store only delegates to them.
package db

import (
	"database/sql"
	"time"

	"github.com/lib/pq"
)

// OpenPool configures a PostgreSQL connection pool without dialing the server. It
// returns ErrUnverifiedTLS for a remote server without sslmode=verify-full.
func OpenPool(dsn string, open, idle int, idleTime time.Duration) (*sql.DB, error) {
	cfg, err := connectionConfig(dsn)
	if err != nil {
		return nil, err
	}
	// Every connection uses the checked settings; dsn is not parsed again.
	connector, err := pq.NewConnectorConfig(cfg)
	if err != nil {
		return nil, errInvalidDSN
	}
	pool := sql.OpenDB(connector)
	pool.SetMaxOpenConns(open)
	pool.SetMaxIdleConns(idle)
	pool.SetConnMaxIdleTime(idleTime)
	return pool, nil
}
