package db

import (
	"database/sql"
	"time"

	"ez-finance/api/internal/receipts"
)

// Store adapts a shared PostgreSQL pool to the API operations. The caller owns the pool.
type Store struct {
	pool     *sql.DB
	receipts *receipts.Registry
}

// NewStore uses the supplied pool for financial operations.
func NewStore(pool *sql.DB) *Store {
	return &Store{
		pool:     pool,
		receipts: receipts.New(receipts.DefaultLimit, receipts.DefaultSubjectLimit, receipts.DefaultTTL, time.Now),
	}
}
