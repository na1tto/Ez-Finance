package httpapi

import (
	"errors"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// fakeClock is a manual clock safe to read from concurrent requests.
type fakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func newFakeClock() *fakeClock {
	return &fakeClock{now: time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)}
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

func TestRateLimiterBurstAndRefill(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	// 60 per minute: one token per second, three held at most.
	limiter := NewRateLimiter(RateRule{PerMinute: 60, Burst: 3}, 16, clock.Now)
	for i := range 3 {
		if wait, err := limiter.Allow("a"); err != nil || wait != 0 {
			t.Fatalf("burst request %d: %v, %v", i, wait, err)
		}
	}
	wait, err := limiter.Allow("a")
	if !errors.Is(err, errRateLimited) || wait != time.Second {
		t.Fatalf("over burst: %v, %v; want %v", wait, err, time.Second)
	}
	// A rejected request takes no token: the wait shrinks only with time.
	clock.Advance(400 * time.Millisecond)
	if wait, err := limiter.Allow("a"); !errors.Is(err, errRateLimited) || wait != 600*time.Millisecond {
		t.Fatalf("partial refill: %v, %v", wait, err)
	}
	if retryAfterSeconds(600*time.Millisecond) != 1 {
		t.Fatal("a partial second must round up to 1")
	}
	clock.Advance(600 * time.Millisecond)
	if _, err := limiter.Allow("a"); err != nil {
		t.Fatalf("after one second: %v", err)
	}
	if _, err := limiter.Allow("a"); !errors.Is(err, errRateLimited) {
		t.Fatalf("refill gave more than one token: %v", err)
	}
	// Refill never exceeds the burst.
	clock.Advance(time.Hour)
	for i := range 3 {
		if _, err := limiter.Allow("a"); err != nil {
			t.Fatalf("after idle, request %d: %v", i, err)
		}
	}
	if _, err := limiter.Allow("a"); !errors.Is(err, errRateLimited) {
		t.Fatalf("idle time exceeded the burst: %v", err)
	}
	// Other keys keep their own bucket.
	if _, err := limiter.Allow("b"); err != nil {
		t.Fatalf("independent key: %v", err)
	}
}

func TestRateLimiterRetryAfterRoundsUp(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	// 7 per minute: a token every 8.57s.
	limiter := NewRateLimiter(RateRule{PerMinute: 7, Burst: 1}, 4, clock.Now)
	if _, err := limiter.Allow("a"); err != nil {
		t.Fatal(err)
	}
	wait, err := limiter.Allow("a")
	if !errors.Is(err, errRateLimited) || retryAfterSeconds(wait) != 9 {
		t.Fatalf("got %v (%ds), %v; want 9s", wait, retryAfterSeconds(wait), err)
	}
	for _, tc := range []struct {
		wait time.Duration
		want int64
	}{{0, 1}, {time.Nanosecond, 1}, {time.Second, 1}, {time.Second + 1, 2}, {59 * time.Second, 59}} {
		if got := retryAfterSeconds(tc.wait); got != tc.want {
			t.Errorf("retryAfterSeconds(%v) = %d; want %d", tc.wait, got, tc.want)
		}
	}
}

func TestRateLimiterClockBackwards(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	limiter := NewRateLimiter(RateRule{PerMinute: 60, Burst: 1}, 4, clock.Now)
	if _, err := limiter.Allow("a"); err != nil {
		t.Fatal(err)
	}
	clock.Advance(-time.Hour)
	if wait, err := limiter.Allow("a"); !errors.Is(err, errRateLimited) || wait != time.Second {
		t.Fatalf("clock moved back: %v, %v", wait, err)
	}
}

func TestRateLimiterSweepsIdleBucketsAtCapacity(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	limiter := NewRateLimiter(RateRule{PerMinute: 60, Burst: 2}, 3, clock.Now)
	for _, key := range []string{"a", "b", "c"} {
		if _, err := limiter.Allow(key); err != nil {
			t.Fatal(err)
		}
	}
	// Every bucket still misses a token: a new key fails closed, nobody is evicted.
	wait, err := limiter.Allow("d")
	if !errors.Is(err, errRateCapacity) || wait != time.Second {
		t.Fatalf("full limiter: %v, %v", wait, err)
	}
	if len(limiter.entries) != 3 {
		t.Fatalf("capacity failure changed the table: %d entries", len(limiter.entries))
	}
	// Known keys keep being served from their own bucket.
	if _, err := limiter.Allow("a"); err != nil {
		t.Fatalf("existing key at capacity: %v", err)
	}
	// b and c refill completely after 1s; a spent its last token and is still active.
	clock.Advance(time.Second)
	if _, err := limiter.Allow("d"); err != nil {
		t.Fatalf("after idle buckets refilled: %v", err)
	}
	if _, ok := limiter.entries["a"]; !ok || len(limiter.entries) != 2 {
		t.Fatalf("sweep must keep active buckets and drop only full ones: %v", limiter.entries)
	}
}

func TestRateLimiterNilAllows(t *testing.T) {
	t.Parallel()
	var limiter *RateLimiter
	if wait, err := limiter.Allow("a"); err != nil || wait != 0 {
		t.Fatalf("nil limiter: %v, %v", wait, err)
	}
}

func TestRateLimiterConcurrent(t *testing.T) {
	t.Parallel()
	clock := newFakeClock()
	limiter := NewRateLimiter(RateRule{PerMinute: 1, Burst: 50}, DefaultRateLimitKeys, clock.Now)
	var allowed atomic.Int64
	var wg sync.WaitGroup
	for worker := range 8 {
		wg.Go(func() {
			for i := range 40 {
				// Half the calls share one key; the rest use distinct keys.
				key := "shared"
				if i%2 == 1 {
					key = strconv.Itoa(worker) + "-" + strconv.Itoa(i)
				}
				if _, err := limiter.Allow(key); err == nil && key == "shared" {
					allowed.Add(1)
				}
			}
		})
	}
	wg.Wait()
	if got := allowed.Load(); got != 50 {
		t.Fatalf("shared key allowed %d requests; want exactly the burst of 50", got)
	}
}
