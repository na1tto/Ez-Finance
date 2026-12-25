package httpapi

import (
	"net/http/httptest"
	"testing"
)

func TestClientIP(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		remote string
		xff    []string
		hops   int
		want   string
	}{
		{name: "peer with port", remote: "203.0.113.7:4321", want: "203.0.113.7"},
		{name: "peer without port", remote: "203.0.113.7", want: "203.0.113.7"},
		{name: "forwarded header ignored without hops", remote: "203.0.113.7:1", xff: []string{"198.51.100.9"}, want: "203.0.113.7"},
		{name: "IPv6 peer", remote: "[2001:db8::1]:443", want: "2001:db8::/64"},
		{name: "IPv4-mapped peer", remote: "[::ffff:203.0.113.7]:443", want: "203.0.113.7"},
		{name: "zoned peer", remote: "[fe80::1%eth0]:443", want: "fe80::/64"},
		{name: "IPv6 neighbour shares the /64", remote: "[2001:db8::ffff:1:2:3]:443", want: "2001:db8::/64"},
		{name: "IPv6 next /64", remote: "[2001:db8:0:1::1]:443", want: "2001:db8:0:1::/64"},
		{name: "one hop takes the last entry", remote: "10.0.0.1:1", xff: []string{"198.51.100.9"}, hops: 1, want: "198.51.100.9"},
		{name: "one hop ignores a spoofed left entry", remote: "10.0.0.1:1",
			xff: []string{"1.2.3.4, 198.51.100.9"}, hops: 1, want: "198.51.100.9"},
		{name: "headers are joined in order", remote: "10.0.0.1:1",
			xff: []string{"1.2.3.4", "198.51.100.9 , 192.0.2.50"}, hops: 1, want: "192.0.2.50"},
		{name: "two hops", remote: "10.0.0.1:1",
			xff: []string{"1.2.3.4, 198.51.100.9", "192.0.2.50"}, hops: 2, want: "198.51.100.9"},
		{name: "forwarded IPv6", remote: "10.0.0.1:1", xff: []string{" 2001:db8::7 "}, hops: 1, want: "2001:db8::/64"},
		{name: "forwarded IPv4-mapped", remote: "10.0.0.1:1", xff: []string{"::ffff:198.51.100.9"}, hops: 1, want: "198.51.100.9"},
		{name: "forwarded with port", remote: "10.0.0.1:1", xff: []string{"198.51.100.9:80"}, hops: 1, want: "198.51.100.9"},
		{name: "missing header falls back", remote: "10.0.0.1:1", hops: 1, want: "10.0.0.1"},
		{name: "too few entries fall back", remote: "10.0.0.1:1", xff: []string{"198.51.100.9"}, hops: 2, want: "10.0.0.1"},
		{name: "invalid entry falls back", remote: "10.0.0.1:1", xff: []string{"1.2.3.4, unknown"}, hops: 1, want: "10.0.0.1"},
		{name: "empty entry falls back", remote: "10.0.0.1:1", xff: []string{"1.2.3.4,"}, hops: 1, want: "10.0.0.1"},
		{name: "artificial peer", remote: "pipe", want: "peer:pipe"},
		{name: "empty peer", remote: "", hops: 1, want: "peer:"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			req := httptest.NewRequestWithContext(t.Context(), "GET", "/v1/monthly", nil)
			req.RemoteAddr = tc.remote
			for _, value := range tc.xff {
				req.Header.Add("X-Forwarded-For", value)
			}
			if got := clientIP(req, tc.hops); got != tc.want {
				t.Fatalf("clientIP = %q; want %q", got, tc.want)
			}
		})
	}
}
