// Package env reads local runtime configuration.
package env

import "os"

// GetString returns the environment value or the fallback when unset.
func GetString(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok {
		return value
	}
	return fallback
}
