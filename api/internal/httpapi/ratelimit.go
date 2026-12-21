package httpapi

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// DefaultRateLimitKeys caps the buckets held by one limiter, so a flood of
// distinct clients cannot grow the process memory without bound.
const DefaultRateLimitKeys = 4096

// Rate limit layers, used as fixed log labels. They never carry the key.
const (
	rateLayerIP    = "ip"
	rateLayerRead  = "read"
	rateLayerWrite = "write"
)

var (
	errRateLimited  = errors.New("rate limited")
	errRateCapacity = errors.New("rate limiter capacity exhausted")
)

// RateRule is a token bucket refilled at PerMinute tokens per minute, holding at most Burst.
type RateRule struct {
	PerMinute int
	Burst     int
}

// RateLimits groups the limiters of the financial routes. A nil field, or a nil
// *RateLimits in Dependencies, disables that layer.
type RateLimits struct {
	// TrustedProxyHops counts the proxies that append to X-Forwarded-For in front of the API.
	TrustedProxyHops int
	IP               *RateLimiter // before session verification, keyed by client IP
	Read             *RateLimiter // after session verification, keyed by subject, for GET
	Write            *RateLimiter // after session verification, keyed by subject, for mutations
}

type rateBucket struct {
	tokens float64
	last   time.Time
}

// RateLimiter is a process-local, thread-safe set of token buckets, one per key.
type RateLimiter struct {
	mu      sync.Mutex
	entries map[string]rateBucket
	perSec  float64
	burst   float64
	maxKeys int
	now     func() time.Time
}

// NewRateLimiter returns an empty limiter for rule holding at most maxKeys buckets.
// A nil now uses time.Now.
func NewRateLimiter(rule RateRule, maxKeys int, now func() time.Time) *RateLimiter {
	if now == nil {
		now = time.Now
	}
	return &RateLimiter{
		entries: map[string]rateBucket{},
		perSec:  float64(max(rule.PerMinute, 1)) / 60,
		burst:   float64(max(rule.Burst, 1)),
		maxKeys: max(maxKeys, 1),
		now:     now,
	}
}

// Allow takes one token for key. When none is left it returns errRateLimited and
// the wait until the next token; when every slot holds an active bucket it fails
// closed with errRateCapacity, without evicting the buckets of other clients.
func (l *RateLimiter) Allow(key string) (time.Duration, error) {
	if l == nil {
		return 0, nil
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	bucket, exists := l.entries[key]
	if exists {
		bucket.tokens = l.refill(bucket, now)
	} else {
		if len(l.entries) >= l.maxKeys {
			if wait := l.sweep(now); len(l.entries) >= l.maxKeys {
				return wait, errRateCapacity
			}
		}
		bucket.tokens = l.burst
	}
	bucket.last = now
	if bucket.tokens >= 1 {
		bucket.tokens--
		l.entries[key] = bucket
		return 0, nil
	}
	l.entries[key] = bucket
	return l.duration((1 - bucket.tokens) / l.perSec), errRateLimited
}

// refill must be called with mu held. A clock moving backwards adds nothing.
func (l *RateLimiter) refill(bucket rateBucket, now time.Time) float64 {
	elapsed := max(now.Sub(bucket.last).Seconds(), 0)
	return math.Min(l.burst, bucket.tokens+elapsed*l.perSec)
}

// sweep must be called with mu held. It drops the buckets already full again,
// whose removal cannot change a later decision, and returns the wait until the
// first remaining bucket refills.
func (l *RateLimiter) sweep(now time.Time) time.Duration {
	soonest := math.Inf(1)
	for key, bucket := range l.entries {
		tokens := l.refill(bucket, now)
		if tokens >= l.burst {
			delete(l.entries, key)
			continue
		}
		soonest = math.Min(soonest, (l.burst-tokens)/l.perSec)
	}
	if math.IsInf(soonest, 1) {
		return time.Second
	}
	return l.duration(soonest)
}

func (l *RateLimiter) duration(seconds float64) time.Duration {
	return time.Duration(math.Ceil(seconds * float64(time.Second)))
}

// retryAfterSeconds rounds the wait up to whole seconds, never below one.
func retryAfterSeconds(wait time.Duration) int64 {
	return max(int64((wait+time.Second-1)/time.Second), 1)
}

// allowRequest applies one layer. It writes the 429 itself and reports whether to go on.
func (h *Handler) allowRequest(w http.ResponseWriter, limiter *RateLimiter, layer, key string) bool {
	wait, err := limiter.Allow(key)
	if err == nil {
		return true
	}
	if errors.Is(err, errRateCapacity) && h.deps.Logger != nil {
		// Fixed labels only: never the IP, subject, token or headers.
		h.deps.Logger.Warn("rate limiter full", "layer", layer, "reason", "capacity_exhausted")
	}
	w.Header().Set("Retry-After", strconv.FormatInt(retryAfterSeconds(wait), 10))
	writeError(w, http.StatusTooManyRequests, "rate_limited")
	return false
}

// allowClient runs before session verification, so a limited IP never reaches Auth.
func (h *Handler) allowClient(w http.ResponseWriter, r *http.Request) bool {
	limits := h.deps.RateLimits
	if limits == nil {
		return true
	}
	return h.allowRequest(w, limits.IP, rateLayerIP, clientIP(r, limits.TrustedProxyHops))
}

// allowSubject runs after session verification and before any decoding or I/O.
func (h *Handler) allowSubject(w http.ResponseWriter, r *http.Request, subject string) bool {
	limits := h.deps.RateLimits
	if limits == nil {
		return true
	}
	limiter, layer := limits.Write, rateLayerWrite
	if r.Method == http.MethodGet {
		limiter, layer = limits.Read, rateLayerRead
	}
	// Subjects are UUIDs; compare them case-insensitively, as receipts does.
	return h.allowRequest(w, limiter, layer, strings.ToLower(subject))
}
