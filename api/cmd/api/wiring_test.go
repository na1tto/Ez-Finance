package main

import (
	"database/sql"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"ez-finance/api/internal/db"
)

func TestBootstrapTimeouts(t *testing.T) {
	if sessionVerificationTimeout != 2*time.Second || readHeaderTimeout != 5*time.Second || writeTimeout != 10*time.Second || idleTimeout != 60*time.Second || shutdownTimeout != 5*time.Second {
		t.Fatal("bootstrap timeouts differ from the operating contract")
	}
}

func TestConfiguredComposition(t *testing.T) {
	const id = "41992281-26da-4400-89cc-52117832c18e"
	const path = "/v1/transactions/" + id
	const expense = `{"id":"` + id + `","description":"fixture","occurredOn":"2000-01-01","amountCents":1,"categoryId":"expense-food"}`
	const fields = `"kind":"income","description":"fixture","occurredOn":"2000-01-01","amountCents":1,"categoryId":"income-salary"`
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/auth/v1/user" || r.Header.Get("Authorization") != "Bearer abc.def.ghi" {
			t.Error("unexpected Auth request")
		}
		io.WriteString(w, `{"id":"`+id+`"}`)
	}))
	defer upstream.Close()
	t.Setenv("SUPABASE_URL", upstream.URL)
	t.Setenv("SUPABASE_PUBLIC_KEY", "fixture")
	sessions, err := loadSessionVerifier()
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
	handler := apiRoutes(slog.New(slog.NewTextHandler(io.Discard, nil)), sessions, db.NewStore(pool))
	// Every operation reaches the closed pool except receipt lookup, which is process-local.
	for _, tc := range []struct {
		method, path, body, op string
		status                 int
	}{
		{"POST", "/v1/expenses", expense, "", 503}, {"POST", "/v1/incomes", `{"id":"` + id + `",` + fields + `}`, "", 503},
		{"GET", "/v1/monthly?month=2000-01", "", "", 503}, {"GET", path, "", "", 503},
		{"GET", path, "", id, 404}, {"PUT", path, `{` + fields + `}`, id, 503},
		{"DELETE", path, "", "569f0829-97da-4ada-863a-49acc091a8cc", 503},
	} {
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
		req.Header.Set("Authorization", "Bearer abc.def.ghi")
		if tc.op != "" {
			req.Header.Set("X-Operation-Id", tc.op)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != tc.status {
			t.Errorf("%s %s (op %q): HTTP %d %s; want %d", tc.method, tc.path, tc.op, w.Code, w.Body, tc.status)
		}
	}
}

func TestDegradedComposition(t *testing.T) {
	for _, key := range []string{"SUPABASE_URL", "SUPABASE_PUBLIC_KEY"} {
		t.Setenv(key, "")
		if err := os.Unsetenv(key); err != nil {
			t.Fatal(err)
		}
	}
	sessions, err := loadSessionVerifier()
	if err != nil || sessions != nil {
		t.Fatalf("degraded config: verifier=%v err=%v", sessions, err)
	}
	// A closed pool makes readiness fail without dialing PostgreSQL.
	pool, err := sql.Open("postgres", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := pool.Close(); err != nil {
		t.Fatal(err)
	}
	store := db.NewStore(pool)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	deps := reflect.ValueOf(apiDependencies(logger, sessions, store))
	for i := range deps.NumField() {
		if deps.Field(i).IsZero() {
			t.Errorf("bootstrap omitted %s", deps.Type().Field(i).Name)
		}
	}
	handler := apiRoutes(logger, sessions, store)
	for _, tc := range []struct {
		method, path string
		publicStatus int
	}{
		{"GET", "/v1/health", 200}, {"GET", "/v1/ready", 503},
		{"GET", "/v1/monthly", 0}, {"POST", "/v1/expenses", 0}, {"POST", "/v1/incomes", 0},
		{"GET", "/v1/transactions/invalid", 0}, {"PUT", "/v1/transactions/invalid", 0}, {"DELETE", "/v1/transactions/invalid", 0},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			for _, headers := range [][]string{nil, {"Bearer abc.def.ghi"}, {"Bearer abc.def.ghi", "Bearer abc.def.ghi"}} {
				req := httptest.NewRequest(tc.method, tc.path, nil)
				for _, value := range headers {
					req.Header.Add("Authorization", value)
				}
				w := httptest.NewRecorder()
				handler.ServeHTTP(w, req)
				want, challenge := tc.publicStatus, ""
				if want == 0 {
					if len(headers) == 1 {
						want = 503
					} else {
						want = 401
						challenge = "Bearer"
					}
				}
				if w.Code != want || w.Header().Get("WWW-Authenticate") != challenge {
					t.Errorf("%d auth values: HTTP %d challenge %q; want %d %q", len(headers), w.Code, w.Header().Get("WWW-Authenticate"), want, challenge)
				}
			}
		})
	}
}
