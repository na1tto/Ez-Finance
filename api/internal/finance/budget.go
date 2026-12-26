package finance

import (
	"errors"
	"fmt"
	"time"
)

// ErrBudgetMonthClosed reports a write outside the current civil month.
var ErrBudgetMonthClosed = errors.New("budget month is read-only")

// BudgetLimit is the monthly spending limit of one expense category.
type BudgetLimit struct {
	CategoryID string
	LimitCents int64
}

// Budget holds the limits in force in a civil month, ordered by category.
type Budget struct {
	Month  string
	Limits []BudgetLimit
}

// BudgetChange sets the limit of a category from a month on; a nil LimitCents removes it.
type BudgetChange struct {
	Month      string
	CategoryID string
	LimitCents *int64
}

// ValidBudgetChange checks the month format, the category and the amount.
func ValidBudgetChange(change BudgetChange) bool {
	if !ValidMonth(change.Month) || !ValidExpenseCategory(change.CategoryID) {
		return false
	}
	return change.LimitCents == nil || (*change.LimitCents >= 1 && *change.LimitCents <= maxAmountCents)
}

// CurrentMonth returns the civil month (YYYY-MM) of now in America/Sao_Paulo.
func CurrentMonth(now time.Time) (string, error) {
	today, err := civilToday(now)
	if err != nil {
		return "", fmt.Errorf("reading the current month: %w", err)
	}
	return today[:len("2006-01")], nil
}

// CheckBudgetMonth returns ErrBudgetMonthClosed unless month is the current one.
func CheckBudgetMonth(month string, now time.Time) error {
	current, err := CurrentMonth(now)
	if err != nil {
		return err
	}
	if month != current {
		return ErrBudgetMonthClosed
	}
	return nil
}
