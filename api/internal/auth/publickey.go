package auth

import (
	"encoding/base64"
	"encoding/json"
	"strings"
)

// validPublicKey refuses keys that could bypass RLS. The key goes out on every
// verification, so only a publishable or legacy anon key may be configured.
func validPublicKey(key string) bool {
	if key == "" || strings.ContainsAny(key, " \t\r\n") || strings.HasPrefix(key, "sb_secret_") {
		return false
	}
	// Three segments mean a legacy JWT key, whose role must be readable and exact.
	segments := strings.Split(key, ".")
	return len(segments) != 3 || legacyKeyRole(segments[1]) == "anon"
}

func legacyKeyRole(payload string) string {
	data, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(payload, "="))
	if err != nil {
		return ""
	}
	// A map keeps member names exact; a struct would also match "Role".
	var claims map[string]any
	if json.Unmarshal(data, &claims) != nil {
		return ""
	}
	role, _ := claims["role"].(string)
	return role
}
