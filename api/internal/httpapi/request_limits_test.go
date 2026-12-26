package httpapi

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ez-finance/api/internal/finance"
)

const (
	limitSubject  = "94151700-0000-4000-8000-000000000001"
	limitOpID     = "569f0829-97da-4ada-863a-49acc091a8cc"
	expenseFields = `"kind":"expense","description":"Almoço","amountCents":1,"occurredOn":"2000-01-01","categoryId":"expense-food"`
)

// countingApp accepts every session and counts the operations that reach the store.
func countingApp(stored *int) http.Handler {
	return New(Dependencies{
		Logger:        slog.New(slog.DiscardHandler),
		VerifySession: func(context.Context, []string) (string, error) { return limitSubject, nil },
		CreateExpense: func(_ context.Context, _ string, in finance.Transaction) (finance.Transaction, bool, error) {
			*stored++
			return in, true, nil
		},
		CreateIncome: func(_ context.Context, _ string, in finance.Transaction) (finance.Transaction, bool, error) {
			*stored++
			return in, true, nil
		},
		ReplaceTransaction: func(_ context.Context, _ string, in finance.Replacement) (finance.OperationReceipt, error) {
			*stored++
			return finance.OperationReceipt{Operation: in.Operation, Method: "PUT"}, nil
		},
		DeleteTransaction: func(_ context.Context, _ string, in finance.Operation) (finance.OperationReceipt, error) {
			*stored++
			return finance.OperationReceipt{Operation: in, Method: "DELETE"}, nil
		},
		SetBudgetLimit: func(context.Context, string, finance.BudgetChange) error {
			*stored++
			return nil
		},
	}).Routes()
}

func TestWriteLimits(t *testing.T) {
	t.Parallel()
	const id = "41992281-26da-4400-89cc-52117832c18e"
	income := strings.NewReplacer("expense-food", "income-other", `"expense"`, `"income"`).Replace(expenseFields)
	pad := func(body string, size int) string { return body + strings.Repeat(" ", size-len(body)) }
	describe := func(body string, length int) string {
		return strings.Replace(body, "Almoço", strings.Repeat("ç", length), 1)
	}
	month := currentMonth(t)
	for _, route := range []struct{ name, method, path, body string }{
		{"expense", http.MethodPost, "/v1/expenses", expenseJSON},
		{"income", http.MethodPost, "/v1/incomes", `{"id":"` + id + `",` + income + `}`},
		{"replace", http.MethodPut, "/v1/transactions/" + id, `{` + expenseFields + `}`},
		{"delete", http.MethodDelete, "/v1/transactions/" + id, ``},
		{"set budget", http.MethodPut, budgetPath, budgetBody(month, "1")},
		{"remove budget", http.MethodDelete, budgetPath + "?month=" + month, ``},
	} {
		cases := map[string]struct {
			body  string
			valid bool
		}{
			"body at 16 KiB":    {pad(route.body, 16<<10), true},
			"body above 16 KiB": {pad(route.body, 16<<10+1), false},
		}
		if strings.Contains(route.body, "Almoço") {
			cases["description at 500"] = struct {
				body  string
				valid bool
			}{describe(route.body, 500), true}
			cases["description above 500"] = struct {
				body  string
				valid bool
			}{describe(route.body, 501), false}
		}
		for name, tc := range cases {
			t.Run(route.name+" "+name, func(t *testing.T) {
				t.Parallel()
				stored := 0
				req := httptest.NewRequestWithContext(t.Context(), route.method, route.path, strings.NewReader(tc.body))
				req.Header.Set(operationIDHeader, limitOpID)
				res := httptest.NewRecorder()
				countingApp(&stored).ServeHTTP(res, req)
				if tc.valid {
					if res.Code >= 300 || stored != 1 {
						t.Fatalf("HTTP %d %s, store calls %d; want success", res.Code, res.Body, stored)
					}
					return
				}
				if res.Code != 400 || res.Body.String() != `{"code":"invalid_input"}`+"\n" || stored != 0 {
					t.Fatalf("HTTP %d %s, store calls %d; want 400 invalid_input before the store", res.Code, res.Body, stored)
				}
			})
		}
	}
}

// TestReadTimeoutDoesNotCancelOperations guards what the server's ReadTimeout relies
// on: once a request is fully read, net/http no longer applies it to the operation.
func TestReadTimeoutDoesNotCancelOperations(t *testing.T) {
	t.Parallel()
	const readTimeout = 100 * time.Millisecond
	slow := func(ctx context.Context) error {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(3 * readTimeout):
			return nil
		}
	}
	app := New(Dependencies{
		Logger:        slog.New(slog.DiscardHandler),
		VerifySession: func(context.Context, []string) (string, error) { return limitSubject, nil },
		GetMonth: func(ctx context.Context, _ string, f finance.MonthFilter) (finance.Month, error) {
			return finance.Month{Month: f.Month}, slow(ctx)
		},
		CreateExpense: func(ctx context.Context, _ string, in finance.Transaction) (finance.Transaction, bool, error) {
			return in, true, slow(ctx)
		},
		DeleteTransaction: func(ctx context.Context, _ string, in finance.Operation) (finance.OperationReceipt, error) {
			return finance.OperationReceipt{Operation: in, Method: "DELETE"}, slow(ctx)
		},
	}).Routes()
	upstream := httptest.NewUnstartedServer(app)
	upstream.Config.ReadTimeout = readTimeout
	upstream.Start()
	t.Cleanup(upstream.Close)
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{http.MethodGet, "/v1/monthly?month=2000-01", "", 200},
		{http.MethodPost, "/v1/expenses", expenseJSON, 201},
		{http.MethodDelete, "/v1/transactions/41992281-26da-4400-89cc-52117832c18e", "", 200},
	} {
		req, err := http.NewRequestWithContext(t.Context(), tc.method, upstream.URL+tc.path, strings.NewReader(tc.body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set(operationIDHeader, limitOpID)
		res, err := upstream.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(res.Body)
		_ = res.Body.Close()
		if err != nil || res.StatusCode != tc.status {
			t.Errorf("%s %s: HTTP %d %s; want %d", tc.method, tc.path, res.StatusCode, body, tc.status)
		}
	}
}
