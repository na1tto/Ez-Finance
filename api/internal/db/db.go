package db

import (
	"context"
	"database/sql"
	"errors"
	"net"
	"time"

	"github.com/lib/pq"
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

// CheckReadiness verifies the same role and claims setup required for writes.
// The synthetic subject needs no Auth account; the probe does not access user data.
func (s *Store) CheckReadiness(ctx context.Context) error {
	const probeSubject = "00000000-0000-4000-8000-000000000000"
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	return s.withTransactionIdentity(ctx, probeSubject, func(*sql.Tx) error { return nil })
}

// FailureReason returns only fixed labels suitable for logs.
func FailureReason(err error) string {
	var server *pq.Error
	var network *net.OpError
	switch {
	case errors.Is(err, errUnsafeTransactionRole):
		return "unsafe_database_role"
	case errors.Is(err, pq.ErrSSLNotSupported):
		return "ssl_unsupported"
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case errors.As(err, &server):
		switch server.Code {
		case "28P01", "28000":
			return "authentication_failed"
		case "3D000":
			return "database_not_found"
		case "42501":
			return "database_role_permission_denied"
		}
		return "postgres_error"
	case errors.As(err, &network):
		return "network_error"
	default:
		return "connection_error"
	}
}
