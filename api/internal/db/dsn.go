package db

import (
	"errors"
	"net/netip"
	"net/url"
	"strings"

	"github.com/lib/pq"
)

var (
	// ErrUnverifiedTLS reports a remote server without explicit certificate verification.
	ErrUnverifiedTLS = errors.New("hosts outside loopback require sslmode=verify-full in the connection string")
	errInvalidDSN    = errors.New("invalid connection string")
)

// connectionConfig resolves dsn exactly as lib/pq does, environment and service file
// included, and refuses any server outside loopback that is not reached with
// sslmode=verify-full written in dsn itself. Its errors never carry a setting's value.
func connectionConfig(dsn string) (pq.Config, error) {
	cfg, err := pq.NewConfig(dsn)
	if err != nil {
		return pq.Config{}, errInvalidDSN
	}
	if onlyLoopback(cfg) {
		return cfg, nil
	}
	// A service file is outside dsn and overrides it, so it cannot name a remote server.
	if cfg.SSLMode != pq.SSLModeVerifyFull || cfg.Service != "" || !verifyFullInDSN(dsn) {
		return pq.Config{}, ErrUnverifiedTLS
	}
	return cfg, nil
}

func onlyLoopback(cfg pq.Config) bool {
	if !isLoopback(cfg.Host, cfg.Hostaddr) {
		return false
	}
	for _, other := range cfg.Multi {
		if !isLoopback(other.Host, other.Hostaddr) {
			return false
		}
	}
	return true
}

// isLoopback follows lib/pq: hostaddr, when present, is the address dialed. Unix
// sockets are not loopback, and lib/pq never uses TLS on them.
func isLoopback(host string, addr netip.Addr) bool {
	if addr.IsValid() {
		return addr.IsLoopback()
	}
	ip, err := netip.ParseAddr(host)
	return strings.EqualFold(host, "localhost") || (err == nil && ip.IsLoopback())
}

// verifyFullInDSN tells an explicit setting from one that came from PGSSLMODE or
// from sslrootcert=system. The caller has already checked the mode in effect.
func verifyFullInDSN(dsn string) bool {
	if strings.HasPrefix(dsn, "postgres://") || strings.HasPrefix(dsn, "postgresql://") {
		u, err := url.Parse(dsn)
		return err == nil && u.Query().Get("sslmode") == string(pq.SSLModeVerifyFull)
	}
	// The last key=value wins and beats the environment, so only dsn can undo this prefix.
	cfg, err := pq.NewConfig("sslmode=disable " + dsn)
	return err == nil && cfg.SSLMode == pq.SSLModeVerifyFull
}
