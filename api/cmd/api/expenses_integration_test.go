//go:build integration

package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/env"
	"ez-finance/api/internal/httpapi"
)

const (
	expenseProbeLogin = "ez_expenses_probe"
	expenseProbePath  = "/v1/expenses"
)

type expenseProbeAccount struct{ id, token string }

type expenseProbePayload struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	AmountCents int    `json:"amountCents"`
	OccurredOn  string `json:"occurredOn"`
	CategoryID  string `json:"categoryId"`
	Kind        string `json:"kind,omitempty"`
}

type expenseProbeResponse struct {
	status int
	body   []byte
	err    error
}

func TestLocalSupabaseExpenses(t *testing.T) {
	uuid := regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	accounts := [2]expenseProbeAccount{
		{id: os.Getenv("EZ_EXPENSE_USER_A"), token: os.Getenv("EZ_EXPENSE_TOKEN_A")},
		{id: os.Getenv("EZ_EXPENSE_USER_B"), token: os.Getenv("EZ_EXPENSE_TOKEN_B")},
	}
	ids := strings.Fields(os.Getenv("EZ_EXPENSE_IDS"))
	password, publicKey := os.Getenv("EZ_EXPENSE_DB_PASSWORD"), os.Getenv("EZ_EXPENSE_PUBLIC_KEY")
	if len(ids) != 4 || password == "" || publicKey == "" || accounts[0].id == accounts[1].id {
		t.Fatal("prepare local fixtures with testdata/rls.ps1 -Expenses")
	}
	for _, account := range accounts {
		if !uuid.MatchString(account.id) || account.token == "" {
			t.Fatal("missing local account fixture")
		}
	}
	seen := make(map[string]bool)
	for _, id := range ids {
		if !uuid.MatchString(id) || seen[id] {
			t.Fatal("invalid or repeated local expense fixture UUID")
		}
		seen[id] = true
	}
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	dsn := url.URL{
		Scheme:   "postgres",
		User:     url.UserPassword(expenseProbeLogin, password),
		Host:     env.GetString("EZ_TEST_DB_HOST", "127.0.0.1:55322"),
		Path:     "/postgres",
		RawQuery: "sslmode=disable&connect_timeout=3",
	}
	pool, err := db.New(
		dsn.String(),
		4,
		4,
		0,
	)
	if err != nil {
		t.Fatal("could not configure local probe pool")
	}
	t.Cleanup(func() { _ = pool.Close() })
	assertExpenseProbeRole(t, ctx, pool)
	t.Cleanup(func() { removeExpenseProbeRows(t, pool, accounts, ids) })

	verifier, err := auth.New(env.GetString("EZ_TEST_AUTH_URL", "http://127.0.0.1:55321"), publicKey, 3*time.Second)
	if err != nil {
		t.Fatal("could not configure local Supabase verifier")
	}
	store := db.NewStore(pool)
	app := httpapi.New(httpapi.Dependencies{
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		ProbeDatabase: readinessProbe(store.CheckReadiness),
		VerifySession: verifier.Verify,
		CreateExpense: store.CreateExpense,
		GetMonth:      store.GetMonth,
	})
	mounted := app.Routes()
	var loseNext atomic.Bool
	discarded := make(chan int, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !loseNext.Swap(false) {
			mounted.ServeHTTP(w, r)
			return
		}
		buffer := httptest.NewRecorder()
		mounted.ServeHTTP(buffer, r)
		discarded <- buffer.Code
		// Close the HTTP/1.1 connection without delivering headers or a body.
		panic(http.ErrAbortHandler)
	}))
	t.Cleanup(server.Close)
	client := server.Client()
	client.Timeout = 10 * time.Second

	makePayload := func(id, description string) expenseProbePayload {
		return expenseProbePayload{
			ID:          id,
			Description: description,
			AmountCents: 3590,
			OccurredOn:  "2000-01-01",
			CategoryID:  "expense-food",
		}
	}
	a, b := accounts[0], accounts[1]
	lost := makePayload(ids[0], "expense probe: lost response")
	t.Run("committed_response_lost_then_retried", func(t *testing.T) {
		first := lost
		first.Description = "\u00a0" + lost.Description + "\ufeff"
		loseNext.Store(true)
		result := postExpenseProbe(ctx, client, server.URL, a, first)
		if result.status != 0 || !errors.Is(result.err, io.EOF) {
			t.Fatalf("expected connection EOF with no HTTP response, got status=%d, EOF=%t",
				result.status, errors.Is(result.err, io.EOF))
		}
		select {
		case status := <-discarded:
			if status != http.StatusCreated {
				t.Fatalf("discarded response: got HTTP %d, want HTTP 201", status)
			}
		default:
			t.Fatal("connection closed without reaching the discard point")
		}
		// A separate transaction must see the committed row before any retry.
		assertExpenseProbeRow(t, ctx, pool, a, lost, 1)
		res := postExpenseProbe(ctx, client, server.URL, a, lost)
		assertExpenseProbeResponse(t, res, http.StatusOK, lost)
		assertExpenseProbeRow(t, ctx, pool, a, lost, 1)
		assertExpenseProbeRow(t, ctx, pool, b, lost, 0)
	})

	t.Run("simultaneous_same_uuid_creates_one_row", func(t *testing.T) {
		payload := makePayload(ids[1], "expense probe: simultaneous")
		runConcurrentExpenseProbes(t, ctx, pool, client, server.URL, a, payload)
		assertExpenseProbeRow(t, ctx, pool, a, payload, 1)
		assertExpenseProbeRow(t, ctx, pool, b, payload, 0)
	})

	t.Run("foreign_uuid_conflict_matches_own_divergent_conflict", func(t *testing.T) {
		// Establish the precondition independently of the lost-response test.
		owner := makePayload(ids[2], "expense probe: owner-only description")
		created := postExpenseProbe(ctx, client, server.URL, a, owner)
		assertExpenseProbeResponse(t, created, http.StatusCreated, owner)
		divergent := owner
		divergent.AmountCents++
		ownConflict := postExpenseProbe(ctx, client, server.URL, a, divergent)
		assertExpenseProbeError(t, ownConflict, http.StatusConflict, "conflict")
		foreign := makePayload(owner.ID, "expense probe: unaffiliated request")
		assertExpenseProbeError(t,
			postExpenseProbe(ctx, client, server.URL, b, foreign), http.StatusConflict, "conflict")
		// Even an exact match is not an authorized replay for the other account.
		assertExpenseProbeError(t,
			postExpenseProbe(ctx, client, server.URL, b, owner), http.StatusConflict, "conflict")
		assertExpenseProbeRow(t, ctx, pool, a, owner, 1)
		assertExpenseProbeRow(t, ctx, pool, b, owner, 0)
	})

	t.Run("invalid_does_not_reserve_uuid_and_other_account_can_create", func(t *testing.T) {
		valid := makePayload(ids[3], "expense probe: independent account")
		invalid := valid
		invalid.AmountCents = 0
		res := postExpenseProbe(ctx, client, server.URL, b, invalid)
		assertExpenseProbeError(t, res, http.StatusBadRequest, "invalid_input")
		assertExpenseProbeRow(t, ctx, pool, b, valid, 0)
		res = postExpenseProbe(ctx, client, server.URL, b, valid)
		assertExpenseProbeResponse(t, res, http.StatusCreated, valid)
		assertExpenseProbeRow(t, ctx, pool, b, valid, 1)
		assertExpenseProbeRow(t, ctx, pool, a, valid, 0)
	})
}

func postExpenseProbe(
	ctx context.Context,
	client *http.Client,
	base string,
	account expenseProbeAccount,
	payload expenseProbePayload,
) expenseProbeResponse {
	body, err := json.Marshal(payload)
	if err != nil {
		return expenseProbeResponse{err: err}
	}
	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		base+expenseProbePath,
		bytes.NewReader(body),
	)
	if err != nil {
		return expenseProbeResponse{err: err}
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+account.token)
	res, err := client.Do(req)
	if err != nil {
		return expenseProbeResponse{err: err}
	}
	defer res.Body.Close()
	body, err = io.ReadAll(io.LimitReader(res.Body, 4096))
	return expenseProbeResponse{status: res.StatusCode, body: body, err: err}
}

func assertExpenseProbeResponse(
	t *testing.T,
	res expenseProbeResponse,
	wantStatus int,
	want expenseProbePayload,
) {
	t.Helper()
	if res.err != nil || res.status != wantStatus {
		t.Fatalf("expense response: got HTTP %d (transport/body error=%t), want %d",
			res.status, res.err != nil, wantStatus)
	}
	want.Kind = "expense"
	var got expenseProbePayload
	dec := json.NewDecoder(bytes.NewReader(res.body))
	dec.DisallowUnknownFields()
	if dec.Decode(&got) != nil || dec.Decode(new(any)) != io.EOF || got != want {
		t.Fatal("response did not match the expected expense fields")
	}
}

func assertExpenseProbeError(t *testing.T, res expenseProbeResponse, wantStatus int, code string) {
	t.Helper()
	if res.err != nil || res.status != wantStatus {
		t.Fatalf("expense error: got HTTP %d (transport/body error=%t), want %d",
			res.status, res.err != nil, wantStatus)
	}
	var body map[string]json.RawMessage
	want, _ := json.Marshal(code)
	if json.Unmarshal(res.body, &body) != nil || len(body) != 1 || !bytes.Equal(body["code"], want) {
		t.Fatal("expected only the public error code; response body withheld")
	}
}

func assertExpenseProbeRole(t *testing.T, ctx context.Context, pool *sql.DB) {
	t.Helper()
	var safe bool
	err := pool.QueryRowContext(ctx, `
		SELECT session_user = $1 AND current_user = session_user
		  AND (SELECT count(*) = 2 AND bool_and(NOT (rolsuper OR rolbypassrls OR rolcreaterole
		    OR rolcreatedb OR rolreplication)) FROM pg_roles WHERE rolname IN (session_user, 'authenticated'))
		  AND (SELECT NOT rolinherit FROM pg_roles WHERE rolname = session_user)
		  AND (SELECT count(*) = 1 AND bool_and(roleid = 'authenticated'::regrole AND NOT admin_option)
		    FROM pg_auth_members WHERE member = session_user::regrole)
		  AND (SELECT count(*) = 2 AND bool_and(relrowsecurity
		    AND relowner NOT IN (session_user::regrole, 'authenticated'::regrole))
		    FROM pg_class WHERE oid IN ('public.transactions'::regclass, 'public.categories'::regclass))
		  AND NOT has_table_privilege(session_user, 'public.transactions', 'DELETE,TRUNCATE,TRIGGER,REFERENCES')
		  AND NOT has_any_column_privilege(session_user, 'public.transactions', 'SELECT,INSERT,UPDATE,REFERENCES')
		  AND NOT has_any_column_privilege(session_user, 'public.categories', 'SELECT,INSERT,UPDATE,REFERENCES')
		  AND NOT has_table_privilege(session_user, 'public.categories', 'DELETE,TRUNCATE,TRIGGER,REFERENCES')`,
		expenseProbeLogin,
	).Scan(&safe)
	if err != nil || !safe {
		t.Fatalf("unsafe probe login or missing RLS: verified=%t, query failed=%t", safe, err != nil)
	}
}

func assertExpenseProbeRow(
	t *testing.T,
	ctx context.Context,
	pool *sql.DB,
	who expenseProbeAccount,
	p expenseProbePayload,
	want int,
) {
	t.Helper()
	var count, matched int
	err := db.WithIdentity(
		ctx,
		pool,
		who.id,
		func(tx *sql.Tx) error {
			return tx.QueryRowContext(
				ctx,
				`SELECT count(*), count(*) FILTER (WHERE user_id = $2::uuid AND kind = 'expense'
				   AND description = $3 AND amount_cents = $4 AND occurred_on = $5::date AND category_id = $6)
				 FROM public.transactions WHERE id = $1::uuid`,
				p.ID,
				who.id,
				p.Description,
				p.AmountCents,
				p.OccurredOn,
				p.CategoryID,
			).Scan(&count, &matched)
		},
	)
	if err != nil || count != want || matched != want {
		t.Fatalf("visible rows=%d, matching owner and fields=%d, want both %d (query failed=%t)",
			count, matched, want, err != nil)
	}
}

func runConcurrentExpenseProbes(
	t *testing.T,
	ctx context.Context,
	pool *sql.DB,
	client *http.Client,
	base string,
	owner expenseProbeAccount,
	p expenseProbePayload,
) {
	t.Helper()
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	// Hold an uncommitted insert for this UUID only. It is never visible as a row,
	// but it keeps the first HTTP request in flight long enough to prove overlap.
	release, locked, done := make(chan struct{}), make(chan int, 1), make(chan error, 1)
	rollback := errors.New("rollback provisional expense")
	go func() {
		done <- db.WithIdentity(
			ctx,
			pool,
			owner.id,
			func(tx *sql.Tx) error {
				var pid int
				if err := tx.QueryRowContext(ctx, `SELECT pg_backend_pid()`).Scan(&pid); err != nil {
					return err
				}
				_, err := tx.ExecContext(
					ctx,
					`INSERT INTO public.transactions(id, kind, description, amount_cents, occurred_on, category_id)
					 VALUES ($1, 'expense', $2, $3, $4::date, $5)`,
					p.ID,
					p.Description,
					p.AmountCents,
					p.OccurredOn,
					p.CategoryID,
				)
				if err != nil {
					return err
				}
				locked <- pid
				select {
				case <-release:
				case <-ctx.Done():
				}
				return rollback
			},
		)
	}()
	var blockerPID int
	select {
	case blockerPID = <-locked:
	case err := <-done:
		t.Fatalf("could not start provisional expense: %v", err)
	case <-ctx.Done():
		t.Fatal("timed out preparing concurrent requests")
	}
	results := make(chan expenseProbeResponse, 2)
	start := make(chan struct{})
	for range 2 {
		go func() {
			<-start
			results <- postExpenseProbe(ctx, client, base, owner, p)
		}()
	}
	close(start)
	tick := time.NewTicker(10 * time.Millisecond)
	defer tick.Stop()
	// Observe waits on the provisional transaction's actual locks. A checked-out
	// connection alone does not prove that the INSERT reached the unique index.
	const waitersSQL = `SELECT count(DISTINCT waiter.pid)
  FROM pg_locks AS blocker JOIN pg_locks AS waiter USING (transactionid)
  WHERE blocker.pid = $1 AND blocker.locktype = 'transactionid' AND blocker.granted
    AND waiter.locktype = 'transactionid' AND NOT waiter.granted`
	for {
		var waiters int
		if err := pool.QueryRowContext(ctx, waitersSQL, blockerPID).Scan(&waiters); err != nil {
			t.Fatalf("observing concurrent inserts: %v", err)
		}
		if waiters == 2 {
			break
		}
		select {
		case res := <-results:
			t.Fatalf("request returned before both used the database (HTTP %d, transport/body error=%t)",
				res.status, res.err != nil)
		case <-ctx.Done():
			t.Fatal("did not observe both HTTP inserts waiting on the provisional transaction")
		case <-tick.C:
		}
	}
	close(release)
	if err := <-done; !errors.Is(err, rollback) {
		t.Fatal("provisional insert did not roll back as expected")
	}
	var statuses []int
	for range 2 {
		res := <-results
		if res.status != http.StatusCreated && res.status != http.StatusOK {
			t.Fatalf("unexpected concurrent response: HTTP %d (transport/body error=%t)", res.status, res.err != nil)
		}
		assertExpenseProbeResponse(t, res, res.status, p)
		statuses = append(statuses, res.status)
	}
	sort.Ints(statuses)
	if statuses[0] != http.StatusOK || statuses[1] != http.StatusCreated {
		t.Fatalf("simultaneous requests returned %v; want [200 201]", statuses)
	}
	t.Log("observed both inserts waiting on the same PostgreSQL transaction; responses were 200 and 201")
}

func removeExpenseProbeRows(t *testing.T, pool *sql.DB, accounts [2]expenseProbeAccount, ids []string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for _, who := range accounts {
		err := db.WithIdentity(
			ctx,
			pool,
			who.id,
			func(tx *sql.Tx) error {
				for _, id := range ids {
					_, err := tx.ExecContext(
						ctx,
						`DELETE FROM public.transactions WHERE id = $1::uuid AND user_id = $2::uuid`,
						id,
						who.id,
					)
					if err != nil {
						return err
					}
				}
				return nil
			},
		)
		if err != nil {
			t.Error("could not remove the fixture account's expense rows")
			continue
		}
		for _, id := range ids {
			assertExpenseProbeRow(t, ctx, pool, who, expenseProbePayload{ID: id, OccurredOn: "2000-01-01"}, 0)
		}
	}
	t.Logf("checked fixture row cleanup under both owners for %d UUIDs", len(ids))
}
