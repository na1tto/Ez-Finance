package receipts

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"testing"
	"time"

	"ez-finance/api/internal/finance"
)

func TestOperationReceiptsOnlyConfirmSuccessfulCommit(t *testing.T) {
	t.Parallel()
	clock := time.Now()
	receipts := New(2, 2, time.Minute, func() time.Time { return clock })
	good := finance.Operation{ID: "row-a", OperationID: "op-good"}
	uncertain := finance.Operation{ID: "row-a", OperationID: "op-unknown"}
	commitErr := errors.New("commit outcome unknown")
	if _, err := receipts.Run("owner", uncertain, "PUT", func() error { return commitErr }); !errors.Is(err, commitErr) {
		t.Fatalf("mutation returned %v", err)
	}
	if _, err := receipts.Lookup("owner", uncertain); !errors.Is(err, finance.ErrTransactionNotFound) {
		t.Fatalf("uncertain commit returned receipt: %v", err)
	}
	if _, err := receipts.Run("owner", uncertain, "DELETE", func() error {
		t.Error("duplicate uncertain operation reached storage")
		return nil
	}); !errors.Is(err, finance.ErrOperationConflict) {
		t.Fatalf("unknown commit ID was not rejected: %v", err)
	}
	want := finance.OperationReceipt{Operation: good, Method: "DELETE"}
	if got, err := receipts.Run("owner", good, "DELETE", func() error { return nil }); err != nil || got != want {
		t.Fatalf("mutation receipt = %+v, %v", got, err)
	}
	if got, err := receipts.Lookup("OWNER", good); err != nil || got != want {
		t.Fatalf("lookup receipt with equivalent subject spelling = %+v, %v", got, err)
	}
	if _, err := receipts.Lookup("other", good); !errors.Is(err, finance.ErrTransactionNotFound) {
		t.Fatalf("foreign receipt lookup = %v", err)
	}
	wrong := finance.Operation{ID: "row-b", OperationID: good.OperationID}
	if _, err := receipts.Lookup("owner", wrong); !errors.Is(err, finance.ErrTransactionNotFound) {
		t.Fatalf("wrong resource receipt lookup = %v", err)
	}
	if _, err := receipts.Run("owner", wrong, "PUT", func() error {
		t.Error("operation ID was reused for another resource or method")
		return nil
	}); !errors.Is(err, finance.ErrOperationConflict) {
		t.Fatalf("wrong resource mutation = %v", err)
	}
	if _, err := receipts.Run("other", good, "PUT", func() error {
		t.Error("capacity exceeded")
		return nil
	}); !errors.Is(err, ErrCapacity) {
		t.Fatalf("expected capacity rejection, got %v", err)
	}
	if got, err := receipts.Lookup("owner", good); err != nil || got != want {
		t.Fatalf("capacity pressure evicted live receipt: %+v, %v", got, err)
	}
	clock = clock.Add(time.Minute)
	if _, err := receipts.Lookup("owner", good); !errors.Is(err, finance.ErrTransactionNotFound) {
		t.Fatalf("expired receipt lookup = %v", err)
	}
	if _, err := receipts.Run("other", good, "PUT", func() error { return nil }); err != nil {
		t.Fatalf("expired entries did not release capacity: %v", err)
	}
}

func TestOperationReceiptsReserveAcrossConcurrentRequests(t *testing.T) {
	t.Parallel()
	receipts := New(1, 1, time.Minute, time.Now)
	op := finance.Operation{ID: "row-a", OperationID: "op-a"}
	started, release, done := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	releaseRun := sync.OnceFunc(func() { close(release) })
	t.Cleanup(releaseRun)
	go func() {
		_, err := receipts.Run("owner", op, "PUT", func() error {
			close(started)
			<-release
			return nil
		})
		done <- err
	}()
	select {
	case <-started:
	case err := <-done:
		t.Fatalf("first operation never reserved the ID: %v", err)
	}
	if _, err := receipts.Lookup("owner", op); !errors.Is(err, finance.ErrTransactionNotFound) {
		t.Fatalf("uncommitted operation was confirmed: %v", err)
	}
	if _, err := receipts.Run("owner", op, "DELETE", func() error {
		t.Error("duplicate request reached storage")
		return nil
	}); !errors.Is(err, finance.ErrOperationConflict) {
		t.Fatalf("duplicate in-flight mutation = %v", err)
	}
	// The first operation remains the only possible publisher of this receipt.
	if _, err := receipts.Lookup("owner", op); !errors.Is(err, finance.ErrTransactionNotFound) {
		t.Fatalf("duplicate published a receipt while original was still running: %v", err)
	}
	releaseRun()
	if err := <-done; err != nil {
		t.Fatalf("first mutation failed after release: %v", err)
	}
	if got, err := receipts.Lookup("owner", op); err != nil || got.Method != http.MethodPut || got.Operation != op {
		t.Fatalf("original committed receipt = %+v, %v", got, err)
	}
}

func numbered(n int) finance.Operation {
	return finance.Operation{ID: "row", OperationID: strconv.Itoa(n)}
}

func succeed() error { return nil }

func TestOneSubjectCannotFillTheRegistry(t *testing.T) {
	t.Parallel()
	clock := time.Now()
	registry := New(DefaultLimit, DefaultSubjectLimit, DefaultTTL, func() time.Time { return clock })
	for n := range 512 {
		if _, err := registry.Run("greedy", numbered(n), "PUT", succeed); err != nil {
			t.Fatalf("operation %d: %v", n, err)
		}
	}
	if _, err := registry.Run("GREEDY", numbered(512), "PUT", func() error {
		t.Error("operation above the quota reached storage")
		return nil
	}); !errors.Is(err, ErrCapacity) {
		t.Fatalf("operation above the quota: %v", err)
	}
	if _, err := registry.Run("other", numbered(0), "PUT", succeed); err != nil {
		t.Fatalf("another subject was blocked: %v", err)
	}
	clock = clock.Add(DefaultTTL)
	if _, err := registry.Run("greedy", numbered(512), "PUT", succeed); err != nil {
		t.Fatalf("expired entries did not release the quota: %v", err)
	}
}

func TestOnlyACertainMissReleasesTheReservation(t *testing.T) {
	t.Parallel()
	registry := New(8, 1, time.Minute, time.Now)
	op := numbered(1)
	missing := fmt.Errorf("mutating: %w", finance.ErrTransactionNotFound)
	for range 3 {
		if _, err := registry.Run("owner", op, "PUT", func() error { return missing }); !errors.Is(err, finance.ErrTransactionNotFound) {
			t.Fatalf("missing row: %v", err)
		}
	}
	if len(registry.entries) != 0 {
		t.Fatal("a missing row kept its reservation")
	}
	func() {
		defer func() {
			if recover() == nil {
				t.Error("the panic was swallowed")
			}
		}()
		_, _ = registry.Run("owner", op, "PUT", func() error { panic("fixture") })
	}()
	if _, err := registry.Run("owner", op, "PUT", succeed); !errors.Is(err, finance.ErrOperationConflict) {
		t.Fatalf("a panic released the reservation: %v", err)
	}
	if _, err := registry.Run("owner", numbered(2), "PUT", succeed); !errors.Is(err, ErrCapacity) {
		t.Fatalf("an uncertain result left the quota: %v", err)
	}
	if _, err := registry.Lookup("owner", op); !errors.Is(err, finance.ErrTransactionNotFound) {
		t.Fatalf("an uncertain result has a receipt: %v", err)
	}
}

func TestAFullMonthReleasesTheReservation(t *testing.T) {
	t.Parallel()
	registry := New(8, 1, time.Minute, time.Now)
	full := fmt.Errorf("replacing: %w", finance.ErrMonthFull)
	if _, err := registry.Run("owner", numbered(1), "PUT", func() error { return full }); !errors.Is(err, finance.ErrMonthFull) {
		t.Fatalf("full month: %v", err)
	}
	if len(registry.entries) != 0 || len(registry.subjects) != 0 {
		t.Fatalf("a full month kept %d entries and %d counts", len(registry.entries), len(registry.subjects))
	}
	uncertain := errors.New("connection lost during commit")
	if _, err := registry.Run("owner", numbered(1), "PUT", func() error { return uncertain }); !errors.Is(err, uncertain) {
		t.Fatalf("the same operation after a full month: %v", err)
	}
	if _, err := registry.Run("owner", numbered(1), "PUT", succeed); !errors.Is(err, finance.ErrOperationConflict) {
		t.Fatalf("an uncertain result released the reservation: %v", err)
	}
	if _, err := registry.Run("owner", numbered(2), "PUT", succeed); !errors.Is(err, ErrCapacity) {
		t.Fatalf("an uncertain result left the quota: %v", err)
	}
}

func TestSubjectCountsDoNotLeak(t *testing.T) {
	t.Parallel()
	clock := time.Now()
	registry := New(4, 2, time.Minute, func() time.Time { return clock })
	for n := range 1000 {
		subject := "subject-" + strconv.Itoa(n)
		if _, err := registry.Run(subject, numbered(n), "PUT", succeed); err != nil {
			t.Fatalf("subject %d: %v", n, err)
		}
		if _, err := registry.Run(subject, numbered(n+1), "PUT", func() error { return finance.ErrTransactionNotFound }); err == nil {
			t.Fatal("expected a missing row")
		}
		clock = clock.Add(time.Minute)
		if n%2 == 0 { // Expiry through a lookup must update the count as well.
			_, _ = registry.Lookup(subject, numbered(n))
		}
		if len(registry.subjects) > 4 || len(registry.entries) > 4 {
			t.Fatalf("after %d subjects: %d counts, %d entries", n+1, len(registry.subjects), len(registry.entries))
		}
	}
	for key := range registry.entries {
		registry.unexpired(key, clock)
	}
	if len(registry.subjects) != 0 {
		t.Fatalf("%d subject counts left without entries", len(registry.subjects))
	}
}
