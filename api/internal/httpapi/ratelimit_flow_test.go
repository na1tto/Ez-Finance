package httpapi

import (
	"bytes"
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/finance"
)

const (
	limitedID      = "41992281-26da-4400-89cc-52117832c18e"
	limitedOpID    = "569f0829-97da-4ada-863a-49acc091a8cc"
	limitedFields  = `"kind":"expense","description":"x","occurredOn":"2000-01-01","amountCents":1,"categoryId":"expense-food"`
	rateLimitedRaw = `{"code":"rate_limited"}`
)

// limitedApp counts Auth and store calls behind small, fake-clocked limits.
type limitedApp struct {
	handler  http.Handler
	verified atomic.Int64
	stored   atomic.Int64
	logs     *bytes.Buffer
}

func newLimitedApp(t *testing.T, limits RateLimits) *limitedApp {
	t.Helper()
	app := &limitedApp{logs: &bytes.Buffer{}}
	receipt := func(context.Context, string, finance.Operation) (finance.OperationReceipt, error) {
		app.stored.Add(1)
		return finance.OperationReceipt{}, finance.ErrTransactionNotFound
	}
	create := func(_ context.Context, _ string, tx finance.Transaction) (finance.Transaction, bool, error) {
		app.stored.Add(1)
		return tx, true, nil
	}
	app.handler = New(Dependencies{
		Logger:        slog.New(slog.NewTextHandler(app.logs, nil)),
		ProbeDatabase: func(context.Context) string { return "" },
		VerifySession: func(_ context.Context, values []string) (string, error) {
			app.verified.Add(1)
			// The token names the subject, so tests can vary case and users.
			if len(values) != 1 || values[0] == "Bearer " {
				return "", auth.ErrInvalidSession
			}
			return strings.TrimPrefix(values[0], "Bearer "), nil
		},
		CreateExpense: create,
		CreateIncome:  create,
		GetMonth: func(_ context.Context, _ string, f finance.MonthFilter) (finance.Month, error) {
			app.stored.Add(1)
			return finance.Month{Month: f.Month}, nil
		},
		GetTransaction: func(context.Context, string, string) (finance.Transaction, error) {
			app.stored.Add(1)
			return finance.Transaction{}, finance.ErrTransactionNotFound
		},
		GetOperationReceipt: receipt,
		DeleteTransaction:   receipt,
		ReplaceTransaction: func(context.Context, string, finance.Replacement) (finance.OperationReceipt, error) {
			app.stored.Add(1)
			return finance.OperationReceipt{}, finance.ErrTransactionNotFound
		},
		RateLimits: &limits,
	}).Routes()
	return app
}

func (a *limitedApp) do(t *testing.T, method, path, subject, remote string) *httptest.ResponseRecorder {
	t.Helper()
	body := ""
	switch method {
	case http.MethodPost:
		body = `{"id":"` + limitedID + `",` + strings.Replace(limitedFields, `"kind":"expense",`, "", 1) + `}`
	case http.MethodPut:
		body = `{` + limitedFields + `}`
	}
	req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
	req.RemoteAddr = remote
	req.Header.Set("Authorization", "Bearer "+subject)
	if method == http.MethodPut || method == http.MethodDelete {
		req.Header.Set("X-Operation-Id", limitedOpID)
	}
	w := httptest.NewRecorder()
	a.handler.ServeHTTP(w, req)
	return w
}

func assertRateLimited(t *testing.T, w *httptest.ResponseRecorder) {
	t.Helper()
	retry, err := strconv.Atoi(w.Header().Get("Retry-After"))
	if w.Code != http.StatusTooManyRequests || err != nil || retry < 1 ||
		w.Header().Get("Content-Type") != "application/json" ||
		w.Header().Get("Cache-Control") != "no-store" ||
		w.Header().Get("X-Request-ID") == "" ||
		strings.TrimSpace(w.Body.String()) != rateLimitedRaw {
		t.Fatalf("got HTTP %d %v %s; want 429 rate_limited with Retry-After >= 1", w.Code, w.Header(), w.Body)
	}
}

func TestRateLimitIPBeforeSession(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	app := newLimitedApp(t, RateLimits{IP: NewRateLimiter(RateRule{PerMinute: 1, Burst: 2}, 8, clock.Now)})
	for range 2 {
		if w := app.do(t, http.MethodGet, "/v1/monthly?month=2000-01", "user-a", "203.0.113.7:1"); w.Code != 200 {
			t.Fatalf("within burst: HTTP %d", w.Code)
		}
	}
	w := app.do(t, http.MethodPost, "/v1/expenses", "user-b", "203.0.113.7:2")
	assertRateLimited(t, w)
	if w.Header().Get("Retry-After") != "60" {
		t.Fatalf("Retry-After %q; want 60", w.Header().Get("Retry-After"))
	}
	if app.verified.Load() != 2 || app.stored.Load() != 2 {
		t.Fatalf("limited IP reached Auth or the store: %d verifications, %d store calls",
			app.verified.Load(), app.stored.Load())
	}
	// Another IP keeps its own bucket; probes are never limited.
	if w := app.do(t, http.MethodGet, "/v1/monthly?month=2000-01", "user-a", "198.51.100.9:1"); w.Code != 200 {
		t.Fatalf("other IP: HTTP %d", w.Code)
	}
	for _, path := range []string{"/v1/health", "/v1/ready"} {
		for range 3 {
			if w := app.do(t, http.MethodGet, path, "", "203.0.113.7:1"); w.Code == http.StatusTooManyRequests {
				t.Fatalf("%s was rate limited", path)
			}
		}
	}
	if strings.Contains(app.logs.String(), "203.0.113.7") {
		t.Fatal("logs carry the client IP")
	}
}

func TestRateLimitIPUsesTrustedProxy(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	app := newLimitedApp(t, RateLimits{
		TrustedProxyHops: 1,
		IP:               NewRateLimiter(RateRule{PerMinute: 1, Burst: 1}, 8, clock.Now),
	})
	request := func(xff string) int {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/monthly?month=2000-01", nil)
		req.RemoteAddr = "10.0.0.1:1"
		req.Header.Set("Authorization", "Bearer user-a")
		req.Header.Set("X-Forwarded-For", xff)
		w := httptest.NewRecorder()
		app.handler.ServeHTTP(w, req)
		return w.Code
	}
	if code := request("1.1.1.1, 203.0.113.7"); code != 200 {
		t.Fatalf("first request: HTTP %d", code)
	}
	// Rotating the spoofable left entry does not escape the bucket.
	if code := request("2.2.2.2, 203.0.113.7"); code != http.StatusTooManyRequests {
		t.Fatalf("spoofed entry escaped the limit: HTTP %d", code)
	}
	// A different client behind the same proxy is not limited.
	if code := request("198.51.100.9"); code != 200 {
		t.Fatalf("other client: HTTP %d", code)
	}
}

func TestRateLimitSubjectSeparatesReadAndWrite(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	app := newLimitedApp(t, RateLimits{
		Read:  NewRateLimiter(RateRule{PerMinute: 1, Burst: 2}, 8, clock.Now),
		Write: NewRateLimiter(RateRule{PerMinute: 1, Burst: 3}, 8, clock.Now),
	})
	const ip = "203.0.113.7:1"
	reads := []string{"/v1/monthly?month=2000-01", "/v1/transactions/" + limitedID}
	for i, path := range reads {
		// The subject is case-insensitive: both spellings share one bucket.
		subject := []string{"User-A", "user-a"}[i]
		if w := app.do(t, http.MethodGet, path, subject, ip); w.Code == http.StatusTooManyRequests {
			t.Fatalf("read %d limited", i)
		}
	}
	before := app.stored.Load()
	assertRateLimited(t, app.do(t, http.MethodGet, reads[0], "USER-A", ip))
	assertRateLimited(t, app.do(t, http.MethodGet, reads[1], "user-a", ip))
	if app.stored.Load() != before {
		t.Fatal("a limited read reached the store")
	}
	// Writes have their own bucket, untouched by the reads above.
	writes := [][2]string{
		{http.MethodPost, "/v1/expenses"},
		{http.MethodPut, "/v1/transactions/" + limitedID},
		{http.MethodDelete, "/v1/transactions/" + limitedID},
	}
	for _, op := range writes {
		if w := app.do(t, op[0], op[1], "user-a", ip); w.Code == http.StatusTooManyRequests {
			t.Fatalf("%s %s limited by the read bucket", op[0], op[1])
		}
	}
	before = app.stored.Load()
	assertRateLimited(t, app.do(t, http.MethodPost, "/v1/incomes", "USER-A", ip))
	if app.stored.Load() != before {
		t.Fatal("a limited write reached the store")
	}
	// Another user behind the same IP keeps independent read and write buckets.
	if w := app.do(t, http.MethodGet, reads[0], "user-b", ip); w.Code != 200 {
		t.Fatalf("other user read: HTTP %d", w.Code)
	}
	if w := app.do(t, http.MethodPost, "/v1/expenses", "user-b", ip); w.Code == http.StatusTooManyRequests {
		t.Fatalf("other user write: HTTP %d", w.Code)
	}
	// Time refills the bucket.
	clock.Advance(time.Minute)
	if w := app.do(t, http.MethodGet, reads[0], "user-a", ip); w.Code != 200 {
		t.Fatalf("after refill: HTTP %d", w.Code)
	}
	if strings.Contains(strings.ToLower(app.logs.String()), "user-a") {
		t.Fatal("logs carry the subject")
	}
}

func TestRateLimitSessionErrorsPreserved(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	limiter := NewRateLimiter(RateRule{PerMinute: 1, Burst: 1}, 8, clock.Now)
	app := newLimitedApp(t, RateLimits{IP: limiter, Read: limiter, Write: limiter})
	// Within the IP limit, an invalid session keeps its 401 and challenge.
	w := app.do(t, http.MethodGet, "/v1/monthly?month=2000-01", "", "203.0.113.7:1")
	if w.Code != http.StatusUnauthorized || w.Header().Get("WWW-Authenticate") != "Bearer" {
		t.Fatalf("invalid session: HTTP %d challenge %q", w.Code, w.Header().Get("WWW-Authenticate"))
	}
	// Failed sessions still spend the IP budget, so guessing cannot flood Auth.
	assertRateLimited(t, app.do(t, http.MethodGet, "/v1/monthly?month=2000-01", "", "203.0.113.7:1"))
	if app.verified.Load() != 1 || app.stored.Load() != 0 {
		t.Fatalf("got %d verifications, %d store calls", app.verified.Load(), app.stored.Load())
	}
}

func TestRateLimitCapacityFailsClosed(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	app := newLimitedApp(t, RateLimits{IP: NewRateLimiter(RateRule{PerMinute: 60, Burst: 5}, 1, clock.Now)})
	if w := app.do(t, http.MethodGet, "/v1/monthly?month=2000-01", "user-a", "203.0.113.7:1"); w.Code != 200 {
		t.Fatalf("first client: HTTP %d", w.Code)
	}
	w := app.do(t, http.MethodGet, "/v1/monthly?month=2000-01", "user-b", "198.51.100.9:1")
	assertRateLimited(t, w)
	logs := app.logs.String()
	if !strings.Contains(logs, "capacity_exhausted") || !strings.Contains(logs, "layer=ip") {
		t.Fatalf("missing capacity warning: %s", logs)
	}
	for _, private := range []string{"198.51.100.9", "203.0.113.7", "user-b", "Bearer"} {
		if strings.Contains(logs, private) {
			t.Fatalf("capacity warning leaks %q: %s", private, logs)
		}
	}
	// The active bucket is not evicted: the first client is still served.
	if w := app.do(t, http.MethodGet, "/v1/monthly?month=2000-01", "user-a", "203.0.113.7:1"); w.Code != 200 {
		t.Fatalf("active client evicted: HTTP %d", w.Code)
	}
}

func TestZeroDependenciesAreUnlimited(t *testing.T) {
	t.Parallel()
	app := New(Dependencies{Logger: slog.New(slog.DiscardHandler)}).Routes()
	for range 3 {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/health", nil)
		w := httptest.NewRecorder()
		app.ServeHTTP(w, req)
		if w.Code != 200 {
			t.Fatalf("HTTP %d", w.Code)
		}
	}
	h := New(Dependencies{RateLimits: &RateLimits{}})
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/v1/expenses", nil)
	w := httptest.NewRecorder()
	if !h.allowClient(w, req) || !h.allowSubject(w, req, "user-a") {
		t.Fatal("nil limiters must allow")
	}
}

func TestRateLimitCapacityWithoutLogger(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	h := New(Dependencies{RateLimits: &RateLimits{IP: NewRateLimiter(RateRule{PerMinute: 60, Burst: 5}, 1, clock.Now)}})
	for i, remote := range []string{"203.0.113.7:1", "198.51.100.9:1"} {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/monthly", nil)
		req.RemoteAddr = remote
		w := httptest.NewRecorder()
		if allowed := h.allowClient(w, req); allowed != (i == 0) {
			t.Fatalf("request %d: allowed=%v HTTP %d", i, allowed, w.Code)
		}
		if i == 1 && w.Code != http.StatusTooManyRequests {
			t.Fatalf("full limiter without logger: HTTP %d", w.Code)
		}
	}
}
