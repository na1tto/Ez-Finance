//go:build integration

package integration

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"ez-finance/api/internal/auth"
	"ez-finance/api/internal/db"
	"ez-finance/api/internal/server"
)

// TestLocalSignupConfirmation exercises the local GoTrue + Mailpit contract. It
// deliberately uses a dedicated test stack and removes every auth user via the
// admin API; it never reads or writes auth.users through SQL.
func TestLocalSignupConfirmation(t *testing.T) {
	authURL := strings.TrimRight(os.Getenv("EZ_SIGNUP_AUTH_URL"), "/")
	authAPI := authURL + "/auth/v1"
	mailURL := strings.TrimRight(os.Getenv("EZ_SIGNUP_MAIL_URL"), "/")
	callback := os.Getenv("EZ_SIGNUP_CALLBACK_URL")
	databaseURL := os.Getenv("EZ_SIGNUP_DATABASE_URL")
	publicKey, adminKey := os.Getenv("EZ_SIGNUP_PUBLIC_KEY"), os.Getenv("EZ_SIGNUP_ADMIN_KEY")
	if authURL == "" || mailURL == "" || callback == "" || databaseURL == "" || publicKey == "" || adminKey == "" {
		t.Fatal("set EZ_SIGNUP_AUTH_URL, EZ_SIGNUP_MAIL_URL, EZ_SIGNUP_CALLBACK_URL, EZ_SIGNUP_DATABASE_URL, EZ_SIGNUP_PUBLIC_KEY and EZ_SIGNUP_ADMIN_KEY using the dedicated local signup runner")
	}
	parsedCallback, err := url.Parse(callback)
	if err != nil || parsedCallback.Scheme == "" || parsedCallback.Host == "" {
		t.Fatal("EZ_SIGNUP_CALLBACK_URL must be an absolute URL")
	}
	// The dedicated login is part of the runner contract. Refuse an accidental
	// URL containing a privileged postgres username.
	dbURL, err := url.Parse(databaseURL)
	if err != nil || dbURL.User == nil || dbURL.User.Username() != "ez_signup_probe" {
		t.Fatal("EZ_SIGNUP_DATABASE_URL must use the dedicated ez_signup_probe login")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()
	client := &http.Client{Timeout: 8 * time.Second}
	// Do not follow the confirmation redirect: the callback receives the opaque
	// token_hash, which is then submitted to GoTrue's verify endpoint below.
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	admin := signupAdmin{ctx: ctx, client: client, base: authAPI, key: adminKey, t: t}
	defer admin.cleanup()
	pool, err := db.OpenPool(databaseURL, 4, 4, 0)
	if err != nil {
		t.Fatal("could not configure isolated database pool")
	}
	defer func() {
		if err := pool.Close(); err != nil {
			t.Error("could not close fixture database pool")
		}
	}()
	verifier, err := auth.New(authURL, publicKey, 3*time.Second)
	if err != nil {
		t.Fatal("could not configure isolated Auth verifier")
	}
	api := httptest.NewServer(server.Routes(slog.New(slog.NewTextHandler(io.Discard, nil)), verifier, db.NewStore(pool)))
	defer api.Close()
	today := signupToday(t)
	month := today.Format("2006-01")
	monthly := func(token string) signupResponse {
		t.Helper()
		// api.URL points to the local httptest server created above.
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, api.URL+"/v1/monthly?month="+month, nil)
		if err != nil {
			t.Fatal("cannot prepare monthly request")
		}
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		// the monthly request stays on the httptest origin.
		res, err := client.Do(req)
		if err != nil {
			t.Fatal("monthly API request failed")
		}
		defer func() { _ = res.Body.Close() }()
		body, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		return signupResponse{StatusCode: res.StatusCode, Body: body}
	}

	domains := []string{"signup-a.test", "signup-b.test"}
	for _, domain := range domains {
		for _, password := range []string{"short7!", "lowercase1!", "UPPERCASE1!", "NoNumber!!", "NoSymbol88"} {
			email := signupEmail(domain)
			resp := signupRequest(ctx, client, authAPI, publicKey, email, password, callback)
			if resp.StatusCode < 400 {
				var created struct {
					ID string `json:"id"`
				}
				_ = json.Unmarshal(resp.Body, &created)
				if created.ID != "" {
					admin.ids = append(admin.ids, created.ID)
				}
				t.Fatalf("signup accepted a rejected password policy case (status %d)", resp.StatusCode)
			}
		}
	}

	pending := make([]string, 0, len(domains))
	for _, domain := range domains {
		email := signupEmail(domain)
		resp := signupRequest(ctx, client, authAPI, publicKey, email, "Aa1!bcde", callback)
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			t.Fatalf("signup for valid eight-character password returned HTTP %d (provider code %s)", resp.StatusCode, signupErrorCode(resp.Body))
		}
		var user struct {
			ID          string `json:"id"`
			AccessToken string `json:"access_token"`
		}
		if json.Unmarshal(resp.Body, &user) != nil || user.ID == "" || user.AccessToken != "" {
			t.Fatal("unconfirmed signup did not return a user without an access token")
		}
		admin.ids = append(admin.ids, user.ID)
		pending = append(pending, email)
		login := signupLogin(ctx, client, authAPI, publicKey, email, "Aa1!bcde")
		if login.StatusCode < 400 {
			t.Fatal("login succeeded before email confirmation")
		}
		if got := monthly(""); got.StatusCode != http.StatusUnauthorized {
			t.Fatalf("monthly without Bearer before confirmation returned HTTP %d", got.StatusCode)
		}
	}
	confirmedTokens := make(map[string]string, len(pending))
	for _, email := range pending {
		message := waitSignupMail(ctx, t, client, mailURL, email)
		params := extractSignupConfirmationParams(t, message, callback)
		hash, kind := params.Get("token_hash"), params.Get("type")
		verifyBody := signupJSON(map[string]any{"token_hash": hash, "type": kind})
		invalidBody := signupJSON(map[string]any{"token_hash": hash + "invalid", "type": kind})
		invalid := signupHTTP(ctx, client, http.MethodPost, authAPI+"/verify", invalidBody, publicKey)
		if invalid.StatusCode < 400 {
			t.Fatal("invalid confirmation token was accepted")
		}
		verified := signupHTTP(ctx, client, http.MethodPost, authAPI+"/verify", verifyBody, publicKey)
		if verified.StatusCode < 200 || verified.StatusCode >= 300 {
			t.Fatalf("email token verification returned HTTP %d", verified.StatusCode)
		}
		var session struct {
			AccessToken string `json:"access_token"`
		}
		if json.Unmarshal(verified.Body, &session) != nil || session.AccessToken == "" {
			t.Fatal("confirmation did not return a usable session")
		}
		replay := signupHTTP(ctx, client, http.MethodPost, authAPI+"/verify", verifyBody, publicKey)
		if replay.StatusCode < 400 {
			t.Fatal("confirmation token replay was accepted")
		}
		// The web discards the session above, so the account must work through a normal login.
		login := signupLogin(ctx, client, authAPI, publicKey, email, "Aa1!bcde")
		session.AccessToken = ""
		if login.StatusCode != http.StatusOK || json.Unmarshal(login.Body, &session) != nil || session.AccessToken == "" {
			t.Fatalf("login after confirmation returned HTTP %d", login.StatusCode)
		}
		confirmedTokens[email] = session.AccessToken
	}

	controlEmail, controlPassword := "control-"+signupEmailSuffix()+"@signup-b.test", "ControlPass8!"
	controlRes := signupHTTP(ctx, client, http.MethodPost, authAPI+"/admin/users", signupJSON(map[string]any{"email": controlEmail, "password": controlPassword, "email_confirm": true}), adminKey)
	if controlRes.StatusCode < 200 || controlRes.StatusCode >= 300 {
		t.Fatalf("control account returned HTTP %d", controlRes.StatusCode)
	}
	var controlUser struct {
		ID string `json:"id"`
	}
	if json.Unmarshal(controlRes.Body, &controlUser) != nil || controlUser.ID == "" {
		t.Fatal("control account response lacked ID")
	}
	admin.ids = append(admin.ids, controlUser.ID)
	controlLogin := signupHTTP(ctx, client, http.MethodPost, authAPI+"/token?grant_type=password", signupJSON(credentials(controlEmail, controlPassword)), publicKey)
	var controlSession struct {
		AccessToken string `json:"access_token"`
	}
	if controlLogin.StatusCode != http.StatusOK || json.Unmarshal(controlLogin.Body, &controlSession) != nil || controlSession.AccessToken == "" {
		t.Fatal("control account login failed")
	}
	id := "5f0a9821-3c24-4f61-a044-563178ef6019"
	transaction := fmt.Sprintf(`{"id":%q,"description":"signup integration control","amountCents":1234,"occurredOn":%q,"categoryId":"expense-food"}`, id, today.Format(time.DateOnly))
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, api.URL+"/v1/expenses", strings.NewReader(transaction))
	if err != nil {
		t.Fatal("cannot prepare control transaction")
	}
	request.Header.Set("Authorization", "Bearer "+controlSession.AccessToken)
	request.Header.Set("Content-Type", "application/json")
	created, err := client.Do(request)
	if err != nil {
		t.Fatal("control transaction request failed")
	}
	drainSignupResponse(t, created.Body)
	if err := created.Body.Close(); err != nil {
		t.Error("could not close fixture response")
	}
	if created.StatusCode != http.StatusCreated {
		t.Fatalf("control transaction returned HTTP %d", created.StatusCode)
	}
	controlMonthly := monthly(controlSession.AccessToken)
	if controlMonthly.StatusCode != http.StatusOK || !strings.Contains(string(controlMonthly.Body), id) {
		t.Fatal("control cannot read its own transaction")
	}
	for _, email := range pending {
		got := monthly(confirmedTokens[email])
		if got.StatusCode != http.StatusOK || !strings.Contains(string(got.Body), `"items":[]`) || !strings.Contains(string(got.Body), `"balanceCents":0`) {
			t.Fatal("confirmed account monthly report is not empty and isolated")
		}
	}
	deleteRequest, err := http.NewRequestWithContext(ctx, http.MethodDelete, api.URL+"/v1/transactions/"+id, nil)
	if err != nil {
		t.Fatal("cannot prepare transaction fixture cleanup")
	}
	deleteRequest.Header.Set("Authorization", "Bearer "+controlSession.AccessToken)
	deleteRequest.Header.Set("X-Operation-Id", "5f0a9821-3c24-4f61-a044-563178ef601a")
	deleted, err := client.Do(deleteRequest)
	if err != nil {
		t.Fatal("transaction fixture cleanup request failed")
	}
	drainSignupResponse(t, deleted.Body)
	if err := deleted.Body.Close(); err != nil {
		t.Error("could not close fixture response")
	}
	if deleted.StatusCode != http.StatusOK {
		t.Fatalf("transaction fixture cleanup returned HTTP %d", deleted.StatusCode)
	}
}

func signupEmailSuffix() string { return strconv.FormatInt(time.Now().UnixNano(), 10) }
func credentials(email, password string) map[string]any {
	return map[string]any{"email": email, "password": password}
}
func signupJSON(value map[string]any) []byte {
	encoded, err := json.Marshal(value)
	if err != nil {
		// All signup request bodies contain only fixture strings, booleans, and maps.
		panic("cannot encode signup test fixture")
	}
	return encoded
}

func drainSignupResponse(t *testing.T, body io.Reader) {
	t.Helper()
	if _, err := io.Copy(io.Discard, body); err != nil {
		t.Error("could not drain fixture response")
	}
}

type signupResponse struct {
	StatusCode int
	Body       []byte
}

func signupErrorCode(body []byte) string {
	var value struct {
		ErrorCode string `json:"error_code"`
		Code      string `json:"code"`
	}
	_ = json.Unmarshal(body, &value)
	code := value.ErrorCode
	if code == "" {
		code = value.Code
	}
	if code == "" || len(code) > 64 || strings.Trim(code, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") != "" {
		return "unclassified"
	}
	return code
}

func signupEmail(domain string) string {
	return fmt.Sprintf("ez-signup-%d@%s", time.Now().UnixNano(), domain)
}

func signupRequest(ctx context.Context, c *http.Client, base, key, email, password, callback string) signupResponse {
	body := signupJSON(map[string]any{"email": email, "password": password, "options": map[string]any{"emailRedirectTo": callback}})
	return signupHTTP(ctx, c, http.MethodPost, base+"/signup", body, key)
}
func signupLogin(ctx context.Context, c *http.Client, base, key, email, password string) signupResponse {
	body := signupJSON(credentials(email, password))
	return signupHTTP(ctx, c, http.MethodPost, base+"/token?grant_type=password", body, key)
}
func signupHTTP(ctx context.Context, c *http.Client, method, endpoint string, body []byte, key string) signupResponse {
	// the dedicated integration runner supplies the isolated Auth and Mailpit origins.
	req, err := http.NewRequestWithContext(ctx, method, endpoint, bytes.NewReader(body))
	if err != nil {
		return signupResponse{}
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("apikey", key)
	if strings.Contains(req.URL.Path, "/admin/") {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	// all callers use the isolated fixture origins and redirects are disabled.
	res, err := c.Do(req)
	if err != nil {
		return signupResponse{}
	}
	defer func() { _ = res.Body.Close() }()
	data, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	return signupResponse{res.StatusCode, data}
}

type signupAdmin struct {
	ctx       context.Context
	client    *http.Client
	base, key string
	ids       []string
	t         *testing.T
}

func (a *signupAdmin) cleanup() {
	for _, id := range a.ids {
		req, err := http.NewRequestWithContext(a.ctx, http.MethodDelete, a.base+"/admin/users/"+url.PathEscape(id), nil)
		if err != nil {
			a.t.Error("could not prepare signup auth-user cleanup")
			continue
		}
		req.Header.Set("apikey", a.key)
		req.Header.Set("Authorization", "Bearer "+a.key)
		res, err := a.client.Do(req)
		if err != nil {
			a.t.Error("could not delete signup auth user")
			continue
		}
		drainSignupResponse(a.t, res.Body)
		if err := res.Body.Close(); err != nil {
			a.t.Error("could not close fixture response")
		}
		if res.StatusCode < 200 || res.StatusCode >= 300 {
			a.t.Errorf("signup auth-user cleanup returned HTTP %d", res.StatusCode)
		}
	}
}

func waitSignupMail(ctx context.Context, t *testing.T, c *http.Client, base, recipient string) []byte {
	t.Helper()
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	for {
		res := signupHTTP(ctx, c, http.MethodGet, base+"/api/v1/messages?limit=50", nil, "")
		var inbox struct {
			Messages []struct {
				ID string `json:"ID"`
				To []struct {
					Address string `json:"Address"`
				} `json:"To"`
			} `json:"messages"`
		}
		if res.StatusCode == http.StatusOK && json.Unmarshal(res.Body, &inbox) == nil {
			for _, message := range inbox.Messages {
				for _, to := range message.To {
					if message.ID != "" && to.Address == recipient {
						detail := signupHTTP(ctx, c, http.MethodGet, base+"/api/v1/message/"+url.PathEscape(message.ID), nil, "")
						if detail.StatusCode == http.StatusOK {
							return detail.Body
						}
					}
				}
			}
		}
		select {
		case <-ctx.Done():
			t.Fatal("signup message did not arrive in isolated Mailpit")
			return nil
		case <-tick.C:
		}
	}
}

// extractSignupConfirmationParams reads the token from the link's fragment, which the
// browser never sends to a server, and refuses a link that also has it in the query.
func extractSignupConfirmationParams(t *testing.T, raw []byte, callback string) url.Values {
	t.Helper()
	var msg struct {
		HTML string `json:"HTML"`
		Text string `json:"Text"`
	}
	if json.Unmarshal(raw, &msg) != nil {
		t.Fatal("invalid Mailpit message")
	}
	text := html.UnescapeString(msg.HTML + "\n" + msg.Text)
	start := strings.Index(text, callback)
	if start < 0 {
		t.Fatal("confirmation email did not contain the configured callback")
	}
	candidate := text[start:]
	if end := strings.IndexAny(candidate, `\"<> `); end >= 0 {
		candidate = candidate[:end]
	}
	candidate = strings.TrimRight(candidate, `.,)`)
	u, err := url.Parse(candidate)
	if err != nil {
		t.Fatal("confirmation link was malformed") // The error would quote the token.
	}
	if u.Query().Has("token_hash") {
		t.Fatal("confirmation link exposes token_hash in the query, which reaches servers and logs")
	}
	params, err := url.ParseQuery(u.Fragment)
	if err == nil && params.Get("token_hash") != "" && params.Get("type") == "email" {
		return params
	}
	keys := []string{}
	for key := range params {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	t.Logf("sanitized callback diagnostic: path=%s fragment_keys=%v token_hash_present=%t type=%q", u.Path, keys, params.Get("token_hash") != "", params.Get("type"))
	t.Fatal("could not locate configured callback with token_hash and type=email in the fragment")
	return nil
}

// signupToday returns the current date in the API's business time zone. The API
// rejects transactions dated after today in São Paulo, so the runner's clock (UTC
// on GitHub) would make the control transaction a future date between 21:00 and
// midnight in São Paulo.
func signupToday(t *testing.T) time.Time {
	t.Helper()
	saoPaulo, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		t.Fatal("cannot load America/Sao_Paulo time zone")
	}
	return time.Now().In(saoPaulo)
}
