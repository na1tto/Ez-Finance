package finance

import (
	"errors"
	"testing"
	"time"
)

func TestCurrentMonthUsesSaoPaulo(t *testing.T) {
	for _, tc := range []struct{ now, want string }{
		// UTC is already in the next month or year while São Paulo is not.
		{"2027-01-01T02:59:59Z", "2026-12"},
		{"2027-01-01T03:00:00Z", "2027-01"},
		{"2026-03-01T01:00:00Z", "2026-02"},
		{"2026-12-15T12:00:00Z", "2026-12"},
	} {
		now, err := time.Parse(time.RFC3339, tc.now)
		if err != nil {
			t.Fatal(err)
		}
		got, err := CurrentMonth(now)
		if err != nil || got != tc.want {
			t.Errorf("CurrentMonth(%s) = %q, %v; want %q", tc.now, got, err, tc.want)
		}
		if err := CheckBudgetMonth(tc.want, now); err != nil {
			t.Errorf("CheckBudgetMonth(%q, %s) = %v", tc.want, tc.now, err)
		}
	}
}

func TestCheckBudgetMonthClosesOtherMonths(t *testing.T) {
	now := time.Date(2027, 1, 1, 2, 0, 0, 0, time.UTC)
	// Past, the UTC month and a later year are all read-only.
	for _, month := range []string{"2026-11", "2027-01", "2027-12"} {
		if err := CheckBudgetMonth(month, now); !errors.Is(err, ErrBudgetMonthClosed) {
			t.Errorf("CheckBudgetMonth(%q) = %v, want ErrBudgetMonthClosed", month, err)
		}
	}
}

func TestValidBudgetChange(t *testing.T) {
	cents := func(value int64) *int64 { return &value }
	for _, tc := range []struct {
		name   string
		change BudgetChange
		want   bool
	}{
		{"zero", BudgetChange{"2026-12", "expense-food", cents(0)}, false},
		{"negative", BudgetChange{"2026-12", "expense-food", cents(-1)}, false},
		{"minimum", BudgetChange{"2026-12", "expense-food", cents(1)}, true},
		{"maximum", BudgetChange{"2026-12", "expense-other", cents(99_999_999)}, true},
		{"above maximum", BudgetChange{"2026-12", "expense-food", cents(100_000_000)}, false},
		{"removal", BudgetChange{"2026-12", "expense-food", nil}, true},
		{"income category", BudgetChange{"2026-12", "income-salary", cents(1)}, false},
		{"unknown category", BudgetChange{"2026-12", "food", nil}, false},
		{"invalid month", BudgetChange{"2026-13", "expense-food", cents(1)}, false},
		{"missing month", BudgetChange{"", "expense-food", nil}, false},
	} {
		if got := ValidBudgetChange(tc.change); got != tc.want {
			t.Errorf("%s: ValidBudgetChange() = %v, want %v", tc.name, got, tc.want)
		}
	}
}
