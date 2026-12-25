package server

import (
	"context"
	"sync"
	"time"

	"ez-finance/api/internal/db"
)

const (
	readinessTTL     = 2 * time.Second
	readinessTimeout = 3 * time.Second // above the store's own 2 s limit
	probePanicReason = "probe_panic"
)

// readinessRun is one check shared by every caller that arrives while it runs.
type readinessRun struct {
	done   chan struct{} // closed once reason is set
	reason string
}

// readiness keeps the public probe from turning each request into database work.
type readiness struct {
	check func(context.Context) error

	mu      sync.Mutex
	current *readinessRun // nil when no check is running
	reason  string
	expires time.Time // zero until the first check ends
}

// ReadinessProbe returns a probe that answers "" when check succeeds, or a log-safe
// failure label. Results are kept for two seconds and simultaneous calls share one
// check, which does not depend on the context of whoever started it.
func ReadinessProbe(check func(context.Context) error) func(context.Context) string {
	return (&readiness{check: check}).probe
}

func (p *readiness) probe(ctx context.Context) string {
	p.mu.Lock()
	if time.Now().Before(p.expires) {
		defer p.mu.Unlock()
		return p.reason
	}
	run := p.current
	if run == nil {
		run = &readinessRun{done: make(chan struct{}), reason: probePanicReason}
		p.current = run
		go p.execute(context.WithoutCancel(ctx), run)
	}
	p.mu.Unlock()
	select {
	case <-run.done:
		return run.reason
	case <-ctx.Done():
		return db.FailureReason(ctx.Err())
	}
}

// execute always publishes a result: the panic label stays when check does not return.
func (p *readiness) execute(ctx context.Context, run *readinessRun) {
	defer func() {
		_ = recover() // The value may carry private details; the label is enough.
		p.mu.Lock()
		p.current, p.reason, p.expires = nil, run.reason, time.Now().Add(readinessTTL)
		p.mu.Unlock()
		close(run.done)
	}()
	ctx, cancel := context.WithTimeout(ctx, readinessTimeout)
	defer cancel()
	if err := p.check(ctx); err != nil {
		run.reason = db.FailureReason(err)
		return
	}
	run.reason = ""
}
