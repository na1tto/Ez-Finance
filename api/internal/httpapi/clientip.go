package httpapi

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// clientIP returns the address used as the pre-Auth rate limit key.
//
// With no trusted proxy it is the peer address. Behind trustedProxyHops proxies
// that each append to X-Forwarded-For, it is the entry that many places from the
// right: entries further left were written by the client and may be spoofed.
// A missing or invalid entry falls back to the peer address.
func clientIP(r *http.Request, trustedProxyHops int) string {
	if trustedProxyHops > 0 {
		var entries []string
		for _, header := range r.Header.Values("X-Forwarded-For") {
			for entry := range strings.SplitSeq(header, ",") {
				entries = append(entries, strings.TrimSpace(entry))
			}
		}
		if index := len(entries) - trustedProxyHops; index >= 0 {
			if addr, ok := parseIP(entries[index]); ok {
				return addressKey(addr)
			}
		}
	}
	if addr, ok := parseIP(r.RemoteAddr); ok {
		return addressKey(addr)
	}
	// Only artificial peers (tests, in-process transports) reach here; the key
	// stays deterministic so they still share one bucket.
	return "peer:" + r.RemoteAddr
}

// addressKey groups IPv6 by /64, the block a single client usually controls, so
// rotating addresses inside it does not open new buckets. IPv4 stays per address.
func addressKey(addr netip.Addr) string {
	if addr.Is4() {
		return addr.String()
	}
	return netip.PrefixFrom(addr, 64).Masked().String()
}

// parseIP accepts an address with or without a port and normalizes IPv4-mapped
// IPv6 to IPv4, dropping any zone, so one client has one key.
func parseIP(value string) (netip.Addr, bool) {
	addr, err := netip.ParseAddr(value)
	if err != nil {
		host, _, splitErr := net.SplitHostPort(value)
		if splitErr != nil {
			return netip.Addr{}, false
		}
		if addr, err = netip.ParseAddr(host); err != nil {
			return netip.Addr{}, false
		}
	}
	return addr.Unmap().WithZone(""), true
}
