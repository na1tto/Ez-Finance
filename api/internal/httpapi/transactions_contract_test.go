package httpapi

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ez-finance/api/internal/finance"
)

func TestTransactionHTTPContract(t *testing.T) {
	t.Parallel()
	const subject = "94151700-0000-4000-8000-000000000001"
	const id = "41992281-26da-4400-89cc-52117832c18e"
	const opID = "569f0829-97da-4ada-863a-49acc091a8cc"
	const income = `{"id":"` + id + `","description":"Salário","amountCents":7900,` +
		`"occurredOn":"2000-01-01","categoryId":"income-salary","kind":"income"}`
	const fields = `{"kind":"income","description":" Salário ","amountCents":7900,` +
		`"occurredOn":"2000-01-01","categoryId":"income-salary"}`
	const putReceipt = `{"operationId":"` + opID + `","id":"` + id + `","method":"PUT"}`
	const deleteReceipt = `{"operationId":"` + opID + `","id":"` + id + `","method":"DELETE"}`
	const invalid = `{"code":"invalid_input"}`
	const notFound = `{"code":"not_found"}`
	const conflict = `{"code":"conflict"}`
	for _, tc := range []struct {
		name, method, path, body, want, operation string
		headers                                   []string
		status                                    int
		storeErr                                  error
	}{
		{name: "income created", method: "POST", path: "/v1/incomes", body: income,
			status: 201, want: income, operation: "create"},
		{name: "income replay", method: "POST", path: "/v1/incomes", body: income,
			status: 200, want: income, operation: "create"},
		{name: "income conflict", method: "POST", path: "/v1/incomes", body: income,
			status: 409, want: conflict, operation: "create", storeErr: finance.ErrCreateConflict},
		{name: "income rejects unknown field", method: http.MethodPost, path: "/v1/incomes",
			body: strings.TrimSuffix(income, "}") + `,"extra":1}`, status: 400, want: invalid},
		{name: "income rejects duplicate kind", method: http.MethodPost, path: "/v1/incomes",
			body: strings.TrimSuffix(income, "}") + `,"kind":"income"}`, status: 400, want: invalid},
		{name: "income rejects case-insensitive key", method: http.MethodPost, path: "/v1/incomes",
			body: strings.Replace(income, `"id"`, `"ID"`, 1), status: 400, want: invalid},
		{name: "income rejects trailing JSON", method: http.MethodPost, path: "/v1/incomes",
			body: income + `{}`, status: 400, want: invalid},
		{name: "income needs kind", method: "POST", path: "/v1/incomes", body: expenseJSON,
			status: 400, want: invalid},
		{name: "income rejects expense", method: "POST", path: "/v1/incomes",
			body: strings.TrimSuffix(expenseJSON, "}") + `,"kind":"expense"}`, status: 400, want: invalid},
		{name: "get authorized", method: "GET", path: "/v1/transactions/" + strings.ToUpper(id),
			status: 200, want: income, operation: "read"},
		{name: "get invisible", method: "GET", path: transactionPath,
			status: 404, want: notFound, operation: "read", storeErr: finance.ErrTransactionNotFound},
		{name: "get receipt", method: "GET", path: transactionPath, headers: []string{strings.ToUpper(opID)},
			status: 200, want: deleteReceipt, operation: "receipt"},
		{name: "missing receipt does not read current row", method: "GET", path: transactionPath,
			headers: []string{opID}, status: 404, want: notFound, operation: "receipt", storeErr: finance.ErrTransactionNotFound},
		{name: "empty supplied header", method: "GET", path: transactionPath, headers: []string{""},
			status: 400, want: invalid},
		{name: "duplicate header", method: "GET", path: transactionPath, headers: []string{opID, opID},
			status: 400, want: invalid},
		{name: "noncanonical resource ID", method: "GET", path: "/v1/transactions/" + strings.ReplaceAll(id, "-", ""),
			status: 400, want: invalid},
		{name: "replace", method: "PUT", path: transactionPath, body: fields,
			headers: []string{opID}, status: 200, want: putReceipt, operation: "replace"},
		{name: "replace cannot change id", method: "PUT", path: transactionPath, headers: []string{opID},
			body: strings.TrimSuffix(fields, "}") + `,"id":"` + id + `"}`, status: 400, want: invalid},
		{name: "replace rejects mismatched category", method: "PUT", path: transactionPath, headers: []string{opID},
			body: strings.ReplaceAll(fields, "income-salary", "expense-food"), status: 400, want: invalid},
		{name: "replace requires complete fields", method: "PUT", path: transactionPath, headers: []string{opID},
			body: `{"description":"partial"}`, status: 400, want: invalid},
		{name: "replace rejects duplicate fields", method: "PUT", path: transactionPath, headers: []string{opID},
			body: strings.TrimSuffix(fields, "}") + `,"kind":"income"}`, status: 400, want: invalid},
		{name: "replace invisible", method: "PUT", path: transactionPath, body: fields,
			headers: []string{opID}, status: 404, want: notFound, operation: "replace", storeErr: finance.ErrTransactionNotFound},
		{name: "replace into a full month", method: "PUT", path: transactionPath, body: fields,
			headers: []string{opID}, status: 400, want: invalid, operation: "replace", storeErr: finance.ErrMonthFull},
		{name: "delete", method: "DELETE", path: transactionPath, headers: []string{opID},
			status: 200, want: deleteReceipt, operation: "delete"},
		{name: "delete needs header", method: "DELETE", path: transactionPath, status: 400, want: invalid},
		{name: "cannot reuse operation", method: "DELETE", path: transactionPath, headers: []string{opID},
			status: 409, want: conflict, operation: "delete", storeErr: finance.ErrOperationConflict},
		{name: "unknown outcome", method: "DELETE", path: transactionPath, headers: []string{opID},
			status: 503, want: `{"code":"unavailable"}`, operation: "delete", storeErr: errors.New("private details")},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			fields := finance.TransactionFields{
				Kind: "income", Description: "Salário", AmountCents: 7900,
				OccurredOn: "2000-01-01", CategoryID: "income-salary",
			}
			row := finance.Transaction{ID: id, TransactionFields: fields}
			op := finance.Operation{ID: id, OperationID: opID}
			called := []string{}
			check := func(ctx context.Context, name, owner, gotID string) {
				called = append(called, name)
				if _, ok := ctx.Deadline(); !ok || owner != subject || gotID != id {
					t.Errorf("operation did not receive deadline, verified owner and normalized ID: %s, %s", owner, gotID)
				}
			}
			checkOp := func(ctx context.Context, name, owner string, got finance.Operation) {
				check(ctx, name, owner, got.ID)
				if got != op {
					t.Errorf("operation = %+v, want %+v", got, op)
				}
			}
			app := New(Dependencies{
				Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
				VerifySession: func(context.Context, []string) (string, error) { return subject, nil },
				CreateIncome: func(ctx context.Context, owner string, got finance.Transaction) (finance.Transaction, bool, error) {
					check(ctx, "create", owner, got.ID)
					if got != row {
						t.Errorf("create input = %+v, want %+v", got, row)
					}
					return row, tc.status == 201, tc.storeErr
				},
				GetTransaction: func(ctx context.Context, owner, id string) (finance.Transaction, error) {
					check(ctx, "read", owner, id)
					return row, tc.storeErr
				},
				GetOperationReceipt: func(ctx context.Context, owner string, got finance.Operation) (finance.OperationReceipt, error) {
					checkOp(ctx, "receipt", owner, got)
					return finance.OperationReceipt{Operation: op, Method: "DELETE"}, tc.storeErr
				},
				ReplaceTransaction: func(ctx context.Context, owner string, got finance.Replacement) (finance.OperationReceipt, error) {
					checkOp(ctx, "replace", owner, got.Operation)
					if got.Fields != fields {
						t.Errorf("replace input = %+v, want %+v", got.Fields, fields)
					}
					return finance.OperationReceipt{Operation: op, Method: "PUT"}, tc.storeErr
				},
				DeleteTransaction: func(ctx context.Context, owner string, got finance.Operation) (finance.OperationReceipt, error) {
					checkOp(ctx, "delete", owner, got)
					return finance.OperationReceipt{Operation: op, Method: "DELETE"}, tc.storeErr
				},
			})
			req := httptest.NewRequestWithContext(t.Context(), tc.method, tc.path, strings.NewReader(tc.body))
			for _, v := range tc.headers {
				req.Header.Add(operationIDHeader, v)
			}
			res := httptest.NewRecorder()
			app.Routes().ServeHTTP(res, req)
			if strings.Join(called, ",") != tc.operation {
				t.Errorf("called %v, want %q", called, tc.operation)
			}
			if res.Code != tc.status || res.Body.String() != tc.want+"\n" {
				t.Errorf("HTTP %d %s; want %d %s", res.Code, res.Body, tc.status, tc.want)
			}
			if res.Header().Get("Content-Type") != wantJSONContentType || res.Header().Get("Cache-Control") != wantNoStore {
				t.Error("expected uncached JSON")
			}
		})
	}
}
