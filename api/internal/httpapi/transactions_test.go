package httpapi

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"ez-finance/api/internal/auth"
)

const transactionPath = "/v1/transactions/41992281-26da-4400-89cc-52117832c18e"

func TestTransactionRoutesRequireSessionBeforeInput(t *testing.T) {
	t.Parallel()
	app := New(Dependencies{
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		VerifySession: func(context.Context, []string) (string, error) { return "", auth.ErrInvalidSession },
	})
	routes := []struct{ method, path string }{
		{method: http.MethodGet, path: "/v1/budgets"},
		{method: http.MethodPut, path: "/v1/budgets/expense-food"},
		{method: http.MethodDelete, path: "/v1/budgets/expense-food"},
		{method: http.MethodPost, path: "/v1/incomes"},
		{method: http.MethodGet, path: transactionPath},
		{method: http.MethodPut, path: transactionPath},
		{method: http.MethodDelete, path: transactionPath},
	}
	for _, route := range routes {
		t.Run(route.method+" "+route.path, func(t *testing.T) {
			t.Parallel()
			req := httptest.NewRequestWithContext(t.Context(), route.method, route.path, nil)
			req.Header.Set("X-Operation-Id", "malformed")
			res := httptest.NewRecorder()
			app.Routes().ServeHTTP(res, req)
			if res.Code != 401 || res.Body.String() != "{\"code\":\"invalid_session\"}\n" ||
				res.Header().Get("WWW-Authenticate") != wantBearerChallenge {
				t.Fatalf("expected session challenge, got HTTP %d %s", res.Code, res.Body)
			}
		})
	}
}
