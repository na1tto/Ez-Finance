//go:build integration

package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/env"
	"ez-finance/api/internal/finance"
)

const transactionProbePath = "/v1/transactions/"

func TestLocalSupabaseTransactions(t *testing.T) {
	a := expenseProbeAccount{id: os.Getenv("EZ_EXPENSE_USER_A"), token: os.Getenv("EZ_EXPENSE_TOKEN_A")}
	b := expenseProbeAccount{id: os.Getenv("EZ_EXPENSE_USER_B"), token: os.Getenv("EZ_EXPENSE_TOKEN_B")}
	ids := strings.Fields(os.Getenv("EZ_EXPENSE_IDS"))
	password, publicKey := os.Getenv("EZ_EXPENSE_DB_PASSWORD"), os.Getenv("EZ_EXPENSE_PUBLIC_KEY")
	if len(ids) != 4 || password == "" || publicKey == "" || a.id == b.id {
		t.Fatal("prepare local fixtures with testdata/rls.ps1 -Transactions")
	}
	seen := map[string]bool{}
	for _, id := range append([]string{a.id, b.id}, ids...) {
		if canonical, ok := finance.NormalizeID(id); !ok || canonical != id || seen[id] {
			t.Fatal("invalid or repeated local fixture UUID")
		}
		seen[id] = true
	}
	if a.token == "" || b.token == "" {
		t.Fatal("missing local account token")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	dsn := url.URL{
		Scheme: "postgres", User: url.UserPassword(expenseProbeLogin, password),
		Host:     env.GetString("EZ_TEST_DB_HOST", "127.0.0.1:55322"),
		Path:     "/postgres",
		RawQuery: "sslmode=disable&connect_timeout=3",
	}
	pool, err := db.New(dsn.String(), 4, 4, 0)
	if err != nil {
		t.Fatal("could not configure local probe pool")
	}
	t.Cleanup(func() { _ = pool.Close() })
	assertExpenseProbeRole(t, ctx, pool)
	t.Cleanup(func() { removeExpenseProbeRows(t, pool, [2]expenseProbeAccount{a, b}, ids) })
	verifier, err := auth.New(env.GetString("EZ_TEST_AUTH_URL", "http://127.0.0.1:55321"), publicKey, 3*time.Second)
	if err != nil {
		t.Fatal("could not configure local Supabase verifier")
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	mounted := apiRoutes(logger, verifier.Verify, db.NewStore(pool))
	var loseNext atomic.Bool
	lostStatus := make(chan int, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !loseNext.Swap(false) {
			mounted.ServeHTTP(w, r)
			return
		}
		buffer := httptest.NewRecorder()
		mounted.ServeHTTP(buffer, r)
		lostStatus <- buffer.Code
		panic(http.ErrAbortHandler)
	}))
	t.Cleanup(server.Close)
	client := server.Client()
	client.Timeout = 8 * time.Second
	type request struct{ method, path, opID, body string }
	call := func(who expenseProbeAccount, r request) expenseProbeResponse {
		req, err := http.NewRequestWithContext(ctx, r.method, server.URL+r.path, strings.NewReader(r.body))
		if err != nil {
			return expenseProbeResponse{err: err}
		}
		req.Close = true
		req.Header.Set("Authorization", "Bearer "+who.token)
		if r.body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		if r.opID != "" {
			req.Header.Set("X-Operation-Id", r.opID)
		}
		res, err := client.Do(req)
		if err != nil {
			return expenseProbeResponse{err: err}
		}
		defer res.Body.Close()
		body, err := io.ReadAll(io.LimitReader(res.Body, 8192))
		return expenseProbeResponse{status: res.StatusCode, body: body, err: err}
	}
	lose := func(t *testing.T, r request, status int) {
		t.Helper()
		loseNext.Store(true)
		got := call(a, r)
		if got.status != 0 || !errors.Is(got.err, io.EOF) {
			t.Fatalf("expected EOF with no HTTP response, got status=%d and EOF=%t", got.status, errors.Is(got.err, io.EOF))
		}
		select {
		case got := <-lostStatus:
			if got != status {
				t.Fatalf("discarded HTTP %d, want %d", got, status)
			}
		default:
			t.Fatal("connection closed without reaching the response discard point")
		}
	}
	opID := func(n int) string { return fmt.Sprintf("58e5bb09-4e47-4c08-ac99-%012x", n) }
	incomeJSON := func(id string) string {
		return fmt.Sprintf(`{"id":%q,"kind":"income","description":"fixture income","amountCents":4200,`+
			`"occurredOn":"2000-01-02","categoryId":"income-salary"}`, id)
	}
	const replacement = `{"kind":"expense","description":"fixture replaced","amountCents":700,` +
		`"occurredOn":"1999-12-02","categoryId":"expense-food"}`
	const initialExpense = `"description":"fixture expense","amountCents":800,` +
		`"occurredOn":"2000-01-02","categoryId":"expense-food"`
	seedExpense := func(t *testing.T, id string) {
		t.Helper()
		body := fmt.Sprintf(`{"id":%q,%s}`, id, initialExpense)
		assertTransactionProbeJSON(t, call(a, request{method: "POST", path: "/v1/expenses", body: body}),
			201, fmt.Sprintf(`{"id":%q,"kind":"expense",%s}`, id, initialExpense))
	}

	t.Run("income_create_loss_replay_and_isolation", func(t *testing.T) {
		body := incomeJSON(ids[0])
		create := request{method: "POST", path: "/v1/incomes", body: body}
		lose(t, create, 201)
		read := request{method: "GET", path: transactionProbePath + ids[0]}
		assertTransactionProbeJSON(t, call(a, read), 200, body)
		assertTransactionProbeJSON(t, call(a, create), 200, body)
		assertExpenseProbeError(t, call(b, read), 404, "not_found")
		assertExpenseProbeError(t, call(b, create), 409, "conflict")
		create.body = strings.Replace(body, "4200", "4201", 1)
		assertExpenseProbeError(t, call(a, create), 409, "conflict")
	})

	t.Run("foreign_and_missing_mutations_share_404", func(t *testing.T) {
		seedExpense(t, ids[1])
		foreign := transactionProbePath + ids[1]
		missing := transactionProbePath + "b1f06380-f98e-4cb1-90ab-acaed071673e"
		for i, path := range []string{foreign, missing} {
			assertExpenseProbeError(t, call(b, request{method: "GET", path: path}), 404, "not_found")
			assertExpenseProbeError(t, call(b, request{method: "PUT", path: path, opID: opID(10 + i), body: replacement}),
				404, "not_found")
			assertExpenseProbeError(t, call(b, request{method: "DELETE", path: path, opID: opID(12 + i)}),
				404, "not_found")
			assertExpenseProbeError(t, call(b, request{method: "GET", path: path, opID: opID(12 + i)}),
				404, "not_found")
		}
		assertTransactionProbeJSON(t, call(a, request{method: "GET", path: foreign}),
			200, fmt.Sprintf(`{"id":%q,"kind":"expense",%s}`, ids[1], initialExpense))
	})

	t.Run("replace_commit_loss_receipt_and_monthly_totals", func(t *testing.T) {
		id, op := ids[2], opID(20)
		path := transactionProbePath + id
		body := strings.Replace(incomeJSON(id), "income-salary", "income-extra", 1)
		assertTransactionProbeJSON(t, call(a, request{method: "POST", path: "/v1/incomes", body: body}), 201, body)
		oldMonth := request{method: "GET", path: "/v1/monthly?month=2000-01&categoryId=income-extra"}
		before := `{"month":"2000-01","items":[` + body + `],` +
			`"totals":{"incomeCents":4200,"expenseCents":0,"balanceCents":4200}}`
		assertTransactionProbeJSON(t, call(a, oldMonth), 200, before)
		readReceipt := request{method: "GET", path: path, opID: op}
		assertExpenseProbeError(t, call(a, readReceipt), 404, "not_found") // A live row is not proof.
		createdAt := transactionCreatedAt(t, ctx, pool, a.id, id)
		put := request{method: "PUT", path: path, opID: op, body: replacement}
		lose(t, put, 200)
		want := `{"id":"` + id + `",` + replacement[1:]
		assertTransactionProbeJSON(t, call(a, request{method: "GET", path: path}), 200, want)
		if after := transactionCreatedAt(t, ctx, pool, a.id, id); after != createdAt {
			t.Fatal("replacement changed the creation timestamp")
		}
		receipt := fmt.Sprintf(`{"id":%q,"operationId":%q,"method":"PUT"}`, id, op)
		assertTransactionProbeJSON(t, call(a, readReceipt), 200, receipt)
		assertExpenseProbeError(t, call(b, readReceipt), 404, "not_found")
		assertExpenseProbeError(t, call(a, request{method: "GET", path: transactionProbePath + ids[1], opID: op}), 404, "not_found")
		assertExpenseProbeError(t, call(a, put), 409, "conflict")
		assertExpenseProbeError(t, call(a, request{method: "DELETE", path: path, opID: op}), 409, "conflict")
		assertTransactionProbeJSON(t, call(a, readReceipt), 200, receipt)

		const empty = `{"month":"2000-01","items":[],` +
			`"totals":{"incomeCents":0,"expenseCents":0,"balanceCents":0}}`
		assertTransactionProbeJSON(t, call(a, oldMonth), 200, empty)
		newMonth := `{"month":"1999-12","items":[` + want + `],` +
			`"totals":{"incomeCents":0,"expenseCents":700,"balanceCents":-700}}`
		assertTransactionProbeJSON(t, call(a, request{method: "GET", path: "/v1/monthly?month=1999-12&categoryId=expense-food"}), 200, newMonth)
	})

	t.Run("delete_commit_loss_and_receipt_not_row_absence", func(t *testing.T) {
		id, op := ids[3], opID(30)
		seedExpense(t, id)
		path := transactionProbePath + id
		lose(t, request{method: "DELETE", path: path, opID: op}, 200)
		assertExpenseProbeError(t, call(a, request{method: "GET", path: path}), 404, "not_found")
		receipt := fmt.Sprintf(`{"id":%q,"operationId":%q,"method":"DELETE"}`, id, op)
		lookup := request{method: "GET", path: path, opID: op}
		assertTransactionProbeJSON(t, call(a, lookup), 200, receipt)
		assertExpenseProbeError(t, call(b, lookup), 404, "not_found")
		assertExpenseProbeError(t, call(a, request{method: "GET", path: path, opID: opID(31)}), 404, "not_found")
		assertExpenseProbeError(t, call(a, request{method: "DELETE", path: path, opID: op}), 409, "conflict")

		// A new store models process restart: it sees the same RLS state but has no receipt memory.
		restarted := apiRoutes(logger, verifier.Verify, db.NewStore(pool))
		req := httptest.NewRequest("GET", path, nil)
		req.Header.Set("Authorization", "Bearer "+a.token)
		req.Header.Set("X-Operation-Id", op)
		res := httptest.NewRecorder()
		restarted.ServeHTTP(res, req)
		assertExpenseProbeError(t, expenseProbeResponse{status: res.Code, body: res.Body.Bytes()}, 404, "not_found")
	})
}

func transactionCreatedAt(t *testing.T, ctx context.Context, pool *sql.DB, owner, id string) string {
	t.Helper()
	var created string
	err := db.WithIdentity(ctx, pool, owner, func(tx *sql.Tx) error {
		return tx.QueryRowContext(ctx, `SELECT created_at::text FROM public.transactions WHERE id = $1 AND user_id = auth.uid()`, id).Scan(&created)
	})
	if err != nil || created == "" {
		t.Fatalf("could not verify creation timestamp (query failed=%t)", err != nil)
	}
	return created
}

func assertTransactionProbeJSON(t *testing.T, res expenseProbeResponse, status int, want string) {
	t.Helper()
	if res.err != nil || res.status != status {
		t.Fatalf("got HTTP %d (transport/body error=%t), want %d", res.status, res.err != nil, status)
	}
	var gotJSON, wantJSON any
	if err := json.Unmarshal(res.body, &gotJSON); err != nil {
		t.Fatal("invalid JSON response")
	}
	if err := json.Unmarshal([]byte(want), &wantJSON); err != nil {
		t.Fatalf("invalid synthetic expected JSON: %v", err)
	}
	gotCanonical, gotErr := json.Marshal(gotJSON)
	wantCanonical, wantErr := json.Marshal(wantJSON)
	if gotErr != nil || wantErr != nil || string(gotCanonical) != string(wantCanonical) {
		t.Fatalf("unexpected result for fixture: %s, want %s", gotCanonical, wantCanonical)
	}
}
