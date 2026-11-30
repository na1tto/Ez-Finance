package httpapi

import (
	"crypto/rand"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

func (app *Handler) requestLoggerMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := rand.Text()
		start := time.Now()
		w.Header().Set("X-Request-ID", id)
		writer := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(writer, r)
		app.deps.Logger.Info("request",
			"request_id", id,
			"route", chi.RouteContext(r.Context()).RoutePattern(),
			"status", writer.Status(),
			"duration_ms", time.Since(start).Milliseconds(),
		)
	})
}
