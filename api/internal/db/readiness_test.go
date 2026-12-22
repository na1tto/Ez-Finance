package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net"
	"testing"
	"time"

	"github.com/lib/pq"
)

func TestFailureReasonUsesFixedLabels(t *testing.T) {
	for _, tc := range []struct {
		name string
		err  error
		want string
	}{
		{name: "unsafe role", err: fmt.Errorf("wrapped: %w", errUnsafeTransactionRole), want: "unsafe_database_role"},
		{name: "ssl unsupported", err: pq.ErrSSLNotSupported, want: "ssl_unsupported"},
		{name: "deadline", err: fmt.Errorf("probe: %w", context.DeadlineExceeded), want: "timeout"},
		{name: "wrong password", err: &pq.Error{Code: "28P01"}, want: "authentication_failed"},
		{name: "rejected authorization", err: &pq.Error{Code: "28000"}, want: "authentication_failed"},
		{name: "missing database", err: &pq.Error{Code: "3D000"}, want: "database_not_found"},
		{name: "permission denied", err: fmt.Errorf("role: %w", &pq.Error{Code: "42501"}), want: "database_role_permission_denied"},
		{name: "other server error", err: &pq.Error{Code: "XX000"}, want: "postgres_error"},
		{name: "network", err: &net.OpError{Op: "dial", Err: errors.New("refused")}, want: "network_error"},
		{name: "unknown", err: errors.New("DO_NOT_LOG_FIXTURE"), want: "connection_error"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := FailureReason(tc.err); got != tc.want {
				t.Fatalf("FailureReason() = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestCheckReadinessVerifiesRuntimeRole(t *testing.T) {
	roleFailure := errors.New("role failure")
	beginFailure := errors.New("begin failure")
	claimsFailure := errors.New("claims failure")
	verifyFailure := errors.New("verify failure")
	for _, tc := range []struct {
		name        string
		backend     *fakeBackend
		want        error
		wantCommits int
	}{
		{name: "safe role commits", backend: &fakeBackend{safe: true}, wantCommits: 1},
		{name: "unsafe role", backend: &fakeBackend{}, want: errUnsafeTransactionRole},
		{name: "begin fails", backend: &fakeBackend{beginErr: beginFailure}, want: beginFailure},
		{name: "role switch fails", backend: &fakeBackend{roleErr: roleFailure}, want: roleFailure},
		{name: "claims fail", backend: &fakeBackend{claimsErr: claimsFailure}, want: claimsFailure},
		{name: "verification query fails", backend: &fakeBackend{verifyErr: verifyFailure}, want: verifyFailure},
	} {
		t.Run(tc.name, func(t *testing.T) {
			backend := tc.backend
			store := newFakeStore(t, backend)
			err := store.CheckReadiness(context.Background())
			if !errors.Is(err, tc.want) || (tc.want == nil && err != nil) {
				t.Fatalf("CheckReadiness() error = %v, want %v", err, tc.want)
			}
			if commits, _ := backend.counts(); commits != tc.wantCommits {
				t.Fatalf("commits = %d, want %d", commits, tc.wantCommits)
			}
		})
	}
}

func TestWithIdentityRollsBackFailedWork(t *testing.T) {
	backend := &fakeBackend{}
	pool := sql.OpenDB(fakeConnector{backend: backend})
	t.Cleanup(func() { _ = pool.Close() })
	workFailure := errors.New("work failure")

	err := WithIdentity(context.Background(), pool, "00000000-0000-4000-8000-000000000001", func(*sql.Tx) error {
		return workFailure
	})
	if !errors.Is(err, workFailure) {
		t.Fatalf("WithIdentity() error = %v, want work failure", err)
	}
	commits, rollbacks := backend.counts()
	if commits != 0 || rollbacks != 1 {
		t.Fatalf("commits=%d rollbacks=%d, want 0 and 1", commits, rollbacks)
	}
	if !backend.ran("SET LOCAL ROLE authenticated") || !backend.ran("request.jwt.claims") {
		t.Fatal("identity was not set before the work ran")
	}
	// Below the 5 s operation deadline, so PostgreSQL gives up before the client does.
	if !backend.ran("SET LOCAL statement_timeout = '4s'") || !backend.ran("SET LOCAL lock_timeout = '2s'") {
		t.Fatal("transaction-local timeouts were not set before the work ran")
	}
}

func TestOpenPoolConfiguresWithoutDialing(t *testing.T) {
	pool, err := OpenPool("postgres://fixture@127.0.0.1:1/postgres?sslmode=disable", 3, 2, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pool.Close() })
	if got := pool.Stats().MaxOpenConnections; got != 3 {
		t.Fatalf("MaxOpenConnections = %d, want 3", got)
	}
}
