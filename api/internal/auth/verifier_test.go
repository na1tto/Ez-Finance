package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

const fixtureID = "41992281-26da-4400-89cc-52117832c18e"
const fixtureBearer = "Bearer abc.def.ghi"

func TestVerify(t *testing.T) {
	for _, tc := range []struct {
		name     string
		headers  []string
		upstream int
		body     string
		wantID   string
		wantErr  error
	}{
		{"valid", []string{"bEaReR  abc.def.ghi"}, 200, `{"id":"` + fixtureID + `","email":"ignored"}`, fixtureID, nil},
		{"missing", nil, 0, "", "", ErrInvalidSession},
		{"outer whitespace", []string{"	" + fixtureBearer + " "}, 200, `{"id":"` + fixtureID + `"}`, fixtureID, nil},
		{"tab separator", []string{"Bearer	abc.def.ghi"}, 0, "", "", ErrInvalidSession},
		{"comma joined", []string{fixtureBearer + ", " + fixtureBearer}, 0, "", "", ErrInvalidSession},
		{"wrong scheme", []string{"Basic abc.def.ghi"}, 0, "", "", ErrInvalidSession},
		{"missing token", []string{"Bearer "}, 0, "", "", ErrInvalidSession},
		{"malformed JWT", []string{"Bearer abc"}, 0, "", "", ErrInvalidSession},
		{"extra value", []string{fixtureBearer + " extra"}, 0, "", "", ErrInvalidSession},
		{"duplicate", []string{fixtureBearer, fixtureBearer}, 0, "", "", ErrInvalidSession},
		{"expired", []string{fixtureBearer}, 403, `{"error_code":"bad_jwt","msg":"token is expired"}`, "", ErrInvalidSession},
		{"rejected", []string{fixtureBearer}, 401, `{"message":"rejected"}`, "", ErrInvalidSession},
		{"rejected claim", []string{fixtureBearer}, 400, `{"error_code":"bad_jwt"}`, "", ErrInvalidSession},
		{"unexpected bad request", []string{fixtureBearer}, 400, `{"message":"bad request"}`, "", ErrUnavailable},
		{"service error", []string{fixtureBearer}, 500, `{"msg":"internal"}`, "", ErrUnavailable},
		{"rate limit", []string{fixtureBearer}, 429, "", "", ErrUnavailable},
		{"unexpected route", []string{fixtureBearer}, 404, "", "", ErrUnavailable},
		{"malformed response", []string{fixtureBearer}, 200, `{`, "", ErrUnavailable},
		{"invalid UUID", []string{fixtureBearer}, 200, `{"id":"not-a-uuid"}`, "", ErrUnavailable},
		{"missing UUID", []string{fixtureBearer}, 200, `{}`, "", ErrUnavailable},
		{"trailing garbage", []string{fixtureBearer}, 200, `{"id":"` + fixtureID + `"}x`, "", ErrUnavailable},
	} {
		t.Run(tc.name, func(t *testing.T) {
			hits := make(chan struct{}, 1)
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				hits <- struct{}{}
				if tc.upstream == 0 {
					w.WriteHeader(http.StatusInternalServerError)
					return
				}
				if r.Method != http.MethodGet || r.URL.RequestURI() != "/auth/v1/user" || r.Header.Get("Authorization") != fixtureBearer || r.Header.Get("apikey") != "example-public-key" {
					t.Error("unexpected request to Auth")
				}
				w.WriteHeader(tc.upstream)
				if _, err := fmt.Fprint(w, tc.body); err != nil {
					t.Error("could not write fixture response")
				}
			}))
			defer srv.Close()
			v, err := New(srv.URL+"/", "example-public-key", time.Second)
			if err != nil {
				t.Fatal(err)
			}
			id, err := v.Verify(t.Context(), tc.headers)
			if id != tc.wantID || !errors.Is(err, tc.wantErr) {
				t.Fatalf("got id=%q err=%v; want id=%q err=%v", id, err, tc.wantID, tc.wantErr)
			}
			if (len(hits) > 0) != (tc.upstream != 0) {
				t.Error("unexpected number of calls to Auth")
			}
		})
	}
}

func TestVerifyTimeoutAndRequestContext(t *testing.T) {
	t.Run("timeout while reading response", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
			if err := http.NewResponseController(w).Flush(); err != nil {
				t.Error("could not flush fixture response")
			}
			<-r.Context().Done()
		}))
		defer srv.Close()
		v, err := New(srv.URL, "public", 50*time.Millisecond)
		if err != nil {
			t.Fatal(err)
		}
		if id, err := v.Verify(t.Context(), []string{fixtureBearer}); id != "" || !errors.Is(err, ErrUnavailable) {
			t.Fatalf("id=%q err=%v", id, err)
		}
	})
	t.Run("parent cancellation", func(t *testing.T) {
		started := make(chan struct{})
		srv := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { close(started); <-r.Context().Done() }))
		defer srv.Close()
		v, err := New(srv.URL, "public", 5*time.Second)
		if err != nil {
			t.Fatal(err)
		}
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		done := make(chan error, 1)
		go func() { _, err := v.Verify(ctx, []string{fixtureBearer}); done <- err }()
		select {
		case <-started:
		case <-time.After(time.Second):
			t.Fatal("request never reached Auth")
		}
		cancel()
		select {
		case err := <-done:
			if !errors.Is(err, ErrUnavailable) {
				t.Fatal(err)
			}
		case <-time.After(time.Second):
			t.Fatal("cancellation not propagated")
		}
	})
}

func TestVerifyDoesNotFollowRedirect(t *testing.T) {
	reached := make(chan struct{}, 1)
	target := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, _ *http.Request) { reached <- struct{}{} }))
	defer target.Close()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, target.URL, http.StatusFound) }))
	defer srv.Close()
	v, err := New(srv.URL, "public", time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := v.Verify(t.Context(), []string{fixtureBearer}); !errors.Is(err, ErrUnavailable) || len(reached) != 0 {
		t.Fatalf("redirect: err=%v target reached=%t", err, len(reached) != 0)
	}
}

func TestVerifierConfig(t *testing.T) {
	for _, tc := range []struct {
		url, key string
		ok       bool
	}{
		{"http://127.0.0.1:54321", "public", true}, {"https://example.com", "public", true},
		{"http://example.com", "public", false}, {"https://user:pass@example.com", "public", false},
		{"https://example.com?secret=example", "public", false}, {"https://example.com/auth/v1", "public", false},
		{"https://example.com", "", false}, {"https://example.com", "sb_secret_example", false},
	} {
		if v, err := New(tc.url, tc.key, time.Second); (v != nil && err == nil) != tc.ok || (!tc.ok && !errors.Is(err, ErrConfig)) {
			t.Errorf("configuration acceptance: want %t, err=%v", tc.ok, err)
		}
	}
}

func TestVerifierOrigin(t *testing.T) {
	for baseURL, want := range map[string]string{
		"https://Project.Example.com/":    "https://project.example.com",
		"https://project.example.com:443": "https://project.example.com",
		"https://project.example.com:":    "https://project.example.com",
		"http://127.0.0.1:55321":          "http://127.0.0.1:55321",
		"http://localhost:80":             "http://localhost",
		"http://[::1]:8000":               "http://[::1]:8000",
	} {
		v, err := New(baseURL, "public", time.Second)
		if err != nil || v.Origin() != want {
			t.Errorf("%s: origin %q, %v; want %q", baseURL, v.Origin(), err, want)
		}
	}
	if (*Verifier)(nil).Origin() != "" {
		t.Error("a disabled verifier must have no origin")
	}
	// The origin goes into a security header, so its host may not carry CSP syntax.
	for _, host := range []string{"a;script-src", "a,b", "*", "a'b", "*.example.com"} {
		if _, err := New("https://"+host, "public", time.Second); !errors.Is(err, ErrConfigURL) {
			t.Errorf("host %q: %v, want an invalid URL", host, err)
		}
	}
}
