package httpapi

import "net/http"

func (h *Handler) healthCheckHandler(w http.ResponseWriter, _ *http.Request) {
	writeStatus(w, http.StatusOK, "ok")
}

func (h *Handler) readinessCheckHandler(w http.ResponseWriter, r *http.Request) {
	if reason := h.deps.ProbeDatabase(r.Context()); reason != "" {
		h.deps.Logger.Warn("database probe",
			"reason", reason,
			"request_id", w.Header().Get("X-Request-ID"),
		)
		writeStatus(w, http.StatusServiceUnavailable, "unavailable")
		return
	}
	writeStatus(w, http.StatusOK, "ready")
}
