package httpapi

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestUnknownRoutesAreNotCached(t *testing.T) {
	routes := New(Dependencies{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}).Routes()
	for _, tc := range []struct {
		method, target string
		status         int
	}{
		{http.MethodGet, "/v1/unknown", http.StatusNotFound},
		{http.MethodGet, "/", http.StatusNotFound},
		{http.MethodPost, "/v1/health", http.StatusMethodNotAllowed},
	} {
		w := httptest.NewRecorder()
		routes.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), tc.method, tc.target, nil))
		if w.Code != tc.status || w.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s %s: status %d, Cache-Control %q", tc.method, tc.target, w.Code, w.Header().Get("Cache-Control"))
		}
	}
}
