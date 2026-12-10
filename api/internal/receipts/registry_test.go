package receipts

import (
	"errors"
	"net/http"
	"sync"
	"testing"
	"time"

	"ez-finance/api/internal/finance"
)

//nolint:gocyclo // The assertions track one receipt across failed and successful commits.
func TestOperationReceiptsOnlyConfirmSuccessfulCommit(t *testing.T) {
	t.Parallel()
	clock := time.Now()
	receipts := New(2, time.Minute, func() time.Time { return clock })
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
	receipts := New(1, time.Minute, time.Now)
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
