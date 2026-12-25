package server

import (
	"bytes"
	"crypto/tls"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

const (
	hstsValue = "max-age=31536000"
	secret    = "DO_NOT_LOG_FIXTURE"
)

func TestWebSecurityHeaders(t *testing.T) {
	const before = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'"
	const after = "; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
	for origin, policy := range map[string]string{
		"":                            before + after,
		"https://project.example.com": before + " https://project.example.com" + after,
	} {
		h := WithWeb(apiMarker(), testSite(), WebConfig{Logger: slog.New(slog.DiscardHandler), ConnectOrigin: origin})
		for _, tc := range []struct {
			method, target string
			status         int
		}{
			{http.MethodGet, "/", 200}, {http.MethodGet, "/auth/callback", 200}, {http.MethodHead, "/", 200},
			{http.MethodGet, "/assets/index-abc123.js", 200}, {http.MethodGet, "/assets/missing.js", 404},
			{http.MethodPost, "/", 405},
		} {
			w := serve(t, h, tc.method, tc.target)
			if w.Code != tc.status {
				t.Errorf("%s %s: HTTP %d, want %d", tc.method, tc.target, w.Code, tc.status)
			}
			for name, want := range map[string]string{
				"Content-Security-Policy": policy,
				"X-Content-Type-Options":  "nosniff",
				"X-Frame-Options":         "DENY",
				"Referrer-Policy":         "no-referrer",
			} {
				if got := w.Header().Values(name); len(got) != 1 || got[0] != want {
					t.Errorf("%s %s: %s = %q, want %q", tc.method, tc.target, name, got, want)
				}
			}
		}
		// The API keeps its own policy.
		if w := serve(t, h, http.MethodGet, "/v1/health"); w.Header().Get("Content-Security-Policy") != "" {
			t.Error("the SPA policy leaked into /v1")
		}
	}
}

func TestStrictTransportSecurity(t *testing.T) {
	for _, tc := range []struct {
		name  string
		hops  int
		tls   bool
		proto []string
		want  string
	}{
		{name: "local HTTP"},
		{name: "local HTTP with an untrusted header", proto: []string{"https"}},
		{name: "direct TLS", tls: true, want: hstsValue},
		{name: "proxy over HTTPS", hops: 1, proto: []string{"https"}, want: hstsValue},
		{name: "proxy over HTTP", hops: 1, proto: []string{"http"}},
		{name: "proxy without the header", hops: 1},
		{name: "ambiguous header", hops: 1, proto: []string{"https", "http"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := WithHSTS(WithWeb(apiMarker(), testSite(), testWebConfig()), tc.hops)
			for _, target := range []string{"/", "/missing.js", "/v1/health"} {
				req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, target, nil)
				if tc.tls {
					req.TLS = &tls.ConnectionState{}
				}
				for _, value := range tc.proto {
					req.Header.Add("X-Forwarded-Proto", value)
				}
				w := httptest.NewRecorder()
				h.ServeHTTP(w, req)
				if got := w.Header().Get("Strict-Transport-Security"); got != tc.want {
					t.Errorf("%s: got %q, want %q", target, got, tc.want)
				}
			}
		})
	}
}

// brokenFS panics when a file is opened or, with onRead, after the headers were sent.
type brokenFS struct {
	fs.FS
	onRead bool
	value  any
}

func (b brokenFS) Open(name string) (fs.File, error) {
	if !b.onRead {
		panic(b.value)
	}
	file, err := b.FS.Open(name)
	return brokenFile{File: file, value: b.value}, err
}

type brokenFile struct {
	fs.File
	value any
}

func (f brokenFile) Read([]byte) (int, error)       { panic(f.value) }
func (f brokenFile) Seek(int64, int) (int64, error) { return 1, nil }

func serveBroken(t *testing.T, site fs.FS, logger *slog.Logger) (w *httptest.ResponseRecorder, value any) {
	t.Helper()
	w = httptest.NewRecorder()
	defer func() { value = recover() }()
	WithWeb(apiMarker(), site, WebConfig{Logger: logger}).ServeHTTP(w,
		httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/assets/index-abc123.js?token_hash="+secret, nil))
	return w, nil
}

func TestWebRecoversFromPanic(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logs, nil))
	w, value := serveBroken(t, brokenFS{FS: testSite(), value: secret}, logger)
	if value != nil || w.Code != http.StatusInternalServerError || w.Body.String() != "Internal Server Error\n" ||
		w.Header().Get("Cache-Control") != noStore || w.Header().Get("Content-Security-Policy") == "" {
		t.Fatalf("panic=%v HTTP %d %v %q", value, w.Code, w.Header(), w.Body)
	}
	if id := w.Header().Get("X-Request-ID"); id == "" ||
		!strings.Contains(logs.String(), `"msg":"panic recovered","request_id":"`+id+`"`) || strings.Contains(logs.String(), secret) {
		t.Fatalf("unexpected log: %s", logs.String())
	}

	logs.Reset()
	w, value = serveBroken(t, brokenFS{FS: testSite(), onRead: true, value: secret}, logger)
	if err, ok := value.(error); !ok || !errors.Is(err, http.ErrAbortHandler) || strings.Contains(w.Body.String(), "Error") {
		t.Fatalf("started response: panic=%v body=%q, want an abort without a second answer", value, w.Body)
	}
	if !strings.Contains(logs.String(), "panic recovered") || strings.Contains(logs.String(), secret) {
		t.Fatalf("unexpected log: %s", logs.String())
	}

	logs.Reset()
	_, value = serveBroken(t, brokenFS{FS: testSite(), value: http.ErrAbortHandler}, logger)
	if err, ok := value.(error); !ok || !errors.Is(err, http.ErrAbortHandler) || strings.Contains(logs.String(), "panic recovered") {
		t.Fatalf("deliberate abort: panic=%v log=%s", value, logs.String())
	}
}

func TestWebLogsOnlyFailures(t *testing.T) {
	var logs bytes.Buffer
	h := WithWeb(apiMarker(), fstest.MapFS{"index.html": testSite()["index.html"]},
		WebConfig{Logger: slog.New(slog.NewJSONHandler(&logs, nil))})
	serve(t, h, http.MethodGet, "/auth/callback?token_hash="+secret)
	if logs.Len() != 0 {
		t.Fatalf("a successful page was logged: %s", logs.String())
	}
	for status, req := range map[string][2]string{
		"404": {http.MethodGet, "/auth/" + secret + ".js?token_hash=" + secret},
		"405": {http.MethodPost, "/auth/callback?token_hash=" + secret},
	} {
		logs.Reset()
		w := serve(t, h, req[0], req[1])
		line := logs.String()
		if strings.Count(line, "\n") != 1 || !strings.Contains(line, `"status":`+status) ||
			!strings.Contains(line, `"request_id":"`+w.Header().Get("X-Request-ID")+`"`) {
			t.Errorf("%s: unexpected log %q", status, line)
		}
		// httptest requests come from 192.0.2.1.
		for _, private := range []string{secret, "token_hash", "callback", "/auth", "192.0.2.1"} {
			if strings.Contains(line, private) {
				t.Errorf("%s: log exposes %q: %s", status, private, line)
			}
		}
	}
}
