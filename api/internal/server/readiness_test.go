package server

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

func TestReadinessProbeCachesForTwoSeconds(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		calls := 0
		var result error
		probe := ReadinessProbe(func(context.Context) error { calls++; return result })
		expect := func(stage, reason string, wantCalls int) {
			t.Helper()
			if got := probe(t.Context()); got != reason || calls != wantCalls {
				t.Fatalf("%s: reason %q after %d checks, want %q after %d", stage, got, calls, reason, wantCalls)
			}
		}
		expect("first", "", 1)
		result = context.DeadlineExceeded
		time.Sleep(2*time.Second - time.Nanosecond)
		expect("still fresh", "", 1)
		time.Sleep(time.Nanosecond)
		expect("expired", "timeout", 2)
		result = nil
		expect("failures are cached too", "timeout", 2)
		time.Sleep(2 * time.Second)
		expect("recovered", "", 3)
	})
}

func TestReadinessProbeSharesOneCheck(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var calls atomic.Int64
		release := make(chan struct{})
		probe := ReadinessProbe(func(ctx context.Context) error {
			calls.Add(1)
			if _, ok := ctx.Deadline(); !ok {
				t.Error("the check has no deadline of its own")
			}
			select {
			case <-release:
				return nil
			case <-ctx.Done():
				return ctx.Err()
			}
		})
		first, cancelFirst := context.WithCancel(t.Context())
		firstDone := make(chan string, 1)
		go func() { firstDone <- probe(first) }()
		synctest.Wait()
		others := make(chan string, 10)
		for range cap(others) {
			go func() { others <- probe(t.Context()) }()
		}
		synctest.Wait()
		// The caller that started the check leaves at once and does not stop it.
		cancelFirst()
		synctest.Wait()
		select {
		case reason := <-firstDone:
			if reason == "" {
				t.Fatal("a canceled caller was told the database is ready")
			}
		default:
			t.Fatal("a canceled caller kept waiting for the shared check")
		}
		if len(others) != 0 {
			t.Fatal("canceling one caller answered the others")
		}
		close(release)
		for range cap(others) {
			if reason := <-others; reason != "" {
				t.Fatalf("shared check failed: %q", reason)
			}
		}
		if calls.Load() != 1 {
			t.Fatalf("%d checks ran for simultaneous callers", calls.Load())
		}
	})
}

func TestReadinessProbeSurvivesPanic(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		broken := true
		probe := ReadinessProbe(func(context.Context) error {
			time.Sleep(time.Millisecond)
			if broken {
				panic(errors.New("DO_NOT_LOG_FIXTURE"))
			}
			return nil
		})
		reasons := make(chan string, 3)
		for range cap(reasons) {
			go func() { reasons <- probe(t.Context()) }()
		}
		for range cap(reasons) {
			if reason := <-reasons; reason != "probe_panic" {
				t.Fatalf("reason %q, want the fixed panic label", reason)
			}
		}
		broken = false
		time.Sleep(2 * time.Second)
		if reason := probe(t.Context()); reason != "" {
			t.Fatalf("probe did not recover: %q", reason)
		}
	})
}
