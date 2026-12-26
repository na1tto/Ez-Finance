package server

import (
	"database/sql"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/finance"
)

func TestConfiguredComposition(t *testing.T) {
	const id = "41992281-26da-4400-89cc-52117832c18e"
	const path = "/v1/transactions/" + id
	const expense = `{"id":"` + id + `","description":"fixture","occurredOn":"2000-01-01","amountCents":1,"categoryId":"expense-food"}`
	const fields = `"kind":"income","description":"fixture","occurredOn":"2000-01-01","amountCents":1,"categoryId":"income-salary"`
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/auth/v1/user" || r.Header.Get("Authorization") != "Bearer abc.def.ghi" {
			t.Error("unexpected Auth request")
		}
		if _, err := io.WriteString(w, `{"id":"`+id+`"}`); err != nil {
			t.Error("could not write fixture Auth response")
		}
	}))
	defer upstream.Close()
	sessions, err := auth.New(upstream.URL, "fixture", 2*time.Second)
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
	handler := Routes(slog.New(slog.NewTextHandler(io.Discard, nil)), sessions, db.NewStore(pool))
	month, err := finance.CurrentMonth(time.Now())
	if err != nil {
		t.Fatal(err)
	}
	// Every operation reaches the closed pool except receipt lookup, which is process-local.
	for _, tc := range []struct {
		method, path, body, op string
		status                 int
	}{
		{"POST", "/v1/expenses", expense, "", 503}, {"POST", "/v1/incomes", `{"id":"` + id + `",` + fields + `}`, "", 503},
		{"GET", "/v1/monthly?month=2000-01", "", "", 503}, {"GET", path, "", "", 503},
		{"GET", "/v1/budgets?month=2000-01", "", "", 503},
		{"PUT", "/v1/budgets/expense-food", `{"month":"` + month + `","limitCents":1}`, "", 503},
		{"DELETE", "/v1/budgets/expense-food?month=" + month, "", "", 503},
		{"GET", path, "", id, 404}, {"PUT", path, `{` + fields + `}`, id, 503},
		{"DELETE", path, "", "569f0829-97da-4ada-863a-49acc091a8cc", 503},
	} {
		req := httptest.NewRequestWithContext(t.Context(), tc.method, tc.path, strings.NewReader(tc.body))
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
	deps := reflect.ValueOf(Dependencies(logger, nil, store))
	for i := range deps.NumField() {
		if deps.Field(i).IsZero() {
			t.Errorf("bootstrap omitted %s", deps.Type().Field(i).Name)
		}
	}
	handler := Routes(logger, nil, store)
	for _, tc := range []struct {
		method, path string
		publicStatus int
	}{
		{"GET", "/v1/health", 200}, {"GET", "/v1/ready", 503},
		{"GET", "/v1/monthly", 0}, {"POST", "/v1/expenses", 0}, {"POST", "/v1/incomes", 0},
		{"GET", "/v1/budgets", 0}, {"PUT", "/v1/budgets/invalid", 0}, {"DELETE", "/v1/budgets/invalid", 0},
		{"GET", "/v1/transactions/invalid", 0}, {"PUT", "/v1/transactions/invalid", 0}, {"DELETE", "/v1/transactions/invalid", 0},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			for _, headers := range [][]string{nil, {"Bearer abc.def.ghi"}, {"Bearer abc.def.ghi", "Bearer abc.def.ghi"}} {
				req := httptest.NewRequestWithContext(t.Context(), tc.method, tc.path, nil)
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
