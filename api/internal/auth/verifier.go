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

	bearer   = regexp.MustCompile(`^(?i:Bearer) +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$`)
	hostname = regexp.MustCompile(`^[0-9A-Za-z._-]+$`)
	uuid     = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

const (
	maxAuthBody    = 1 << 20
	maxBearerToken = 8192
	// maxVerifications bounds the simultaneous calls to Auth; slotWait is how long a
	// request may wait for its turn before the API answers that it is unavailable.
	maxVerifications = 32
	slotWait         = 250 * time.Millisecond
)

// Verifier obtains identity from Supabase Auth, not from unverified JWT claims.
type Verifier struct {
	endpoint  string
	origin    string
	publicKey string
	timeout   time.Duration
	client    *http.Client
	slots     chan struct{} // one element per verification in progress
}

// New expects the project's base URL and its publishable or legacy anon key.
func New(baseURL, publicKey string, timeout time.Duration) (*Verifier, error) {
	base, err := parseBaseURL(baseURL)
	if err != nil {
		return nil, err
	}
	if !validPublicKey(publicKey) {
		return nil, ErrConfigKey
	}
	if timeout <= 0 {
		return nil, ErrConfig
	}
	client := &http.Client{
		Transport:     newTransport(),
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return &Verifier{
		endpoint: base.String() + "/auth/v1/user", origin: originOf(base), publicKey: publicKey, timeout: timeout,
		client: client, slots: make(chan struct{}, maxVerifications),
	}, nil
}

// newTransport keeps the standard proxy and timeouts, with one idle connection per
// slot. The default of two would open a new TLS connection for most verifications.
func newTransport() *http.Transport {
	transport := &http.Transport{Proxy: http.ProxyFromEnvironment}
	if standard, ok := http.DefaultTransport.(*http.Transport); ok {
		transport = standard.Clone()
	}
	transport.MaxIdleConnsPerHost = maxVerifications
	return transport
}

// Origin returns the browser origin of the configured project, or "" when session
// verification is disabled.
func (v *Verifier) Origin() string {
	if v == nil {
		return ""
	}
	return v.origin
}

// originOf spells the origin as browsers do: lowercase and without the default port.
func originOf(base *url.URL) string {
	port := ":443"
	if base.Scheme == "http" {
		port = ":80"
	}
	host := strings.TrimSuffix(strings.ToLower(base.Host), ":")
	return base.Scheme + "://" + strings.TrimSuffix(host, port)
}

func parseBaseURL(baseURL string) (*url.URL, error) {
	u, err := url.Parse(baseURL)
	if err != nil {
		return nil, ErrConfigURL
	}
	hasPath := (u.Path != "" && u.Path != "/") || u.RawPath != ""
	hasQueryOrFragment := u.ForceQuery || u.RawQuery != "" || strings.Contains(baseURL, "#")
	if u.User != nil || hasPath || hasQueryOrFragment {
		return nil, ErrConfigURL
	}
	// url.Parse accepts characters such as ";" that would alter a security header.
	ip, err := netip.ParseAddr(u.Hostname())
	if (err != nil || ip.Zone() != "") && !hostname.MatchString(u.Hostname()) {
		return nil, ErrConfigURL
	}
	loopback := strings.EqualFold(u.Hostname(), "localhost") || ip.IsLoopback()
	if u.Scheme != "https" && (u.Scheme != "http" || !loopback) {
		return nil, ErrConfigURL
	}
	u.Path = ""
	return u, nil
}

// Verify returns the UUID from a successful Auth response. Callers can map
// ErrInvalidSession to 401 and ErrUnavailable to 503. No upstream errors or
// response bodies are exposed to callers.
func (v *Verifier) Verify(ctx context.Context, headers []string) (string, error) {
	if len(headers) != 1 {
		return "", ErrInvalidSession
	}
	value := strings.Trim(headers[0], " \t")
	if _, token, _ := strings.Cut(value, " "); len(strings.TrimLeft(token, " ")) > maxBearerToken {
		return "", ErrInvalidSession
	}
	match := bearer.FindStringSubmatch(value)
	if match == nil {
		return "", ErrInvalidSession
	}
	if v == nil {
		return "", ErrUnavailable
	}
	ctx, cancel := context.WithTimeout(ctx, v.timeout)
	defer cancel()
	if !v.acquireSlot(ctx) {
		return "", ErrUnavailable
	}
	defer func() { <-v.slots }()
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

func (v *Verifier) acquireSlot(ctx context.Context) bool {
	wait := time.NewTimer(slotWait)
	defer wait.Stop()
	select {
	case v.slots <- struct{}{}:
		return true
	case <-wait.C:
		return false
	case <-ctx.Done():
		return false
	}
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
