package httpapi

import (
	"errors"
	"net/http"

	"ez-finance/api/internal/auth"
)

// requireSession gates every financial route: the client IP limit, then the
// session, then the subject limit for reads or writes, before any decoding or I/O.
func (h *Handler) requireSession(w http.ResponseWriter, r *http.Request) (string, bool) {
	if !h.allowClient(w, r) {
		return "", false
	}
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
	if !h.allowSubject(w, r, subject) {
		return "", false
	}
	return subject, true
}
