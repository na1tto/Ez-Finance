package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

var errUnsafeTransactionRole = errors.New("unsafe transaction database role or identity")

// WithIdentity runs work as authenticated inside one transaction. subject must
// come from a trusted caller, never directly from an HTTP request. work must
// use only tx for financial queries and must not commit or roll it back.
func WithIdentity(ctx context.Context, pool *sql.DB, subject string, work func(*sql.Tx) error) error {
	tx, err := pool.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `SET LOCAL ROLE authenticated`); err != nil {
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

func (s *Store) withTransactionIdentity(ctx context.Context, subject string, work func(*sql.Tx) error) error {
	return WithIdentity(ctx, s.pool, subject, func(tx *sql.Tx) error {
		if err := checkTransactionRole(ctx, tx, subject); err != nil {
			return err
		}
		return work(tx)
	})
}

func checkTransactionRole(ctx context.Context, tx *sql.Tx, subject string) error {
	const query = `SELECT current_user = 'authenticated' AND session_user <> current_user
   AND auth.uid() = $1::uuid
   AND (SELECT count(*) = 2 AND bool_and(NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
        FROM pg_roles WHERE rolname IN (session_user, current_user))
   AND (SELECT NOT rolinherit FROM pg_roles WHERE rolname = session_user)
   AND (SELECT count(*) = 1 AND bool_and(roleid = current_user::regrole AND NOT admin_option)
        FROM pg_auth_members WHERE member = session_user::regrole)
   AND (SELECT count(*) = 2 AND bool_and(row_security_active(oid) AND relowner <> session_user::regrole
        AND NOT has_any_column_privilege(session_user, oid, 'SELECT, INSERT, UPDATE, REFERENCES')
        AND NOT has_table_privilege(session_user, oid, 'DELETE, TRUNCATE, TRIGGER'))
        FROM pg_class WHERE oid IN ('public.transactions'::regclass, 'public.categories'::regclass))`
	var safe bool
	if err := tx.QueryRowContext(ctx, query, subject).Scan(&safe); err != nil {
		return fmt.Errorf("checking transaction database role: %w", err)
	}
	if !safe {
		return errUnsafeTransactionRole
	}
	return nil
}
