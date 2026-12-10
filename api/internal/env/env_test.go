package env

import (
	"errors"
	"os"
	"testing"
)

func TestGetString(t *testing.T) {
	const key = "EZ_FINANCE_ENV_TEST_VALUE"
	const fallback = "fallback"
	t.Setenv(key, "present")
	if got := GetString(key, fallback); got != "present" {
		t.Fatalf("got %q for present variable", got)
	}
	t.Setenv(key, "")
	if got := GetString(key, fallback); got != "" {
		t.Fatalf("got %q for explicitly empty variable", got)
	}
	if err := os.Unsetenv(key); err != nil {
		t.Fatal(err)
	}
	if got := GetString(key, fallback); got != fallback {
		t.Fatalf("got %q for absent variable", got)
	}
}

func TestReadDotEnvValue(t *testing.T) {
	t.Chdir(t.TempDir())
	if _, err := ReadDotEnvValue("KEY"); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("missing .env: %v", err)
	}
	const fixture = "\ufeff # comment\nOTHER=ignore\n KEY = a=b \n"
	if err := os.WriteFile(".env", []byte(fixture), 0o600); err != nil {
		t.Fatal(err)
	}
	if got, err := ReadDotEnvValue("KEY"); err != nil || got != "a=b" {
		t.Fatalf("read literal value: %q, %v", got, err)
	}
	if got, err := ReadDotEnvValue("ABSENT"); err != nil || got != "" {
		t.Fatalf("read absent value: %q, %v", got, err)
	}
}
