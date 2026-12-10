package httpapi

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/finance"
)

func TestGetMonthContract(t *testing.T) {
	t.Parallel()
	const subject = "94151700-0000-4000-8000-000000000001"
	const invalid = `{"code":"invalid_input"}`
	const unavailable = `{"code":"unavailable"}`
	const empty = `,"items":[],"totals":{"incomeCents":0,"expenseCents":0,"balanceCents":0}}`
	cases := []struct {
		name, query          string
		sessionErr, queryErr error
		filter               finance.MonthFilter
		status               int
		body                 string
	}{
		{name: "invalid session", query: "month=2000-01", sessionErr: auth.ErrInvalidSession,
			status: 401, body: `{"code":"invalid_session"}`},
		{name: "auth unavailable", query: "month=2000-01", sessionErr: auth.ErrUnavailable,
			status: 503, body: unavailable},
		{name: "query unavailable", query: "month=2000-01", filter: finance.MonthFilter{Month: "2000-01"},
			queryErr: errors.New("private database details"), status: 503, body: unavailable},
		{name: "missing month", status: 400, body: invalid},
		{name: "zero year", query: "month=0000-12", status: 400, body: invalid},
		{name: "year too large", query: "month=10000-01", status: 400, body: invalid},
		{name: "bad month", query: "month=2026-13", status: 400, body: invalid},
		{name: "not zero padded", query: "month=2026-1", status: 400, body: invalid},
		{name: "duplicate month", query: "month=2026-01&month=2026-02", status: 400, body: invalid},
		{name: "malformed escape", query: "month=2026-01&categoryId=%GG", status: 400, body: invalid},
		{name: "unknown category", query: "month=2026-01&categoryId=unknown", status: 400, body: invalid},
		{name: "empty category", query: "month=2026-01&categoryId=", status: 400, body: invalid},
		{name: "duplicate category", query: "month=2026-01&categoryId=expense-food&categoryId=expense-food",
			status: 400, body: invalid},
		{name: "minimum month", query: "month=0001-01", filter: finance.MonthFilter{Month: "0001-01"},
			status: 200, body: `{"month":"0001-01"` + empty},
		{name: "unknown parameters ignored", query: "month=0001-01&unknown=1", filter: finance.MonthFilter{Month: "0001-01"},
			status: 200, body: `{"month":"0001-01"` + empty},
		{name: "maximum month with category", query: "month=9999-12&categoryId=income-other",
			filter: finance.MonthFilter{Month: "9999-12", CategoryID: "income-other"},
			status: 200, body: `{"month":"9999-12"` + empty},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var verified, queried bool
			app := New(Dependencies{
				Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
				VerifySession: func(_ context.Context, values []string) (string, error) {
					verified = true
					if len(values) != 1 || values[0] != "Bearer fixture" {
						t.Errorf("verifier received Authorization %q", values)
					}
					return subject, tc.sessionErr
				},
				GetMonth: func(ctx context.Context, gotSubject string, filter finance.MonthFilter) (finance.Month, error) {
					queried = true
					if gotSubject != subject || filter != tc.filter {
						t.Errorf("query got subject %q and filter %+v; want %q and %+v",
							gotSubject, filter, subject, tc.filter)
					}
					if _, ok := ctx.Deadline(); !ok {
						t.Error("query context lacks a deadline")
					}
					return finance.Month{Month: filter.Month}, tc.queryErr
				},
			})
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/monthly?"+tc.query, nil)
			req.Header.Set("Authorization", "Bearer fixture")
			res := httptest.NewRecorder()
			app.Routes().ServeHTTP(res, req)
			if !verified || queried != (tc.filter.Month != "") {
				t.Errorf("verifier called=%t, query called=%t", verified, queried)
			}
			if res.Code != tc.status || res.Body.String() != tc.body+"\n" {
				t.Errorf("got HTTP %d %s; want %d %s", res.Code, res.Body, tc.status, tc.body)
			}
			if res.Header().Get("Content-Type") != wantJSONContentType || res.Header().Get("Cache-Control") != wantNoStore {
				t.Errorf("unexpected response headers: %v", res.Header())
			}
			if tc.status == http.StatusUnauthorized && res.Header().Get("WWW-Authenticate") != wantBearerChallenge {
				t.Error("missing Bearer challenge")
			}
		})
	}
}
