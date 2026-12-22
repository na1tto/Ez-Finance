package httpapi

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"ez-finance/api/internal/finance"
)

const panicSecret = "DO_NOT_LOG_FIXTURE"

// panickingApp runs fail inside the monthly operation, after the session check.
func panickingApp(logs io.Writer, fail func()) http.Handler {
	return New(Dependencies{
		Logger:        slog.New(slog.NewJSONHandler(logs, nil)),
		VerifySession: func(context.Context, []string) (string, error) { return limitSubject, nil },
		GetMonth: func(context.Context, string, finance.MonthFilter) (finance.Month, error) {
			fail()
			return finance.Month{}, nil
		},
	}).Routes()
}

func TestPanicBecomesUnavailable(t *testing.T) {
	var logs bytes.Buffer
	app := panickingApp(&logs, func() { panic(errors.New(panicSecret)) })
	res := httptest.NewRecorder()
	app.ServeHTTP(res, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/monthly?month=2000-01", nil))
	if res.Code != http.StatusServiceUnavailable || res.Body.String() != `{"code":"unavailable"}`+"\n" ||
		res.Header().Get("Content-Type") != wantJSONContentType || res.Header().Get("Cache-Control") != wantNoStore {
		t.Fatalf("HTTP %d %v %s, want the unavailable contract", res.Code, res.Header(), res.Body)
	}
	id := res.Header().Get("X-Request-ID")
	if id == "" || !strings.Contains(logs.String(), `"msg":"panic recovered","request_id":"`+id+`"`) {
		t.Fatalf("panic log lacks the fixed label and request ID: %s", logs.String())
	}
	if !strings.Contains(logs.String(), `"status":503`) || strings.Contains(logs.String(), panicSecret) {
		t.Fatalf("unexpected request log: %s", logs.String())
	}
}

func TestPanicAfterResponseStarted(t *testing.T) {
	var logs bytes.Buffer
	h := New(Dependencies{Logger: slog.New(slog.NewJSONHandler(&logs, nil))})
	handler := h.requestLoggerMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "partial")
		panic(panicSecret)
	}))
	res := httptest.NewRecorder()
	got := servePanic(t, handler, res)
	// Aborting tells the client the answer is incomplete instead of ending it normally.
	if err, ok := got.(error); !ok || !errors.Is(err, http.ErrAbortHandler) {
		t.Fatalf("panic = %v, want http.ErrAbortHandler", got)
	}
	if res.Body.String() != "partial" || res.Code != http.StatusOK {
		t.Fatalf("response was rewritten: HTTP %d %q", res.Code, res.Body)
	}
	if !strings.Contains(logs.String(), "panic recovered") || strings.Contains(logs.String(), panicSecret) {
		t.Fatalf("unexpected log: %s", logs.String())
	}
}

func TestAbortHandlerPropagates(t *testing.T) {
	var logs bytes.Buffer
	res := httptest.NewRecorder()
	got := servePanic(t, panickingApp(&logs, func() { panic(http.ErrAbortHandler) }), res)
	if err, ok := got.(error); !ok || !errors.Is(err, http.ErrAbortHandler) {
		t.Fatalf("panic = %v, want http.ErrAbortHandler", got)
	}
	if res.Body.Len() != 0 || strings.Contains(logs.String(), "panic recovered") {
		t.Fatalf("a deliberate abort was handled as a failure: %q %s", res.Body, logs.String())
	}
}

func servePanic(t *testing.T, h http.Handler, w http.ResponseWriter) (value any) {
	t.Helper()
	defer func() { value = recover() }()
	h.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/v1/monthly?month=2000-01", nil))
	return nil
}

func TestAPISecurityHeaders(t *testing.T) {
	limited := New(Dependencies{
		Logger:     slog.New(slog.DiscardHandler),
		RateLimits: &RateLimits{IP: NewRateLimiter(RateRule{PerMinute: 1, Burst: 1}, 1, nil)},
		VerifySession: func(context.Context, []string) (string, error) {
			return "", fmt.Errorf("fixture")
		},
	}).Routes()
	for _, tc := range []struct {
		method, target string
		status         int
	}{
		{http.MethodGet, "/v1/health", 200},
		{http.MethodGet, "/v1/unknown", 404},
		{http.MethodPost, "/v1/health", 405},
		{http.MethodGet, "/v1/monthly", 503},
		{http.MethodGet, "/v1/monthly", 429},
	} {
		w := httptest.NewRecorder()
		limited.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), tc.method, tc.target, nil))
		if w.Code != tc.status {
			t.Errorf("%s %s: HTTP %d, want %d", tc.method, tc.target, w.Code, tc.status)
		}
		for name, want := range map[string]string{
			"Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
			"X-Content-Type-Options":  "nosniff",
			"Referrer-Policy":         "no-referrer",
			"Cache-Control":           wantNoStore,
		} {
			if got := w.Header().Values(name); len(got) != 1 || got[0] != want {
				t.Errorf("%s %s (%d): %s = %q, want %q", tc.method, tc.target, w.Code, name, got, want)
			}
		}
	}
}
