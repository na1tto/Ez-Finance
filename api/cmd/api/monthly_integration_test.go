//go:build integration

package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"reflect"
	"regexp"
	"strings"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/env"
	"ez-finance/api/internal/httpapi"
)

// Probe types describe the wire schema independently of the production DTOs.
type monthProbe struct {
	Month  string           `json:"month"`
	Items  []monthProbeItem `json:"items"`
	Totals monthProbeTotals `json:"totals"`
}

type monthProbeItem struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	AmountCents int64  `json:"amountCents"`
	OccurredOn  string `json:"occurredOn"`
	CategoryID  string `json:"categoryId"`
	Kind        string `json:"kind"`
}

type monthProbeTotals struct {
	IncomeCents  int64 `json:"incomeCents"`
	ExpenseCents int64 `json:"expenseCents"`
	BalanceCents int64 `json:"balanceCents"`
}

func TestLocalSupabaseMonthly(t *testing.T) {
	uuid := regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	a := expenseProbeAccount{id: os.Getenv("EZ_EXPENSE_USER_A"), token: os.Getenv("EZ_EXPENSE_TOKEN_A")}
	b := expenseProbeAccount{id: os.Getenv("EZ_EXPENSE_USER_B"), token: os.Getenv("EZ_EXPENSE_TOKEN_B")}
	ids := strings.Fields(os.Getenv("EZ_EXPENSE_IDS"))
	password, publicKey := os.Getenv("EZ_EXPENSE_DB_PASSWORD"), os.Getenv("EZ_EXPENSE_PUBLIC_KEY")
	if len(ids) != 8 || password == "" || publicKey == "" {
		t.Fatal("prepare local fixtures with testdata/rls.ps1 -Monthly")
	}
	if !uuid.MatchString(a.id) || !uuid.MatchString(b.id) || a.id == b.id {
		t.Fatal("expected two distinct local fixture identities")
	}
	for _, id := range ids {
		if !uuid.MatchString(id) {
			t.Fatal("invalid local monthly fixture UUID")
		}
	}
	ctx, cancel := context.WithTimeout(t.Context(), 40*time.Second)
	defer cancel()
	dsn := url.URL{
		Scheme: "postgres", User: url.UserPassword(expenseProbeLogin, password),
		Host:     env.GetString("EZ_TEST_DB_HOST", "127.0.0.1:55322"),
		Path:     "/postgres",
		RawQuery: "sslmode=disable&connect_timeout=3",
	}
	pool, err := db.New(dsn.String(), 2, 2, 0)
	if err != nil {
		t.Fatal("could not configure local monthly probe pool")
	}
	t.Cleanup(func() { _ = pool.Close() })
	assertExpenseProbeRole(t, ctx, pool)
	t.Cleanup(func() { removeExpenseProbeRows(t, pool, [2]expenseProbeAccount{a, b}, ids) })
	verifier, err := auth.New(env.GetString("EZ_TEST_AUTH_URL", "http://127.0.0.1:55321"), publicKey, 3*time.Second)
	if err != nil {
		t.Fatal("could not configure local Supabase verifier")
	}
	store := db.NewStore(pool)
	routes := httpapi.New(httpapi.Dependencies{
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		ProbeDatabase: readinessProbe(store.CheckReadiness),
		VerifySession: verifier.Verify,
		CreateExpense: store.CreateExpense,
		GetMonth:      store.GetMonth,
	}).Routes()

	const month = "2001-02"
	assertMonth := func(account expenseProbeAccount, query string, want monthProbe) {
		t.Helper()
		got := getMonthProbe(t, ctx, routes, account, query)
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("monthly %s: got %+v, want %+v", query, got, want)
		}
	}
	assertMonth(a, month, monthProbe{Month: month, Items: []monthProbeItem{}})
	assertMonth(a, "9999-12", monthProbe{Month: "9999-12", Items: []monthProbeItem{}})

	first := monthProbeItem{
		ID: ids[0], Kind: "expense", Description: "monthly probe: first expense",
		OccurredOn: "2001-02-01", CategoryID: "expense-food", AmountCents: 3590,
	}
	insert := func(account expenseProbeAccount, items ...monthProbeItem) {
		t.Helper()
		err := db.WithIdentity(ctx, pool, account.id, func(tx *sql.Tx) error {
			for _, item := range items {
				if err := insertMonthProbe(ctx, tx, item); err != nil {
					return err
				}
			}
			return nil
		})
		if err != nil {
			t.Fatalf("inserting local monthly fixtures: %v", err)
		}
	}
	server := httptest.NewServer(routes)
	t.Cleanup(server.Close)
	client := server.Client()
	client.Timeout = 10 * time.Second
	payload := expenseProbePayload{
		ID: first.ID, Description: first.Description, AmountCents: int(first.AmountCents),
		OccurredOn: first.OccurredOn, CategoryID: first.CategoryID,
	}
	firstMonth := monthProbe{
		Month: month, Items: []monthProbeItem{first},
		Totals: monthProbeTotals{ExpenseCents: 3590, BalanceCents: -3590},
	}
	assertExpenseProbeResponse(t, postExpenseProbe(ctx, client, server.URL, a, payload), http.StatusCreated, payload)
	assertMonth(a, month, firstMonth)
	assertExpenseProbeResponse(t, postExpenseProbe(ctx, client, server.URL, a, payload), http.StatusOK, payload)
	assertMonth(a, month, firstMonth)
	assertMonth(b, month, monthProbe{Month: month, Items: []monthProbeItem{}})
	t.Log("verified POST appears in owner's monthly report, replay does not duplicate totals, and another account sees nothing")

	income := monthProbeItem{
		ID: ids[1], Kind: "income", Description: "monthly probe: income",
		OccurredOn: "2001-02-28", CategoryID: "income-salary", AmountCents: 5000,
	}
	last := first
	last.ID, last.OccurredOn, last.CategoryID, last.AmountCents = ids[2], income.OccurredOn, "expense-health", 410
	previous, next, earliest := first, first, first
	previous.ID, previous.OccurredOn = ids[3], "2001-01-31"
	next.ID, next.OccurredOn = ids[4], "2001-03-01"
	earliest.ID, earliest.OccurredOn = ids[7], "0001-01-01"
	foreign := first
	foreign.ID, foreign.AmountCents = ids[5], 700
	insert(a, income, last, previous, next, earliest)
	insert(b, foreign)
	before := monthProbe{
		Month: month, Items: []monthProbeItem{last, income, first},
		Totals: monthProbeTotals{IncomeCents: 5000, ExpenseCents: 4000, BalanceCents: 1000},
	}
	assertMonth(a, month, before)
	assertMonth(b, month, monthProbe{
		Month: month, Items: []monthProbeItem{foreign},
		Totals: monthProbeTotals{ExpenseCents: 700, BalanceCents: -700},
	})
	assertMonth(a, month+"&categoryId=income-salary", monthProbe{
		Month: month, Items: []monthProbeItem{income},
		Totals: monthProbeTotals{IncomeCents: 5000, BalanceCents: 5000},
	})
	assertMonth(a, month+"&categoryId=expense-food", monthProbe{
		Month: month, Items: []monthProbeItem{first},
		Totals: monthProbeTotals{ExpenseCents: 3590, BalanceCents: -3590},
	})
	assertMonth(a, "0001-01", monthProbe{
		Month: "0001-01", Items: []monthProbeItem{earliest},
		Totals: monthProbeTotals{ExpenseCents: 3590, BalanceCents: -3590},
	})
	t.Log("verified two-account isolation, month boundaries, both sort keys and category totals")

	concurrent := last
	concurrent.ID = ids[6]
	after := monthProbe{
		Month: month, Items: []monthProbeItem{concurrent, last, income, first},
		Totals: monthProbeTotals{IncomeCents: 5000, ExpenseCents: 4410, BalanceCents: 590},
	}
	ready, commit := make(chan struct{}), make(chan struct{})
	done := make(chan error, 1)
	go func() {
		done <- db.WithIdentity(ctx, pool, a.id, func(tx *sql.Tx) error {
			if err := insertMonthProbe(ctx, tx, concurrent); err != nil {
				return err
			}
			close(ready)
			select {
			case <-commit:
				return nil
			case <-ctx.Done():
				return ctx.Err()
			}
		})
	}()
	select {
	case <-ready:
	case err := <-done:
		t.Fatalf("could not stage concurrent insert: %v", err)
	case <-ctx.Done():
		t.Fatal("timed out staging concurrent insert")
	}
	assertMonth(a, month, before)
	close(commit)
	got := getMonthProbe(t, ctx, routes, a, month)
	if !reflect.DeepEqual(got, before) && !reflect.DeepEqual(got, after) {
		t.Fatalf("monthly list and totals disagree around concurrent commit: %+v", got)
	}
	if err := <-done; err != nil {
		t.Fatalf("concurrent insert did not commit: %v", err)
	}
	assertMonth(a, month, after)
	t.Log("verified coherent list and totals before, around and after a concurrent commit")
}

func insertMonthProbe(ctx context.Context, tx *sql.Tx, item monthProbeItem) error {
	_, err := tx.ExecContext(
		ctx,
		`INSERT INTO public.transactions(id, kind, description, amount_cents, occurred_on, category_id)
		 VALUES ($1, $2, $3, $4, $5::date, $6)`,
		item.ID,
		item.Kind,
		item.Description,
		item.AmountCents,
		item.OccurredOn,
		item.CategoryID,
	)
	return err
}

func getMonthProbe(
	t *testing.T,
	ctx context.Context,
	routes http.Handler,
	account expenseProbeAccount,
	query string,
) monthProbe {
	t.Helper()
	req := httptest.NewRequestWithContext(ctx, http.MethodGet, "/v1/monthly?month="+query, nil)
	req.Header.Set("Authorization", "Bearer "+account.token)
	res := httptest.NewRecorder()
	routes.ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatalf("monthly probe returned HTTP %d, want 200", res.Code)
	}
	var month monthProbe
	decoder := json.NewDecoder(res.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&month); err != nil {
		t.Fatalf("decoding monthly probe: %v", err)
	}
	return month
}
