package db

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const dsnSecret = "DO_NOT_LOG_FIXTURE"

// clearPGEnv isolates the case from the developer's own PostgreSQL variables.
func clearPGEnv(t *testing.T) {
	t.Helper()
	for _, entry := range os.Environ() {
		name, _, _ := strings.Cut(entry, "=")
		if strings.HasPrefix(name, "PG") || strings.HasPrefix(name, "SSLPG") {
			t.Setenv(name, "") // Restores the original value after the test.
			if err := os.Unsetenv(name); err != nil {
				t.Fatal(err)
			}
		}
	}
}

func TestOpenPoolRequiresVerifiedTLSOutsideLoopback(t *testing.T) {
	serviceFile := filepath.Join(t.TempDir(), "services")
	services := "[verified]\nhost=db.example.com\nsslmode=verify-full\n" +
		"[weaker]\nhost=db.example.com\nsslmode=require\n" +
		"[remote]\nhost=db.example.com\n"
	if err := os.WriteFile(serviceFile, []byte(services), 0o600); err != nil {
		t.Fatal(err)
	}
	const remote = "postgres://user:" + dsnSecret + "@db.example.com:5432/postgres"
	const local = "postgres://user@127.0.0.1:5432/postgres"
	for _, tc := range []struct {
		name, dsn string
		env       map[string]string
		ok        bool
	}{
		// Loopback stays free for local development.
		{name: "loopback IPv4 without TLS", dsn: local + "?sslmode=disable", ok: true},
		{name: "loopback range", dsn: "postgres://user@127.8.9.10/postgres?sslmode=disable", ok: true},
		{name: "loopback IPv6", dsn: "postgres://user@[::1]:5432/postgres?sslmode=disable", ok: true},
		{name: "localhost", dsn: "host=LOCALHOST user=u sslmode=disable", ok: true},
		{name: "default host", dsn: "user=u sslmode=disable", ok: true},
		{name: "every host is loopback", dsn: "host=127.0.0.1,localhost user=u sslmode=disable", ok: true},
		{name: "loopback hostaddr", dsn: "host=db.example.com hostaddr=127.0.0.1 user=u sslmode=disable", ok: true},

		// Explicit verification.
		{name: "URI verified", dsn: remote + "?sslmode=verify-full", ok: true},
		{name: "URI verified with CA", dsn: remote + "?sslmode=verify-full&sslrootcert=/app/certs/supabase-ca.crt", ok: true},
		{name: "postgresql scheme", dsn: "postgresql://u@db.example.com/postgres?sslmode=verify-full", ok: true},
		{name: "key value verified", dsn: "host=db.example.com user=u sslmode='verify-full'", ok: true},
		{name: "key value spaced", dsn: "host = db.example.com user = u sslmode = verify-full", ok: true},
		{name: "several hosts verified", dsn: "host=a.example.com,b.example.com user=u sslmode=verify-full", ok: true},
		{name: "last key value wins verified", dsn: "sslmode=disable host=db.example.com user=u sslmode=verify-full", ok: true},

		// Weaker or missing modes.
		{name: "URI without mode", dsn: remote},
		{name: "URI empty mode", dsn: remote + "?sslmode="},
		{name: "require", dsn: remote + "?sslmode=require"},
		{name: "verify-ca", dsn: remote + "?sslmode=verify-ca"},
		{name: "prefer", dsn: remote + "?sslmode=prefer"},
		{name: "disable", dsn: remote + "?sslmode=disable"},
		{name: "unknown mode", dsn: remote + "?sslmode=" + dsnSecret},
		{name: "key value without mode", dsn: "host=db.example.com user=u password=" + dsnSecret},
		{name: "last key value wins weaker", dsn: "host=db.example.com user=u sslmode=verify-full sslmode=require"},
		{name: "first URI value wins weaker", dsn: remote + "?sslmode=require&sslmode=verify-full"},
		{name: "mode inside a quoted value", dsn: "host=db.example.com user=u application_name='sslmode=verify-full'"},
		{name: "setting smuggled in a URI key", dsn: remote + "?sslmode=verify-full&z%3D1%20sslmode=require"},
		{name: "sslrootcert=system is not explicit", dsn: "host=db.example.com user=u sslrootcert=system"},

		// Other ways to name a remote server.
		{name: "URI host parameter", dsn: local + "?sslmode=disable&host=db.example.com"},
		{name: "second host is remote", dsn: "host=127.0.0.1,db.example.com user=u sslmode=disable"},
		{name: "remote hostaddr", dsn: "host=localhost hostaddr=203.0.113.7 user=u sslmode=disable"},
		{name: "second hostaddr is remote", dsn: "hostaddr=127.0.0.1,203.0.113.7 user=u sslmode=disable"},
		{name: "loopback lookalike", dsn: "host=localhost.example.com user=u sslmode=disable"},
		{name: "unspecified address", dsn: "host=0.0.0.0 user=u sslmode=disable"},
		{name: "empty host", dsn: "host='' user=u sslmode=disable"},
		{name: "abstract Unix socket", dsn: "host=@socket user=u sslmode=verify-full"},
		// lib/pq turns TLS off for every host when the first one is a socket.
		{name: "Unix socket before a remote host", dsn: "host=@socket,db.example.com user=u sslmode=verify-full"},

		// The environment and service files may not weaken nor satisfy the rule.
		{name: "PGSSLMODE is not explicit", dsn: remote, env: map[string]string{"PGSSLMODE": "verify-full"}},
		{name: "PGSSLMODE is not explicit in key value", dsn: "host=db.example.com user=u", env: map[string]string{"PGSSLMODE": "verify-full"}},
		{name: "PGSSLMODE does not weaken", dsn: remote + "?sslmode=verify-full", env: map[string]string{"PGSSLMODE": "disable"}, ok: true},
		{name: "PGSSLROOTCERT=system is not explicit", dsn: remote, env: map[string]string{"PGSSLROOTCERT": "system"}},
		{name: "PGHOST remote", dsn: "user=u sslmode=disable", env: map[string]string{"PGHOST": "db.example.com"}},
		{name: "PGHOST remote verified", dsn: "user=u sslmode=verify-full", env: map[string]string{"PGHOST": "db.example.com"}, ok: true},
		{name: "PGHOST list survives a DSN host", dsn: "host=127.0.0.1 user=u sslmode=disable", env: map[string]string{"PGHOST": "127.0.0.1,db.example.com"}},
		{name: "PGHOSTADDR redirects localhost", dsn: "host=localhost user=u sslmode=disable", env: map[string]string{"PGHOSTADDR": "203.0.113.7"}},
		{name: "PGSERVICE redirects", dsn: local + "?sslmode=disable", env: map[string]string{"PGSERVICE": "remote", "PGSERVICEFILE": serviceFile}},
		{name: "service weakens", dsn: remote + "?sslmode=verify-full", env: map[string]string{"PGSERVICE": "weaker", "PGSERVICEFILE": serviceFile}},
		{name: "service is not explicit", dsn: "user=u service=verified", env: map[string]string{"PGSERVICEFILE": serviceFile}},
		{name: "service is not the DSN", dsn: "user=u sslmode=verify-full service=remote", env: map[string]string{"PGSERVICEFILE": serviceFile}},

		{name: "malformed URI", dsn: "postgres://user:" + dsnSecret + "@db.example.com:port/postgres"},
		{name: "malformed key value", dsn: dsnSecret},
	} {
		t.Run(tc.name, func(t *testing.T) {
			clearPGEnv(t)
			for name, value := range tc.env {
				t.Setenv(name, value)
			}
			pool, err := OpenPool(tc.dsn, 1, 1, time.Minute)
			if pool != nil {
				t.Cleanup(func() { _ = pool.Close() })
			}
			if (err == nil) != tc.ok {
				t.Fatalf("OpenPool() error = %v, want accepted=%t", err, tc.ok)
			}
			if err != nil && !errors.Is(err, ErrUnverifiedTLS) && !errors.Is(err, errInvalidDSN) {
				t.Fatalf("OpenPool() error = %v, want one of the fixed errors", err)
			}
		})
	}
}
