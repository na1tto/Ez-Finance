package server

import (
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"ez-finance/api/internal/httpapi"
)

const (
	indexHTML  = `<!doctype html><div id="root"></div>`
	apiHandler = "api"
	noStore    = "no-store"
)

func testSite() fstest.MapFS {
	return fstest.MapFS{
		"index.html":                     {Data: []byte(indexHTML)},
		"assets/index-abc123.js":         {Data: []byte("console.log(1)")},
		"licenses/inter.txt":             {Data: []byte("license")},
		"assets/fonts/inter-latin.woff2": {Data: []byte("font")},
	}
}

func testWebConfig() WebConfig {
	return WebConfig{Logger: slog.New(slog.DiscardHandler)}
}

func apiMarker() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("X-Test-Handler", apiHandler)
		w.WriteHeader(http.StatusTeapot)
	})
}

func serve(t *testing.T, h http.Handler, method, target string) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), method, target, nil))
	return w
}

func TestWithWebSendsEveryV1PathToTheAPI(t *testing.T) {
	h := WithWeb(apiMarker(), testSite(), testWebConfig())
	for _, target := range []string{
		"/v1", "/v1/", "/v1/health", "/v1/unknown", "/v1/unknown.js", "/v1/assets/index-abc123.js",
		"/v1/transactions/x?month=2000-01", "/x/../v1/health",
	} {
		for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodDelete} {
			if w := serve(t, h, method, target); w.Header().Get("X-Test-Handler") != apiHandler {
				t.Errorf("%s %s did not reach the API (status %d)", method, target, w.Code)
			}
		}
	}
	for _, target := range []string{"/v1x", "/v10/health", "/api/v1"} {
		if w := serve(t, h, http.MethodGet, target); w.Header().Get("X-Test-Handler") == apiHandler {
			t.Errorf("%s reached the API outside /v1", target)
		}
	}
}

func TestWithWebFallsBackToIndexOnlyForNavigation(t *testing.T) {
	h := WithWeb(apiMarker(), testSite(), testWebConfig())
	for _, target := range []string{"/", "/index.html", "/diagnostico", "/diagnostico/", "/auth/callback?token_hash=x", "/a/b/c", "/assets"} {
		w := serve(t, h, http.MethodGet, target)
		if w.Code != http.StatusOK || w.Body.String() != indexHTML {
			t.Errorf("GET %s: status %d, body %q", target, w.Code, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != revalidateCache {
			t.Errorf("GET %s: Cache-Control %q", target, got)
		}
		if !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
			t.Errorf("GET %s: Content-Type %q", target, w.Header().Get("Content-Type"))
		}
	}
	for _, target := range []string{"/assets/missing.js", "/assets/sub/page", "/favicon.ico", "/robots.txt", "/x/app.css"} {
		w := serve(t, h, http.MethodGet, target)
		if w.Code != http.StatusNotFound || strings.Contains(w.Body.String(), "root") {
			t.Errorf("GET %s: status %d, body %q", target, w.Code, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != noStore {
			t.Errorf("GET %s: Cache-Control %q", target, got)
		}
	}
}

func TestWithWebCachesOnlyHashedAssets(t *testing.T) {
	h := WithWeb(apiMarker(), testSite(), testWebConfig())
	for target, cache := range map[string]string{
		"/assets/index-abc123.js":         immutableCache,
		"/assets/fonts/inter-latin.woff2": immutableCache,
		"/licenses/inter.txt":             revalidateCache,
	} {
		w := serve(t, h, http.MethodGet, target)
		if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != cache {
			t.Errorf("GET %s: status %d, Cache-Control %q", target, w.Code, w.Header().Get("Cache-Control"))
		}
		if w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("X-Frame-Options") != "DENY" {
			t.Errorf("GET %s: missing security headers", target)
		}
	}
	if w := serve(t, h, http.MethodGet, "/assets/index-abc123.js"); !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
		t.Errorf("asset Content-Type %q", w.Header().Get("Content-Type"))
	}
}

func TestWithWebAcceptsOnlyReads(t *testing.T) {
	h := WithWeb(apiMarker(), testSite(), testWebConfig())
	if w := serve(t, h, http.MethodHead, "/diagnostico"); w.Code != http.StatusOK || w.Body.Len() != 0 {
		t.Errorf("HEAD: status %d, %d body bytes", w.Code, w.Body.Len())
	}
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodDelete} {
		w := serve(t, h, method, "/")
		if w.Code != http.StatusMethodNotAllowed || w.Header().Get("Allow") != "GET, HEAD" {
			t.Errorf("%s /: status %d, Allow %q", method, w.Code, w.Header().Get("Allow"))
		}
	}
}

func TestWithWebWithoutSiteKeepsTheAPIAlone(t *testing.T) {
	api := apiMarker()
	if w := serve(t, WithWeb(api, nil, testWebConfig()), http.MethodGet, "/"); w.Header().Get("X-Test-Handler") != apiHandler {
		t.Fatal("without a site every request must reach the API")
	}
}

func TestWithWebKeepsTheAPIContractForUnknownRoutes(t *testing.T) {
	api := httpapi.New(httpapi.Dependencies{Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}).Routes()
	h := WithWeb(api, testSite(), testWebConfig())
	for _, target := range []string{"/v1", "/v1/unknown", "/v1/diagnostico"} {
		w := serve(t, h, http.MethodGet, target)
		if w.Code != http.StatusNotFound || strings.Contains(w.Header().Get("Content-Type"), "html") || strings.Contains(w.Body.String(), "root") {
			t.Errorf("GET %s: status %d, Content-Type %q", target, w.Code, w.Header().Get("Content-Type"))
		}
		if got := w.Header().Get("Cache-Control"); got != noStore {
			t.Errorf("GET %s: Cache-Control %q", target, got)
		}
	}
	if w := serve(t, h, http.MethodPost, "/v1/health"); w.Code != http.StatusMethodNotAllowed || w.Header().Get("Cache-Control") != noStore {
		t.Errorf("POST /v1/health: status %d, Cache-Control %q", w.Code, w.Header().Get("Cache-Control"))
	}
}

func TestCheckWeb(t *testing.T) {
	if err := CheckWeb(testSite()); err != nil {
		t.Fatal(err)
	}
	for name, site := range map[string]fstest.MapFS{
		"empty":       {},
		"index dir":   {"index.html/x": {Data: []byte("x")}},
		"assets only": {"assets/a.js": {Data: []byte("x")}},
	} {
		if err := CheckWeb(site); !errors.Is(err, ErrNoIndex) {
			t.Errorf("%s: got %v", name, err)
		}
	}
}
