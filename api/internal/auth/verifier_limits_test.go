package auth

import (
	"context"
	"encoding/base64"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestVerifyLimitsTokenSize(t *testing.T) {
	var calls atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		_, _ = io.WriteString(w, `{"id":"`+fixtureID+`"}`)
	}))
	defer srv.Close()
	v, err := New(srv.URL, "public", 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	token := func(size int) string { return "a.b." + strings.Repeat("c", size-len("a.b.")) }
	if id, err := v.Verify(t.Context(), []string{"Bearer " + token(8192)}); id != fixtureID || err != nil {
		t.Fatalf("token at the limit: %q, %v", id, err)
	}
	if _, err := v.Verify(t.Context(), []string{"Bearer " + token(8193)}); !errors.Is(err, ErrInvalidSession) {
		t.Fatalf("token above the limit: %v", err)
	}
	if calls.Load() != 1 {
		t.Fatalf("%d calls reached Auth, want only the token within the limit", calls.Load())
	}
}

func TestVerifyLimitsConcurrency(t *testing.T) {
	var conns atomic.Int64
	var mu sync.Mutex
	var active, peak int
	release := make(chan struct{})
	entered := make(chan struct{}, 100)
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		mu.Lock()
		active++
		peak = max(peak, active)
		mu.Unlock()
		defer func() { mu.Lock(); active--; mu.Unlock() }()
		entered <- struct{}{}
		<-release
		_, _ = io.WriteString(w, `{"id":"`+fixtureID+`"}`)
	}))
	srv.Config.ConnState = trackNew(&conns)
	srv.Start()
	defer srv.Close()
	releaseAll := sync.OnceFunc(func() { close(release) })
	defer releaseAll()
	v, err := New(srv.URL, "public", 20*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	results := make(chan error, 32)
	run := func() {
		for range cap(results) {
			go func() { _, err := v.Verify(t.Context(), []string{fixtureBearer}); results <- err }()
		}
	}
	run()
	for range 32 {
		<-entered
	}

	canceled, cancel := context.WithCancel(t.Context())
	cancel()
	started := time.Now()
	if _, err := v.Verify(canceled, []string{fixtureBearer}); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("canceled wait: %v", err)
	}
	if _, err := v.Verify(t.Context(), []string{fixtureBearer}); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("33rd verification: %v", err)
	}
	if waited := time.Since(started); waited > 2*time.Second {
		t.Fatalf("waited %s for a slot, want a short wait", waited)
	}
	// A malformed token is still refused without needing a slot.
	if _, err := v.Verify(t.Context(), []string{"Bearer bad"}); !errors.Is(err, ErrInvalidSession) {
		t.Fatalf("malformed token while full: %v", err)
	}
	releaseAll()
	for range cap(results) {
		if err := <-results; err != nil {
			t.Fatalf("verification within the limit: %v", err)
		}
	}
	mu.Lock()
	observed := peak
	mu.Unlock()
	if observed != 32 {
		t.Fatalf("peak of %d simultaneous calls, want 32", observed)
	}
	// Every slot was given back, and its idle connection is reused.
	opened := conns.Load()
	run()
	for range cap(results) {
		if err := <-results; err != nil {
			t.Fatalf("verification after release: %v", err)
		}
	}
	if reopened := conns.Load() - opened; reopened > 8 {
		t.Fatalf("%d of 32 connections were not reused", reopened)
	}
}

func TestVerifierTransportKeepsDefaults(t *testing.T) {
	v, err := New("https://example.com", "public", time.Second)
	if err != nil {
		t.Fatal(err)
	}
	got, ok := v.client.Transport.(*http.Transport)
	standard, okStandard := http.DefaultTransport.(*http.Transport)
	if !ok || !okStandard || got == standard {
		t.Fatal("the verifier must own its transport")
	}
	if got.Proxy == nil || got.DialContext == nil || got.TLSHandshakeTimeout != standard.TLSHandshakeTimeout ||
		got.IdleConnTimeout != standard.IdleConnTimeout || got.MaxIdleConnsPerHost != 32 {
		t.Fatalf("transport lost the default proxy, timeouts or idle limit: %+v", got)
	}
}

func TestVerifierRejectsPrivilegedKeys(t *testing.T) {
	jwt := func(payload string) string {
		encode := base64.RawURLEncoding.EncodeToString
		return encode([]byte(`{"alg":"HS256"}`)) + "." + encode([]byte(payload)) + ".c2lnbmF0dXJl"
	}
	for name, tc := range map[string]struct {
		key string
		ok  bool
	}{
		"legacy anon":         {jwt(`{"iss":"supabase","role":"anon"}`), true},
		"publishable":         {"sb_publishable_example", true},
		"opaque fixture":      {"example-public-key", true},
		"service role":        {jwt(`{"role":"service_role"}`), false},
		"authenticated":       {jwt(`{"role":"authenticated"}`), false},
		"missing role":        {jwt(`{}`), false},
		"differently cased":   {jwt(`{"Role":"anon"}`), false},
		"role is not text":    {jwt(`{"role":["anon"]}`), false},
		"unreadable claims":   {"abc.def.ghi", false},
		"claims not a object": {jwt(`null`), false},
		"secret":              {"sb_secret_example", false},
	} {
		v, err := New("https://example.com", tc.key, time.Second)
		if (err == nil && v != nil) != tc.ok || (!tc.ok && !errors.Is(err, ErrConfigKey)) {
			t.Errorf("%s: accepted=%t err=%v", name, err == nil, err)
		}
	}
}

func trackNew(count *atomic.Int64) func(net.Conn, http.ConnState) {
	return func(_ net.Conn, state http.ConnState) {
		if state == http.StateNew {
			count.Add(1)
		}
	}
}
