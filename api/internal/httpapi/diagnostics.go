package httpapi

import "net/http"

func (app *Handler) healthCheckHandler(w http.ResponseWriter, _ *http.Request) {
	writeStatus(w, http.StatusOK, "ok")
}

func (app *Handler) readinessCheckHandler(w http.ResponseWriter, r *http.Request) {
	if reason := app.deps.ProbeDatabase(r.Context()); reason != "" {
		app.deps.Logger.Warn("database probe",
			"reason", reason,
			"request_id", w.Header().Get("X-Request-ID"),
		)
		writeStatus(w, http.StatusServiceUnavailable, "unavailable")
		return
	}
	writeStatus(w, http.StatusOK, "ready")
}
