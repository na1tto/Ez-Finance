package env

import (
	"bufio"
	"os"
	"strings"
)

// ReadDotEnvValue reads a literal KEY=value entry from .env without changing the process environment.
func ReadDotEnvValue(key string) (string, error) {
	file, err := os.Open(".env")
	if err != nil {
		return "", err
	}
	// Read-only file: preserve the scanner result after cleanup.
	defer func() { _ = file.Close() }()

	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(strings.TrimPrefix(scanner.Text(), "\uFEFF"))
		name, value, found := strings.Cut(line, "=")
		if found && strings.TrimSpace(name) == key {
			return strings.TrimSpace(value), nil
		}
	}
	return "", scanner.Err()
}
