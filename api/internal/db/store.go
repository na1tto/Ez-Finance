package db

import (
	"database/sql"
	"time"
)

// Store adapts a shared PostgreSQL pool to the API operations. The caller owns the pool.
type Store struct {
	pool     *sql.DB
	receipts *operationReceipts
}

func NewStore(pool *sql.DB) *Store {
	return &Store{
		pool:     pool,
		receipts: newOperationReceipts(operationReceiptLimit, operationReceiptTTL, time.Now),
	}
}
