package db

import (
	"context"
	"database/sql"
)

// beginIdentity bounds each statement below the 5 s deadline of a financial operation,
// so PostgreSQL stops the work itself even if the client's cancellation is lost.
const beginIdentity = `SET LOCAL statement_timeout = '4s'; SET LOCAL lock_timeout = '2s'; SET LOCAL ROLE authenticated`

// WithIdentity runs work as authenticated inside one transaction. subject must
// come from a trusted caller, never directly from an HTTP request. Role, claims
// and timeouts are local to this transaction, including on rollback.
// The callback must use only tx for financial queries and must not commit or roll it back.
func WithIdentity(ctx context.Context, pool *sql.DB, subject string, work func(*sql.Tx) error) error {
	tx, err := pool.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return err
	}
	// Cleanup after commit returns sql.ErrTxDone. Keep any original work error.
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, beginIdentity); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('request.jwt.claims', json_build_object('sub', $1::uuid, 'role', 'authenticated')::text, true)`, subject); err != nil {
		return err
	}
	if err := work(tx); err != nil {
		return err
	}
	return tx.Commit()
}
