package finance

import (
	"regexp"

	"time"
)

// ECMAScript String.trim, matching the database trigger.
const expenseTrim = "\u0009\u000A\u000B\u000C\u000D\u0020\u00A0\u1680" +
	"\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF"

var expenseUUID = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// ErrExpenseConflict covers both divergent intent and an inaccessible UUID.
var ErrExpenseConflict = ErrCreateConflict

// ExpenseInput describes an expense intent. The owner is supplied separately by the caller.
type ExpenseInput struct {
	ID          string
	Description string
	AmountCents int64
	OccurredOn  string
	CategoryID  string
}

// Expense is the committed result of a create or replay operation.
type Expense struct {
	ExpenseInput
	Kind string
}

// NormalizeExpense checks the intent against the civil day in São Paulo.
func NormalizeExpense(input ExpenseInput, now time.Time) (ExpenseInput, bool) {
	id, ok := NormalizeID(input.ID)
	if !ok {
		return ExpenseInput{}, false
	}
	fields, ok := NormalizeTransactionFields(TransactionFields{
		Kind: ExpenseKind, Description: input.Description, AmountCents: input.AmountCents,
		OccurredOn: input.OccurredOn, CategoryID: input.CategoryID,
	}, now)
	if !ok {
		return ExpenseInput{}, false
	}
	input.ID = id
	input.Description = fields.Description
	return input, true
}

func validExpenseDate(date string, now time.Time) bool {
	civil, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return false
	}
	if civil.Year() < 1 || civil.Format(time.DateOnly) != date {
		return false
	}
	saoPaulo, err := time.LoadLocation("America/Sao_Paulo")
	return err == nil && date <= now.In(saoPaulo).Format(time.DateOnly)
}
