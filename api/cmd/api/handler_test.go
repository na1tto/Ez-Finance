package main

import (
	"bufio"
	"database/sql"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/server"
)

// fixtureHandler composes the real handler with a fixture Auth and a closed pool. It
// also returns the Auth origin.
func fixtureHandler(t *testing.T, hops int) (http.Handler, string) {
	t.Helper()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if _, err := io.WriteString(w, `{"id":"41992281-26da-4400-89cc-52117832c18e"}`); err != nil {
			t.Error("could not write fixture Auth response")
		}
	}))
	t.Cleanup(upstream.Close)
	sessions, err := auth.New(upstream.URL, "fixture", sessionVerificationTimeout)
	if err != nil {
		t.Fatal(err)
	}
	pool, err := sql.Open("postgres", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := pool.Close(); err != nil {
		t.Fatal(err)
	}
	limits := server.DefaultRateLimitConfig()
	limits.TrustedProxyHops = hops
	site := fstest.MapFS{"index.html": {Data: []byte("<!doctype html>")}}
	return newHandler(slog.New(slog.DiscardHandler), sessions, db.NewStore(pool), limits, site), upstream.URL
}

func TestHandlerWiresSecurityHeaders(t *testing.T) {
	handler, origin := fixtureHandler(t, 1)
	for target, policy := range map[string]string{
		"/":          "connect-src 'self' " + origin + ";",
		"/v1/health": "default-src 'none'",
	} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, target, nil)
		req.Header.Set("X-Forwarded-Proto", "https")
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != http.StatusOK || !strings.Contains(res.Header().Get("Content-Security-Policy"), policy) ||
			res.Header().Get("Strict-Transport-Security") != "max-age=31536000" {
			t.Errorf("%s: HTTP %d %v", target, res.Code, res.Header())
		}
	}
}

// TestSlowBodyReleasesTheConnection sends complete headers over real TCP and never
// the promised body: the server must answer or hang up within the read timeout.
func TestSlowBodyReleasesTheConnection(t *testing.T) {
	t.Parallel()
	listener, err := (&net.ListenConfig{}).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	handler, _ := fixtureHandler(t, 0)
	httpServer := newHTTPServer("", handler)
	go func() { _ = httpServer.Serve(listener) }()
	t.Cleanup(func() { _ = httpServer.Close() })

	for _, tc := range []struct {
		name, authorization, status string
	}{
		{name: "without session", status: " 401 "},
		{name: "with session", authorization: "Authorization: Bearer a.b.c\r\n", status: " 400 "},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			conn, err := (&net.Dialer{}).DialContext(t.Context(), "tcp", listener.Addr().String())
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = conn.Close() }()
			const limit = 7 * time.Second
			if err := conn.SetDeadline(time.Now().Add(limit)); err != nil {
				t.Fatal(err)
			}
			if _, err := io.WriteString(conn, "POST /v1/expenses HTTP/1.1\r\nHost: fixture\r\n"+
				tc.authorization+"Content-Length: 100\r\n\r\n"); err != nil {
				t.Fatal(err)
			}
			line, err := bufio.NewReader(conn).ReadString('\n')
			if err != nil || !strings.Contains(line, tc.status) {
				t.Fatalf("connection held for more than %s: %q, %v", limit, line, err)
			}
			// Nothing else may keep the socket open after the answer.
			if _, err := io.Copy(io.Discard, conn); err != nil {
				t.Fatalf("connection stayed open after the answer: %v", err)
			}
		})
	}
}

func TestHTTPServerLimits(t *testing.T) {
	got := newHTTPServer("127.0.0.1:0", http.NotFoundHandler())
	if got.ReadHeaderTimeout != 5*time.Second || got.ReadTimeout != 5*time.Second ||
		got.WriteTimeout != 15*time.Second || got.IdleTimeout != 60*time.Second || got.MaxHeaderBytes != 32<<10 {
		t.Fatalf("server limits differ from the operating contract: %+v", got)
	}
}
