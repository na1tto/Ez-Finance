package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	_ "time/tzdata"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/finance"
)

const wantJSONContentType = "application/json"
const wantBearerChallenge = "Bearer"

const wantNoStore = "no-store"

// a.b.c is a deliberately unsigned synthetic Auth fixture.
const validBearerFixture = "Bearer a.b.c"

const expenseJSON = `{"id":"41992281-26da-4400-89cc-52117832c18e","description":"Almoço","amountCents":1,` +
	`"occurredOn":"2000-01-01","categoryId":"expense-food"}`

func TestCreateExpenseContract(t *testing.T) {
	t.Parallel()
	const subject = "94151700-0000-4000-8000-000000000001"
	for _, tc := range []struct {
		name       string
		body       string
		sessionErr error
		storeErr   error
		created    bool
		status     int
		wantCode   string
	}{
		{name: "auth before invalid input", body: `{}`, sessionErr: auth.ErrInvalidSession, status: 401, wantCode: "invalid_session"},
		{name: "invalid input before store", body: `{}`, status: 400, wantCode: "invalid_input"},
		{name: "created", body: expenseJSON, created: true, status: 201},
		{name: "replayed", body: expenseJSON, status: 200},
		{name: "month full", body: expenseJSON, storeErr: fmt.Errorf("creating: %w", finance.ErrMonthFull), status: 400, wantCode: "invalid_input"},
		{name: "conflict", body: expenseJSON, storeErr: finance.ErrCreateConflict, status: 409, wantCode: "conflict"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var verified, stored bool
			app := New(Dependencies{
				Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
				VerifySession: func(context.Context, []string) (string, error) {
					verified = true
					return subject, tc.sessionErr
				},
				CreateExpense: func(ctx context.Context, owner string, in finance.Transaction) (finance.Transaction, bool, error) {
					stored = true
					if !verified || owner != subject || in.Kind != finance.ExpenseKind || in.Description != "Almoço" || in.AmountCents != 1 {
						t.Error("store did not receive the verified owner and normalized intent")
					}
					if _, ok := ctx.Deadline(); !ok {
						t.Error("store context lacks a deadline")
					}
					return in, tc.created, tc.storeErr
				},
			})
			req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/v1/expenses", strings.NewReader(tc.body))
			res := httptest.NewRecorder()
			app.Routes().ServeHTTP(res, req)
			if !verified || stored != (tc.sessionErr == nil && tc.body != `{}`) {
				t.Errorf("verifier called=%t, store called=%t", verified, stored)
			}
			want := strings.TrimSuffix(expenseJSON, "}") + `,"kind":"expense"}`
			if tc.wantCode != "" {
				want = `{"code":"` + tc.wantCode + `"}`
			}
			if res.Code != tc.status || res.Body.String() != want+"\n" {
				t.Fatalf("got HTTP %d %s, want HTTP %d %s", res.Code, res.Body, tc.status, want)
			}
			if tc.status == 401 && res.Header().Get("WWW-Authenticate") != wantBearerChallenge {
				t.Error("missing Bearer challenge")
			}
		})
	}
}

func TestExpenseInput(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, time.November, 13, 2, 59, 0, 0, time.UTC)
	for _, tc := range []struct {
		name  string
		from  string
		to    string
		valid bool
	}{
		{name: "minimum cents", valid: true},
		{name: "maximum cents", from: `"amountCents":1`, to: `"amountCents":99999999`, valid: true},
		{name: "zero cents", from: `"amountCents":1`, to: `"amountCents":0`},
		{name: "fractional cents", from: `"amountCents":1`, to: `"amountCents":1.5`},
		{name: "over maximum", from: `"amountCents":1`, to: `"amountCents":100000000`},
		{name: "today in SP", from: `2000-01-01`, to: `2026-11-12`, valid: true},
		{name: "tomorrow in SP", from: `2000-01-01`, to: `2026-11-13`},
		{name: "invalid leap day", from: `2000-01-01`, to: `1900-02-29`},
		{name: "valid leap day", from: `2000-01-01`, to: `2000-02-29`, valid: true},
		{name: "year zero", from: `2000-01-01`, to: `0000-01-01`},
		{name: "year one", from: `2000-01-01`, to: `0001-01-01`, valid: true},
		{name: "income category", from: `expense-food`, to: `income-salary`},
		{name: "unknown category", from: `expense-food`, to: `expense-unknown`},
		{name: "explicit kind is forbidden", from: `}`, to: `,"kind":"expense"}`},
		{name: "case-mismatched field", from: `amountCents`, to: `AmountCents`},
		{name: "multiple JSON values", from: `}`, to: `}{}`},
		{name: "duplicate field", from: `"amountCents":1`, to: `"amountCents":0,"amountCents":1`},
		{name: "invalid UUID", from: `41992281-26da-4400-89cc-52117832c18e`, to: `1234`},
		{name: "ECMAScript trim", from: `Almoço`, to: `\uFEFF\u00a0Almoço\u2028`, valid: true},
		{name: "blank with BOM", from: `Almoço`, to: `\uFEFF\u00a0`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			body := expenseJSON
			if tc.from != "" {
				body = strings.Replace(body, tc.from, tc.to, 1)
			}
			in, err := decodeCreate(strings.NewReader(body), finance.ExpenseKind, now)
			if (err == nil) != tc.valid {
				t.Fatalf("valid=%t, got %v", tc.valid, err)
			}
			if tc.valid && in.Description != "Almoço" {
				t.Fatalf("unexpected normalization: %q", in.Description)
			}
		})
	}
}

func TestCreateExpenseErrors(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name     string
		token    string
		upstream int
		body     string
		status   int
		code     string
	}{
		{name: "missing session", body: expenseJSON, status: 401, code: "invalid_session"},
		{name: "malformed session", token: "Bearer bad", body: expenseJSON, status: 401, code: "invalid_session"},
		{name: "rejected session", token: validBearerFixture, upstream: 403, body: expenseJSON, status: 401, code: "invalid_session"},
		{name: "auth unavailable", token: validBearerFixture, upstream: 502, body: expenseJSON, status: 503, code: "unavailable"},
		{name: "no auth configured", token: validBearerFixture, body: expenseJSON, status: 503, code: "unavailable"},
		{name: "invalid input", token: validBearerFixture, upstream: 200, body: `{}`, status: 400, code: "invalid_input"},
		{name: "caller supplied owner", token: validBearerFixture, upstream: 200, status: 400, code: "invalid_input",
			body: strings.TrimSuffix(expenseJSON, "}") + `,"userId":"41992281-26da-4400-89cc-52117832c18e"}`},
		{name: "DB unavailable", token: validBearerFixture, upstream: 200, body: expenseJSON, status: 503, code: "unavailable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var sessions *auth.Verifier
			if tc.upstream != 0 {
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
					w.WriteHeader(tc.upstream)
					if _, err := fmt.Fprint(w, `{"id":"73aa2281-26da-4400-89cc-52117832c18e"}`); err != nil {
						t.Error("could not write fixture Auth response")
					}
				}))
				t.Cleanup(server.Close)
				var err error
				sessions, err = auth.New(server.URL, "example-public-key", time.Second)
				if err != nil {
					t.Fatal(err)
				}
			}
			app := New(Dependencies{
				Logger:        slog.New(slog.NewJSONHandler(io.Discard, nil)),
				VerifySession: sessions.Verify,
				CreateExpense: func(context.Context, string, finance.Transaction) (finance.Transaction, bool, error) {
					return finance.Transaction{}, false, errors.New("fixture store unavailable")
				},
			})
			req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/v1/expenses", strings.NewReader(tc.body))
			req.Header.Set("Content-Type", wantJSONContentType)
			if tc.token != "" {
				req.Header.Set("Authorization", tc.token)
			}
			res := httptest.NewRecorder()
			app.Routes().ServeHTTP(res, req)
			var body map[string]string
			err := json.Unmarshal(res.Body.Bytes(), &body)
			if res.Code != tc.status || err != nil || len(body) != 1 || body["code"] != tc.code {
				t.Fatalf("got HTTP %d %q; want HTTP %d code %q", res.Code, res.Body.String(), tc.status, tc.code)
			}
			if res.Header().Get("Content-Type") != wantJSONContentType || res.Header().Get("Cache-Control") != wantNoStore {
				t.Fatal("expected JSON without cache")
			}
		})
	}
}
