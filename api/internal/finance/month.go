package finance

import "time"

const maxMonthTotal = 9_007_199_254_740_991

// MonthFilter selects a civil month and optionally a category.
type MonthFilter struct {
	Month      string
	CategoryID string
}

// Month holds the authorized rows and the totals computed from those rows.
type Month struct {
	Month  string
	Items  []MonthItem
	Totals MonthTotals
}

// MonthItem is a persisted income or expense in the monthly result.
type MonthItem struct {
	ID          string
	Description string
	AmountCents int64
	OccurredOn  string
	CategoryID  string
	Kind        string
}

// MonthTotals holds integer cent amounts for a monthly result.
type MonthTotals struct {
	IncomeCents  int64
	ExpenseCents int64
	BalanceCents int64
}

// ValidMonth accepts canonical civil months in years 0001 through 9999.
func ValidMonth(month string) bool {
	const layout = "2006-01"
	civil, err := time.Parse(layout, month)
	return err == nil && civil.Year() >= 1 && civil.Format(layout) == month
}

// Add folds a persisted row into the totals. It returns false if either sum
// would exceed the range supported by the public monthly result.
func (totals *MonthTotals) Add(item MonthItem) bool {
	next := *totals
	switch item.Kind {
	case IncomeKind:
		next.IncomeCents += item.AmountCents
	case ExpenseKind:
		next.ExpenseCents += item.AmountCents
	}
	if next.IncomeCents > maxMonthTotal || next.ExpenseCents > maxMonthTotal {
		return false
	}
	next.BalanceCents = next.IncomeCents - next.ExpenseCents
	*totals = next
	return true
}
