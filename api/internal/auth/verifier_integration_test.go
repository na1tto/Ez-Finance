//go:build integration

package auth

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"ez-finance/api/internal/env"
)

//nolint:gocyclo,funlen // Keep setup and the session checks together so all cases use the same local identities.
func TestLocalSupabaseSession(t *testing.T) {
	base := env.GetString("EZ_TEST_AUTH_URL", "http://127.0.0.1:55321")
	pub, admin := os.Getenv("SUPABASE_PUBLIC_KEY"), os.Getenv("EZ_AUTH_TEST_SERVICE_ROLE_KEY")
	if pub == "" || admin == "" {
		t.Fatal("configure the public and fixture admin keys from local Supabase")
	}
	v, err := New(base, pub, 3*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	// A separate client/credential creates and removes only the temporary auth user.
	client := &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	call := func(method, path, key string, input any, target any) int {
		t.Helper()
		var body io.Reader
		if input != nil {
			data, err := json.Marshal(input)
			if err != nil {
				t.Fatal("could not encode auth fixture")
			}
			body = bytes.NewReader(data)
		}
		req, err := http.NewRequestWithContext(context.Background(), method, base+path, body)
		if err != nil {
			t.Fatal("could not build fixture request")
		}
		req.Header.Set("apikey", key)
		if key == admin {
			req.Header.Set("Authorization", "Bearer "+admin)
		}
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		res, err := client.Do(req)
		if err != nil {
			t.Fatalf("fixture request failed: %s %s", method, path)
		}
		defer func() { _ = res.Body.Close() }()
		if target != nil && res.StatusCode >= 200 && res.StatusCode < 300 && json.NewDecoder(io.LimitReader(res.Body, maxAuthBody)).Decode(target) != nil {
			t.Fatalf("invalid fixture response: %s %s", method, path)
		}
		return res.StatusCode
	}
	email := "ez-go-auth-" + strings.ToLower(rand.Text()) + "@example.com"
	password := rand.Text() + "!Aa1"
	var user struct {
		ID string `json:"id"`
	}
	if code := call("POST", "/auth/v1/admin/users", admin, map[string]any{"email": email, "password": password, "email_confirm": true}, &user); (code != 200 && code != 201) || !uuid.MatchString(user.ID) {
		t.Fatalf("could not provision local fictitious user (HTTP %d)", code)
	}
	userPath := "/auth/v1/admin/users/" + user.ID
	t.Cleanup(func() {
		if code := call("DELETE", userPath, admin, nil, nil); code != 200 && code != 204 {
			t.Fatalf("fixture deletion: HTTP %d", code)
		}
		if code := call("GET", userPath, admin, nil, nil); code != 404 {
			t.Fatalf("fixture still present or lookup failed: HTTP %d", code)
		}
		t.Log("removed fictitious account; Auth confirmed HTTP 404")
	})
	var session struct {
		Token string `json:"access_token"`
	}
	if code := call("POST", "/auth/v1/token?grant_type=password", pub, map[string]string{"email": email, "password": password}, &session); code != 200 || session.Token == "" {
		t.Fatalf("could not obtain real local session (HTTP %d)", code)
	}
	if id, err := v.Verify(t.Context(), []string{"Bearer " + session.Token}); err != nil || id != user.ID {
		t.Fatalf("real session: ID matched=%t, err=%v", id == user.ID, err)
	}
	t.Logf("real session matched fictitious account %s", user.ID)
	// Keep the JWT envelope intact while invalidating its signature.
	parts := strings.Split(session.Token, ".")
	if len(parts) != 3 || parts[2] == "" {
		t.Fatal("local Auth did not return a signed JWT")
	}
	first := "A"
	if parts[2][0] == 'A' {
		first = "B"
	}
	parts[2] = first + parts[2][1:]
	if id, err := v.Verify(t.Context(), []string{"Bearer " + strings.Join(parts, ".")}); id != "" || !errors.Is(err, ErrInvalidSession) {
		t.Fatalf("Supabase did not reject the altered token: err=%v", err)
	}
	t.Log("local Auth rejected the invalid signature")
}
