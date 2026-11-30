package httpapi

import (
	"encoding/json"
	"net/http"
)

// transactionResponse is shared by the POST result and individual monthly items.
type transactionResponse struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	AmountCents int64  `json:"amountCents"`
	OccurredOn  string `json:"occurredOn"`
	CategoryID  string `json:"categoryId"`
	Kind        string `json:"kind"`
}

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
	_ = json.NewEncoder(w).Encode(payload)
}
