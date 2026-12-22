package finance

import (
	"errors"
	"strings"
	"time"
	"unicode/utf8"
)

// Transaction kinds identify which category catalog applies.
const (
	IncomeKind  = "income"
	ExpenseKind = "expense"
)

// maxAmountCents is the largest amount a single transaction may carry.
const maxAmountCents = 99_999_999

// maxDescriptionLength counts Unicode code points after trimming.
const maxDescriptionLength = 500

// Operation errors distinguish conflicts and missing records.
var (
	ErrCreateConflict      = errors.New("transaction UUID conflict")
	ErrTransactionNotFound = errors.New("transaction or operation receipt not found")
	ErrOperationConflict   = errors.New("operation ID already used")
	ErrMonthFull           = errors.New("monthly transaction limit reached")
)

// TransactionFields are the fields an owner can replace.
type TransactionFields struct {
	Kind        string
	Description string
	AmountCents int64
	OccurredOn  string
	CategoryID  string
}

// Transaction combines the record identifier and its financial fields.
type Transaction struct {
	ID string
	TransactionFields
}

// Operation identifies a mutation for one authenticated subject.
type Operation struct {
	ID          string
	OperationID string
}

// Replacement carries the operation and the complete new field values.
type Replacement struct {
	Operation
	Fields TransactionFields
}

// OperationReceipt identifies a completed transaction mutation.
type OperationReceipt struct {
	Operation
	Method string
}

// NormalizeID accepts only a hyphenated UUID and returns its canonical spelling.
func NormalizeID(id string) (string, bool) {
	if !uuidPattern.MatchString(id) {
		return "", false
	}
	return strings.ToLower(id), true
}

// NormalizeTransactionFields validates and canonicalizes editable transaction fields.
func NormalizeTransactionFields(input TransactionFields, now time.Time) (TransactionFields, bool) {
	var categoryOK bool
	switch input.Kind {
	case IncomeKind:
		categoryOK = ValidIncomeCategory(input.CategoryID)
	case ExpenseKind:
		categoryOK = ValidExpenseCategory(input.CategoryID)
	}
	if !categoryOK || input.AmountCents < 1 || input.AmountCents > maxAmountCents {
		return TransactionFields{}, false
	}
	input.Description = strings.Trim(input.Description, descriptionTrimSet)
	if input.Description == "" || strings.ContainsRune(input.Description, 0) {
		return TransactionFields{}, false
	}
	if utf8.RuneCountInString(input.Description) > maxDescriptionLength {
		return TransactionFields{}, false
	}
	if !validTransactionDate(input.OccurredOn, now) {
		return TransactionFields{}, false
	}
	return input, true
}
