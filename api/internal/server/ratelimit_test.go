package server

import (
	"database/sql"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
)

const (
	limitUserA = "41992281-26da-4400-89cc-52117832c18e"
	limitUserB = "569f0829-97da-4ada-863a-49acc091a8cc"
)

func TestDefaultRateLimitConfig(t *testing.T) {
	want := RateLimitConfig{
		TrustedProxyHops: 0,
		IP:               RateLimitRule{PerMinute: 300, Burst: 100},
		Read:             RateLimitRule{PerMinute: 120, Burst: 30},
		Write:            RateLimitRule{PerMinute: 120, Burst: 100},
	}
	if got := DefaultRateLimitConfig(); got != want {
		t.Fatalf("got %+v; want %+v", got, want)
	}
}

// limitedRoutes composes the real routes, Auth client and a closed pool behind
// tight limits, counting the Auth calls.
func limitedRoutes(t *testing.T, cfg RateLimitConfig) (http.Handler, *atomic.Int64) {
	t.Helper()
	var calls atomic.Int64
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		// The token "x.<subject>.y" names one of the fixture subjects.
		token := r.Header.Get("Authorization")
		for _, subject := range []string{limitUserA, strings.ToUpper(limitUserA), limitUserB} {
			if strings.Contains(token, "."+subject+".") {
				if _, err := io.WriteString(w, `{"id":"`+subject+`"}`); err != nil {
					t.Error("could not write fixture Auth response")
				}
				return
			}
		}
		w.WriteHeader(http.StatusUnauthorized)
	}))
	t.Cleanup(upstream.Close)
	sessions, err := auth.New(upstream.URL, "fixture", 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	pool, err := sql.Open("postgres", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := pool.Close(); err != nil {
		t.Fatal(err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return WithWeb(RoutesWithConfig(logger, sessions, db.NewStore(pool), cfg), testSite(), testWebConfig()), &calls
}

func limitedRequest(t *testing.T, h http.Handler, method, target, subject, remote string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), method, target, nil)
	req.RemoteAddr = remote
	if subject != "" {
		req.Header.Set("Authorization", "Bearer x."+subject+".y")
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

func assertTooManyRequests(t *testing.T, w *httptest.ResponseRecorder) {
	t.Helper()
	retry, err := strconv.Atoi(w.Header().Get("Retry-After"))
	if w.Code != http.StatusTooManyRequests || err != nil || retry < 1 ||
		w.Header().Get("Cache-Control") != noStore ||
		strings.TrimSpace(w.Body.String()) != `{"code":"rate_limited"}` {
		t.Fatalf("got HTTP %d %v %s; want 429 rate_limited", w.Code, w.Header(), w.Body)
	}
}

func TestRoutesWithConfigLimitsIPBeforeAuth(t *testing.T) {
	const user = limitUserA
	cfg := DefaultRateLimitConfig()
	cfg.TrustedProxyHops = 1
	cfg.IP = RateLimitRule{PerMinute: 1, Burst: 2}
	h, calls := limitedRoutes(t, cfg)
	for range 2 {
		// The closed pool answers 503 after Auth.
		if w := limitedRequest(t, h, "GET", "/v1/monthly?month=2000-01", user, "10.0.0.1:1"); w.Code != 503 {
			t.Fatalf("within burst: HTTP %d %s", w.Code, w.Body)
		}
	}
	assertTooManyRequests(t, limitedRequest(t, h, "DELETE", "/v1/transactions/"+user, user, "10.0.0.1:1"))
	if calls.Load() != 2 {
		t.Fatalf("limited IP reached Auth: %d calls", calls.Load())
	}
	// Probes and the SPA are never limited.
	for _, target := range []string{"/v1/health", "/v1/ready", "/", "/assets/index-abc123.js", "/resumo"} {
		for range 3 {
			if w := limitedRequest(t, h, "GET", target, "", "10.0.0.1:1"); w.Code == http.StatusTooManyRequests {
				t.Fatalf("%s was rate limited", target)
			}
		}
	}
}

func TestRoutesWithConfigLimitsSubject(t *testing.T) {
	const userA, userB = limitUserA, limitUserB
	cfg := DefaultRateLimitConfig()
	cfg.Read = RateLimitRule{PerMinute: 1, Burst: 1}
	cfg.Write = RateLimitRule{PerMinute: 1, Burst: 1}
	h, _ := limitedRoutes(t, cfg)
	const ip = "203.0.113.7:1"
	if w := limitedRequest(t, h, "GET", "/v1/monthly?month=2000-01", userA, ip); w.Code != 503 {
		t.Fatalf("first read: HTTP %d", w.Code)
	}
	// Case does not open a new bucket.
	assertTooManyRequests(t, limitedRequest(t, h, "GET", "/v1/transactions/"+userA, strings.ToUpper(userA), ip))
	// The write bucket is separate; the closed pool answers 400 before I/O for an empty body.
	if w := limitedRequest(t, h, "POST", "/v1/expenses", userA, ip); w.Code != 400 {
		t.Fatalf("first write: HTTP %d", w.Code)
	}
	assertTooManyRequests(t, limitedRequest(t, h, "PUT", "/v1/transactions/"+userA, userA, ip))
	// A second user behind the same IP is not affected.
	if w := limitedRequest(t, h, "GET", "/v1/monthly?month=2000-01", userB, ip); w.Code != 503 {
		t.Fatalf("other user: HTTP %d", w.Code)
	}
}
