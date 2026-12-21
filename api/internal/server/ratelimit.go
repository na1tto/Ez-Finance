package server

import (
	"time"

	"ez-finance/api/internal/httpapi"
)

// RateLimitRule is a token bucket: PerMinute tokens per minute, at most Burst held.
type RateLimitRule struct {
	PerMinute int
	Burst     int
}

// RateLimitConfig sets the in-memory limits of the financial routes.
type RateLimitConfig struct {
	// TrustedProxyHops counts the proxies that append to X-Forwarded-For (1 on Cloud Run).
	TrustedProxyHops int
	IP               RateLimitRule // per client IP, before session verification
	Read             RateLimitRule // per subject, GET
	Write            RateLimitRule // per subject, POST, PUT and DELETE
}

// DefaultRateLimitConfig returns the limits used when no variable overrides them.
func DefaultRateLimitConfig() RateLimitConfig {
	return RateLimitConfig{
		IP:    RateLimitRule{PerMinute: 300, Burst: 100},
		Read:  RateLimitRule{PerMinute: 120, Burst: 30},
		Write: RateLimitRule{PerMinute: 120, Burst: 100},
	}
}

func rateLimits(cfg RateLimitConfig, now func() time.Time) *httpapi.RateLimits {
	limiter := func(rule RateLimitRule) *httpapi.RateLimiter {
		return httpapi.NewRateLimiter(
			httpapi.RateRule{PerMinute: rule.PerMinute, Burst: rule.Burst},
			httpapi.DefaultRateLimitKeys,
			now,
		)
	}
	return &httpapi.RateLimits{
		TrustedProxyHops: cfg.TrustedProxyHops,
		IP:               limiter(cfg.IP),
		Read:             limiter(cfg.Read),
		Write:            limiter(cfg.Write),
	}
}
