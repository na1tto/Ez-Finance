package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http/httptest"
	"testing"
)

func TestPublicDiagnosticRoutes(t *testing.T) {
	nextReason := "connection_error"
	var probes int
	routes := New(Dependencies{
		Logger: slog.New(slog.NewJSONHandler(io.Discard, nil)),
		ProbeDatabase: func(context.Context) string {
			probes++
			return nextReason
		},
	}).Routes()
	for _, tc := range []struct {
		path   string
		code   int
		status string
	}{
		{path: "/v1/health", code: 200, status: "ok"},
		{path: "/v1/ready", code: 503, status: "unavailable"},
		{path: "/v1/ready", code: 200, status: "ready"},
	} {
		t.Run(tc.status, func(t *testing.T) {
			if tc.status == "ready" {
				nextReason = ""
			}
			w := httptest.NewRecorder()
			routes.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), "GET", tc.path, nil))
			var body map[string]string
			if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			if w.Code != tc.code || len(body) != 1 || body["status"] != tc.status {
				t.Fatalf("unexpected response: %d %v", w.Code, body)
			}
			if got, want := w.Body.String(), `{"status":"`+tc.status+`"}`+"\n"; got != want {
				t.Errorf("body = %q, want %q", got, want)
			}
			if w.Header().Get("Content-Type") != wantJSONContentType || w.Header().Get("Cache-Control") != wantNoStore {
				t.Errorf("unexpected response headers: %v", w.Header())
			}
			if w.Header().Get("X-Request-ID") == "" {
				t.Error("missing server-generated request ID")
			}
		})
	}
	if probes != 2 {
		t.Errorf("got %d probes, want one for each readiness request and none for health", probes)
	}
}
