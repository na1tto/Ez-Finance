package httpapi

import (
	"errors"
	"net/http"

	"ez-finance/api/internal/auth"
)

func (h *Handler) requireSession(w http.ResponseWriter, r *http.Request) (string, bool) {
	subject, err := h.deps.VerifySession(r.Context(), r.Header.Values("Authorization"))
	if errors.Is(err, auth.ErrInvalidSession) {
		w.Header().Set("WWW-Authenticate", "Bearer")
		writeError(w, http.StatusUnauthorized, "invalid_session")
		return "", false
	}
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, "unavailable")
		return "", false
	}
	return subject, true
}
