package db

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"io"
	"slices"
	"strings"
	"sync"
	"testing"
)

// fakeResponse is what the scripted backend returns for one statement.
type fakeResponse struct {
	columns []string
	rows    [][]driver.Value
	err     error
	// iterErr is returned by Next after all rows, to exercise rows.Err.
	iterErr error
}

// fakeBackend scripts the statements Store sends, without PostgreSQL.
// Identity statements succeed by default; respond handles the rest.
type fakeBackend struct {
	mu        sync.Mutex
	beginErr  error
	roleErr   error
	claimsErr error
	safe      bool
	verifyErr error
	// lockErr and monthRows answer the monthly limit: the advisory lock and the count.
	lockErr   error
	monthRows int64
	respond   func(query string, args []driver.NamedValue) fakeResponse

	statements []string
	commits    int
	rollbacks  int
}

func newFakeStore(t *testing.T, backend *fakeBackend) *Store {
	t.Helper()
	pool := sql.OpenDB(fakeConnector{backend: backend})
	t.Cleanup(func() {
		if err := pool.Close(); err != nil {
			t.Error(err)
		}
	})
	return NewStore(pool)
}

func (b *fakeBackend) record(query string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.statements = append(b.statements, query)
}

func (b *fakeBackend) counts() (commits, rollbacks int) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.commits, b.rollbacks
}

func (b *fakeBackend) ran(fragment string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	for _, statement := range b.statements {
		if strings.Contains(statement, fragment) {
			return true
		}
	}
	return false
}

// position returns the index of the first statement containing fragment, or -1.
func (b *fakeBackend) position(fragment string) int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return slices.IndexFunc(b.statements, func(statement string) bool { return strings.Contains(statement, fragment) })
}

type fakeConnector struct{ backend *fakeBackend }

func (c fakeConnector) Connect(context.Context) (driver.Conn, error) {
	return &fakeConn{backend: c.backend}, nil
}

func (c fakeConnector) Driver() driver.Driver { return fakeDriver{} }

type fakeDriver struct{}

func (fakeDriver) Open(string) (driver.Conn, error) {
	return nil, errors.New("fake driver opens only through its connector")
}

type fakeConn struct{ backend *fakeBackend }

var (
	_ driver.ConnBeginTx    = (*fakeConn)(nil)
	_ driver.ExecerContext  = (*fakeConn)(nil)
	_ driver.QueryerContext = (*fakeConn)(nil)
)

func (*fakeConn) Prepare(string) (driver.Stmt, error) {
	return nil, errors.New("fake driver does not prepare statements")
}

func (*fakeConn) Close() error { return nil }

func (*fakeConn) Begin() (driver.Tx, error) {
	return nil, errors.New("fake driver requires BeginTx")
}

func (c *fakeConn) BeginTx(_ context.Context, opts driver.TxOptions) (driver.Tx, error) {
	if c.backend.beginErr != nil {
		return nil, c.backend.beginErr
	}
	if sql.IsolationLevel(opts.Isolation) != sql.LevelReadCommitted {
		return nil, errors.New("unexpected isolation level")
	}
	return fakeTx{backend: c.backend}, nil
}

func (c *fakeConn) ExecContext(_ context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	c.backend.record(query)
	switch {
	case strings.Contains(query, "SET LOCAL ROLE"):
		return driver.RowsAffected(0), c.backend.roleErr
	case strings.Contains(query, "set_config"):
		return driver.RowsAffected(0), c.backend.claimsErr
	case strings.Contains(query, "pg_advisory_xact_lock"):
		return driver.RowsAffected(0), c.backend.lockErr
	}
	if c.backend.respond != nil && strings.HasPrefix(query, "INSERT") {
		return driver.RowsAffected(1), c.backend.respond(query, args).err
	}
	return nil, errors.New("unexpected exec: " + query)
}

func (c *fakeConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	c.backend.record(query)
	if strings.Contains(query, "current_user = 'authenticated'") {
		if c.backend.verifyErr != nil {
			return nil, c.backend.verifyErr
		}
		return &fakeRows{response: fakeResponse{columns: []string{"safe"}, rows: [][]driver.Value{{c.backend.safe}}}}, nil
	}
	if strings.HasPrefix(query, "SELECT count(*)") {
		return &fakeRows{response: fakeResponse{columns: []string{"count"}, rows: [][]driver.Value{{c.backend.monthRows}}}}, nil
	}
	if c.backend.respond == nil {
		return nil, errors.New("unexpected query: " + query)
	}
	response := c.backend.respond(query, args)
	if response.err != nil {
		return nil, response.err
	}
	return &fakeRows{response: response}, nil
}

type fakeTx struct{ backend *fakeBackend }

func (t fakeTx) Commit() error {
	t.backend.mu.Lock()
	defer t.backend.mu.Unlock()
	t.backend.commits++
	return nil
}

func (t fakeTx) Rollback() error {
	t.backend.mu.Lock()
	defer t.backend.mu.Unlock()
	t.backend.rollbacks++
	return nil
}

type fakeRows struct {
	response fakeResponse
	next     int
}

func (r *fakeRows) Columns() []string { return r.response.columns }

func (*fakeRows) Close() error { return nil }

func (r *fakeRows) Next(dest []driver.Value) error {
	if r.next >= len(r.response.rows) {
		if r.response.iterErr != nil {
			return r.response.iterErr
		}
		return io.EOF
	}
	copy(dest, r.response.rows[r.next])
	r.next++
	return nil
}

var transactionColumnNames = []string{"id", "kind", "description", "amount_cents", "occurred_on", "category_id"}

func transactionRows(items ...[]driver.Value) fakeResponse {
	return fakeResponse{columns: transactionColumnNames, rows: items}
}

func transactionRow(id, kind string, amount int64) []driver.Value {
	return []driver.Value{id, kind, "Fixture", amount, "2026-12-01", "food"}
}
