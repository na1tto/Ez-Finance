// Package auth verifies bearer sessions with Supabase Auth.
package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var (
	// ErrInvalidSession identifies a missing, malformed or rejected session.
	ErrInvalidSession = errors.New("invalid_session")
	// ErrUnavailable identifies an Auth service or configuration failure at runtime.
	ErrUnavailable = errors.New("unavailable")
	// ErrConfig identifies invalid verifier settings.
	ErrConfig = errors.New("invalid Supabase Auth configuration")
	// ErrConfigURL identifies an invalid Supabase base URL.
	ErrConfigURL = fmt.Errorf("%w: invalid base URL", ErrConfig)
	// ErrConfigKey identifies an invalid Supabase public key.
	ErrConfigKey = fmt.Errorf("%w: invalid public key", ErrConfig)

	bearer = regexp.MustCompile(`^(?i:Bearer) +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$`)
	uuid   = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

const maxAuthBody = 1 << 20

// Verifier obtains identity from Supabase Auth, not from unverified JWT claims.
type Verifier struct {
	endpoint  string
	publicKey string
	timeout   time.Duration
	client    *http.Client
}

// New expects the project's base URL and its publishable or legacy anon key.
func New(baseURL, publicKey string, timeout time.Duration) (*Verifier, error) {
	endpoint, err := authEndpoint(baseURL)
	if err != nil {
		return nil, err
	}
	if publicKey == "" || strings.ContainsAny(publicKey, " 	\r\n") || strings.HasPrefix(publicKey, "sb_secret_") {
		return nil, ErrConfigKey
	}
	if timeout <= 0 {
		return nil, ErrConfig
	}
	return &Verifier{endpoint: endpoint, publicKey: publicKey, timeout: timeout, client: &http.Client{
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}, nil
}

func authEndpoint(baseURL string) (string, error) {
	u, err := url.Parse(baseURL)
	if err != nil {
		return "", ErrConfigURL
	}
	hasPath := (u.Path != "" && u.Path != "/") || u.RawPath != ""
	hasQueryOrFragment := u.ForceQuery || u.RawQuery != "" || strings.Contains(baseURL, "#")
	if u.Hostname() == "" || u.User != nil || hasPath || hasQueryOrFragment {
		return "", ErrConfigURL
	}
	ip, _ := netip.ParseAddr(u.Hostname())
	loopback := strings.EqualFold(u.Hostname(), "localhost") || ip.IsLoopback()
	if u.Scheme != "https" && (u.Scheme != "http" || !loopback) {
		return "", ErrConfigURL
	}
	u.Path = "/auth/v1/user"
	return u.String(), nil
}

// Verify returns the UUID from a successful Auth response. Callers can map
// ErrInvalidSession to 401 and ErrUnavailable to 503. No upstream errors or
// response bodies are exposed to callers.
func (v *Verifier) Verify(ctx context.Context, headers []string) (string, error) {
	if len(headers) != 1 {
		return "", ErrInvalidSession
	}
	match := bearer.FindStringSubmatch(strings.Trim(headers[0], " \t"))
	if match == nil {
		return "", ErrInvalidSession
	}
	if v == nil {
		return "", ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, v.timeout)
	defer cancel()
	//nolint:gosec // G704: endpoint is validated at startup from trusted operator configuration.
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, v.endpoint, nil)
	if err != nil {
		return "", ErrUnavailable
	}
	request.Header.Set("Authorization", "Bearer "+match[1])
	request.Header.Set("apikey", v.publicKey)
	request.Header.Set("Accept", "application/json")
	//nolint:gosec // G704: this client uses the configured Auth endpoint and never follows redirects.
	response, err := v.client.Do(request)
	if err != nil {
		return "", ErrUnavailable
	}
	// A close error after reading a response cannot change the Auth decision.
	defer func() { _ = response.Body.Close() }()
	return verifyResponse(response)
}

func verifyResponse(response *http.Response) (string, error) {
	switch response.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		return "", ErrInvalidSession
	case http.StatusOK, http.StatusBadRequest, http.StatusNotFound, http.StatusUnprocessableEntity:
		// Error codes disambiguate rejected sessions from an unexpected route or payload.
	default:
		return "", ErrUnavailable
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, maxAuthBody+1))
	if err != nil || len(body) > maxAuthBody {
		return "", ErrUnavailable
	}
	var user struct {
		ID   string `json:"id"`
		Code string `json:"error_code"`
	}
	if json.Unmarshal(body, &user) != nil {
		return "", ErrUnavailable
	}
	if response.StatusCode == http.StatusOK && uuid.MatchString(user.ID) && user.ID != "00000000-0000-0000-0000-000000000000" {
		return user.ID, nil
	}
	if response.StatusCode != http.StatusOK {
		switch user.Code {
		case "bad_jwt", "session_expired", "session_not_found", "user_not_found", "user_banned":
			return "", ErrInvalidSession
		}
	}
	return "", ErrUnavailable
}
