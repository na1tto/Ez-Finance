package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"
)

func writeError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, map[string]string{"code": code})
}

func writeStatus(w http.ResponseWriter, code int, state string) {
	writeJSON(w, code, map[string]string{"status": state})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		// The status is already committed. Keep payload and transport details out of logs.
		slog.Warn("HTTP response write failed", "status", status)
	}
}
