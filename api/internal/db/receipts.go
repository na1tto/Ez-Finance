package db

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"

	"ez-finance/api/internal/finance"
)

const (
	operationReceiptLimit = 4096
	operationReceiptTTL   = 10 * time.Minute
)

var errOperationCapacity = errors.New("operation receipt capacity exhausted")

type operationKey struct {
	subject string
	opID    string
}

type operationEntry struct {
	expires time.Time // zero while the operation is in flight
	receipt finance.OperationReceipt
}

func (s *Store) GetOperationReceipt(_ context.Context, subject string, op finance.Operation) (finance.OperationReceipt, error) {
	// Proof is scoped to the verified subject, including after the underlying row is deleted.
	return s.receipts.lookup(subject, op)
}

// The registry belongs to this store/process; another replica cannot confirm its receipts.
type operationReceipts struct {
	mu      sync.Mutex
	entries map[operationKey]operationEntry
	limit   int
	ttl     time.Duration
	now     func() time.Time
}

func newOperationReceipts(limit int, ttl time.Duration, now func() time.Time) *operationReceipts {
	return &operationReceipts{entries: map[operationKey]operationEntry{}, limit: limit, ttl: ttl, now: now}
}

// run reserves the operation ID before I/O and only publishes a receipt after a confirmed commit.
// Failed or uncertain attempts retain a reservation for the same TTL, but have no receipt.
func (r *operationReceipts) run(
	subject string,
	op finance.Operation,
	method string,
	commit func() error,
) (finance.OperationReceipt, error) {
	key := receiptKey(subject, op.OperationID)
	if err := r.reserve(key); err != nil {
		return finance.OperationReceipt{}, err
	}
	var receipt finance.OperationReceipt
	defer func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		r.entries[key] = operationEntry{receipt: receipt, expires: r.now().Add(r.ttl)}
	}()
	if err := commit(); err != nil {
		return finance.OperationReceipt{}, err
	}
	receipt = finance.OperationReceipt{Operation: op, Method: method}
	return receipt, nil
}

func (r *operationReceipts) reserve(key operationKey) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := r.now()
	if _, exists := r.unexpired(key, now); exists {
		return finance.ErrOperationConflict
	}
	if len(r.entries) >= r.limit {
		for key := range r.entries {
			r.unexpired(key, now)
		}
		if len(r.entries) >= r.limit {
			// Fail before changing a row, rather than evict a live receipt or reservation.
			return errOperationCapacity
		}
	}
	r.entries[key] = operationEntry{}
	return nil
}

func (r *operationReceipts) lookup(subject string, op finance.Operation) (finance.OperationReceipt, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	entry, exists := r.unexpired(receiptKey(subject, op.OperationID), r.now())
	if !exists || entry.receipt.Method == "" || entry.receipt.ID != op.ID {
		return finance.OperationReceipt{}, finance.ErrTransactionNotFound
	}
	return entry.receipt, nil
}

func receiptKey(subject, operationID string) operationKey {
	// PostgreSQL UUID equality is case-insensitive; use the same identity here.
	return operationKey{subject: strings.ToLower(subject), opID: operationID}
}

// unexpired must be called with mu held. In-flight reservations cannot expire.
func (r *operationReceipts) unexpired(key operationKey, now time.Time) (operationEntry, bool) {
	entry, exists := r.entries[key]
	if exists && !entry.expires.IsZero() && !now.Before(entry.expires) {
		delete(r.entries, key)
		return operationEntry{}, false
	}
	return entry, exists
}
