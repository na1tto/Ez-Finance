package httpapi

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/finance"
)

const budgetPath = "/v1/budgets/expense-food"

func currentMonth(t *testing.T) string {
	t.Helper()
	month, err := finance.CurrentMonth(time.Now())
	if err != nil {
		t.Fatal(err)
	}
	return month
}

// budgetCalls records what reached the store.
type budgetCalls struct {
	subjects []string
	reads    []string
	changes  []finance.BudgetChange
}

func budgetApp(calls *budgetCalls, limits []finance.BudgetLimit, storeErr error) *Handler {
	return New(Dependencies{
		Logger:        slog.New(slog.DiscardHandler),
		VerifySession: func(context.Context, []string) (string, error) { return limitSubject, nil },
		GetBudget: func(ctx context.Context, subject, month string) (finance.Budget, error) {
			if _, ok := ctx.Deadline(); !ok {
				return finance.Budget{}, errors.New("no deadline")
			}
			calls.subjects = append(calls.subjects, subject)
			calls.reads = append(calls.reads, month)
			return finance.Budget{Month: month, Limits: limits}, storeErr
		},
		SetBudgetLimit: func(ctx context.Context, subject string, change finance.BudgetChange) error {
			if _, ok := ctx.Deadline(); !ok {
				return errors.New("no deadline")
			}
			calls.subjects = append(calls.subjects, subject)
			calls.changes = append(calls.changes, change)
			return storeErr
		},
	})
}

func serveBudget(t *testing.T, h *Handler, method, target, body string) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	h.Routes().ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), method, target, strings.NewReader(body)))
	return w
}

func budgetBody(month, limit string) string {
	return `{"month":"` + month + `","limitCents":` + limit + `}`
}

func TestBudgetRoutesSucceed(t *testing.T) {
	t.Parallel()
	month := currentMonth(t)
	limits := []finance.BudgetLimit{{CategoryID: "expense-food", LimitCents: 80000}}
	for _, tc := range []struct {
		name, method, target, body, want string
		limits                           []finance.BudgetLimit
		change                           *int64
	}{
		{name: "read", method: http.MethodGet, target: "/v1/budgets?month=2000-01", limits: limits,
			want: `{"month":"2000-01","limits":[{"categoryId":"expense-food","limitCents":80000}]}`},
		{name: "read empty", method: http.MethodGet, target: "/v1/budgets?month=9999-12",
			want: `{"month":"9999-12","limits":[]}`},
		{name: "set minimum", method: http.MethodPut, target: budgetPath, body: budgetBody(month, "1"),
			change: new(int64(1)), want: `{"month":"` + month + `","categoryId":"expense-food","limitCents":1}`},
		{name: "set maximum", method: http.MethodPut, target: budgetPath, body: budgetBody(month, "99999999"),
			change: new(int64(99999999)), want: `{"month":"` + month + `","categoryId":"expense-food","limitCents":99999999}`},
		{name: "remove", method: http.MethodDelete, target: budgetPath + "?month=" + month,
			want: `{"month":"` + month + `","categoryId":"expense-food","limitCents":null}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			calls := &budgetCalls{}
			w := serveBudget(t, budgetApp(calls, tc.limits, nil), tc.method, tc.target, tc.body)
			if w.Code != 200 || w.Body.String() != tc.want+"\n" || w.Header().Get("Cache-Control") != wantNoStore {
				t.Fatalf("HTTP %d %s, want %s", w.Code, w.Body, tc.want)
			}
			if !slices.Equal(calls.subjects, []string{limitSubject}) {
				t.Fatalf("store subjects = %v, want the session subject", calls.subjects)
			}
			if tc.method == http.MethodGet {
				return
			}
			got := calls.changes[0]
			if got.Month != month || got.CategoryID != "expense-food" ||
				(got.LimitCents == nil) != (tc.change == nil) || (tc.change != nil && *got.LimitCents != *tc.change) {
				t.Fatalf("stored change = %+v", got)
			}
		})
	}
}

func TestBudgetRoutesRejectBeforeTheStore(t *testing.T) {
	t.Parallel()
	month := currentMonth(t)
	type request struct{ name, method, target, body string }
	invalid := []request{
		{"read without month", http.MethodGet, "/v1/budgets", ""},
		{"read empty month", http.MethodGet, "/v1/budgets?month=", ""},
		{"read repeated month", http.MethodGet, "/v1/budgets?month=2000-01&month=2000-01", ""},
		{"read bad month", http.MethodGet, "/v1/budgets?month=2000-13", ""},
		{"read year zero", http.MethodGet, "/v1/budgets?month=0000-01", ""},
		{"read bad query", http.MethodGet, "/v1/budgets?month=%zz", ""},
		{"set zero", http.MethodPut, budgetPath, budgetBody(month, "0")},
		{"set above maximum", http.MethodPut, budgetPath, budgetBody(month, "100000000")},
		{"set fraction", http.MethodPut, budgetPath, budgetBody(month, "1.5")},
		{"set null", http.MethodPut, budgetPath, budgetBody(month, "null")},
		{"set text", http.MethodPut, budgetPath, budgetBody(month, `"1"`)},
		{"set without limit", http.MethodPut, budgetPath, `{"month":"` + month + `"}`},
		{"set without month", http.MethodPut, budgetPath, `{"limitCents":1}`},
		{"set bad month", http.MethodPut, budgetPath, budgetBody("2000-1", "1")},
		{"set with owner", http.MethodPut, budgetPath, `{"month":"` + month + `","limitCents":1,"userId":"x"}`},
		{"set duplicate member", http.MethodPut, budgetPath, `{"month":"` + month + `","limitCents":1,"limitCents":2}`},
		{"set income category", http.MethodPut, "/v1/budgets/income-salary", budgetBody(month, "1")},
		{"set unknown category", http.MethodPut, "/v1/budgets/food", budgetBody(month, "1")},
		{"remove without month", http.MethodDelete, budgetPath, ""},
		{"remove repeated month", http.MethodDelete, budgetPath + "?month=" + month + "&month=" + month, ""},
		{"remove bad month", http.MethodDelete, budgetPath + "?month=2000-00", ""},
		{"remove income category", http.MethodDelete, "/v1/budgets/income-salary?month=" + month, ""},
		{"remove unknown category", http.MethodDelete, "/v1/budgets/food?month=" + month, ""},
	}
	closed := []request{
		{"set past month", http.MethodPut, budgetPath, budgetBody("2000-01", "1")},
		{"set future month", http.MethodPut, budgetPath, budgetBody("9999-12", "1")},
		{"remove past month", http.MethodDelete, budgetPath + "?month=2000-01", ""},
		{"remove future month", http.MethodDelete, budgetPath + "?month=9999-12", ""},
	}
	for _, group := range []struct {
		status   int
		code     string
		requests []request
	}{{400, "invalid_input", invalid}, {409, "conflict", closed}} {
		for _, tc := range group.requests {
			t.Run(tc.name, func(t *testing.T) {
				t.Parallel()
				calls := &budgetCalls{}
				w := serveBudget(t, budgetApp(calls, nil, nil), tc.method, tc.target, tc.body)
				if w.Code != group.status || w.Body.String() != `{"code":"`+group.code+`"}`+"\n" || len(calls.subjects) != 0 {
					t.Fatalf("HTTP %d %s, store calls %d; want %d %s before the store",
						w.Code, w.Body, len(calls.subjects), group.status, group.code)
				}
			})
		}
	}
}

func TestBudgetRoutesSessionStoreAndRateFailures(t *testing.T) {
	t.Parallel()
	month := currentMonth(t)
	routes := []struct{ method, target, body string }{
		{http.MethodGet, "/v1/budgets?month=2000-01", ""},
		{http.MethodPut, budgetPath, budgetBody(month, "1")},
		{http.MethodDelete, budgetPath + "?month=" + month, ""},
	}
	for _, route := range routes {
		t.Run(route.method, func(t *testing.T) {
			t.Parallel()
			// Invalid input still answers 401: the session comes first.
			anonymous := New(Dependencies{
				Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
				VerifySession: func(context.Context, []string) (string, error) { return "", auth.ErrInvalidSession },
			})
			w := serveBudget(t, anonymous, route.method, "/v1/budgets/income-salary", "{")
			if route.method == http.MethodGet {
				w = serveBudget(t, anonymous, route.method, "/v1/budgets", "")
			}
			if w.Code != 401 || w.Body.String() != `{"code":"invalid_session"}`+"\n" ||
				w.Header().Get("WWW-Authenticate") != wantBearerChallenge {
				t.Fatalf("expected session challenge, got HTTP %d %s", w.Code, w.Body)
			}

			failing := budgetApp(&budgetCalls{}, nil, errors.New("DO_NOT_LEAK_FIXTURE"))
			w = serveBudget(t, failing, route.method, route.target, route.body)
			if w.Code != 503 || w.Body.String() != `{"code":"unavailable"}`+"\n" {
				t.Fatalf("store failure: HTTP %d %s", w.Code, w.Body)
			}

			calls := &budgetCalls{}
			limited := budgetApp(calls, nil, nil)
			clock := newFakeClock()
			rule := RateRule{PerMinute: 1, Burst: 1}
			limited.deps.RateLimits = &RateLimits{
				Read:  NewRateLimiter(rule, 8, clock.Now),
				Write: NewRateLimiter(rule, 8, clock.Now),
			}
			if w := serveBudget(t, limited, route.method, route.target, route.body); w.Code != 200 {
				t.Fatalf("within burst: HTTP %d %s", w.Code, w.Body)
			}
			assertRateLimited(t, serveBudget(t, limited, route.method, route.target, route.body))
			if len(calls.subjects) != 1 {
				t.Fatalf("a limited request reached the store: %d calls", len(calls.subjects))
			}
		})
	}
}
