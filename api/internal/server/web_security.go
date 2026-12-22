package server

import (
	"crypto/rand"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5/middleware"
)

// WebConfig holds what the SPA responses need besides the files.
type WebConfig struct {
	Logger *slog.Logger
	// ConnectOrigin is the Supabase origin the SPA may call besides its own; empty when disabled.
	ConnectOrigin string
}

func (c WebConfig) contentSecurityPolicy() string {
	connect := "'self'"
	if c.ConnectOrigin != "" {
		connect += " " + c.ConnectOrigin
	}
	return "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src " +
		connect + "; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
}

// secureWeb adds the security headers to every SPA response, contains panics and logs
// failures. The log never has the URL, query or IP: /auth/callback receives a token.
func secureWeb(next http.Handler, cfg WebConfig) http.Handler {
	policy := cfg.contentSecurityPolicy()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := rand.Text()
		start := time.Now()
		w.Header().Set("X-Request-ID", id)
		w.Header().Set("Content-Security-Policy", policy)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		writer := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		defer func() {
			if writer.Status() >= http.StatusBadRequest {
				cfg.Logger.Warn("web request failed",
					"request_id", id,
					"status", writer.Status(),
					"duration_ms", time.Since(start).Milliseconds(),
				)
			}
		}()
		defer recoverWeb(writer, cfg.Logger, id)
		next.ServeHTTP(writer, r)
	})
}

// recoverWeb must be deferred directly. It follows the same rules as the API's recovery.
func recoverWeb(w middleware.WrapResponseWriter, logger *slog.Logger, id string) {
	value := recover()
	if value == nil {
		return
	}
	if err, ok := value.(error); ok && errors.Is(err, http.ErrAbortHandler) {
		panic(http.ErrAbortHandler)
	}
	logger.Error("panic recovered", "request_id", id)
	if w.Status() != 0 {
		panic(http.ErrAbortHandler)
	}
	// Headers already prepared for the file do not describe the error.
	for _, name := range []string{"Content-Range", "Content-Encoding", "Accept-Ranges", "Last-Modified", "Etag"} {
		w.Header().Del(name)
	}
	webError(w, http.StatusInternalServerError)
}

// WithHSTS tells browsers to keep using HTTPS, only on requests that arrived by it:
// directly, or through a proxy the operator declared as trusted.
func WithHSTS(next http.Handler, trustedProxyHops int) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.TLS != nil || (trustedProxyHops > 0 && forwardedHTTPS(r)) {
			w.Header().Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}

func forwardedHTTPS(r *http.Request) bool {
	values := r.Header.Values("X-Forwarded-Proto")
	return len(values) == 1 && strings.EqualFold(strings.TrimSpace(values[0]), "https")
}
