package httpapi

import (
	"crypto/rand"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

// requestLoggerMiddleware identifies, logs and contains every API request.
func (h *Handler) requestLoggerMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := rand.Text()
		start := time.Now()
		w.Header().Set("X-Request-ID", id)
		writer := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		// Deferred so that aborted requests are logged too, after recoverPanic answers.
		defer h.logRequest(writer, r, id, start)
		defer h.recoverPanic(writer, id)
		next.ServeHTTP(writer, r)
	})
}

func (h *Handler) logRequest(w middleware.WrapResponseWriter, r *http.Request, id string, start time.Time) {
	h.deps.Logger.Info("request",
		"request_id", id,
		"route", chi.RouteContext(r.Context()).RoutePattern(),
		"status", w.Status(),
		"duration_ms", time.Since(start).Milliseconds(),
	)
}

// recoverPanic must be deferred directly. The panic value may carry financial data,
// so only a fixed label is logged.
func (h *Handler) recoverPanic(w middleware.WrapResponseWriter, id string) {
	value := recover()
	if value == nil {
		return
	}
	if err, ok := value.(error); ok && errors.Is(err, http.ErrAbortHandler) {
		panic(http.ErrAbortHandler)
	}
	h.deps.Logger.Error("panic recovered", "request_id", id)
	if w.Status() != 0 {
		// Drop the connection: a normal return would present a partial answer as complete.
		panic(http.ErrAbortHandler)
	}
	writeError(w, http.StatusServiceUnavailable, "unavailable")
}

// headersMiddleware keeps every API response out of caches and inert in a browser,
// including Chi's own 404 and 405, which do not pass through writeJSON.
func headersMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}
