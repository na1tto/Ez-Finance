package finance

// ValidExpenseCategory reports whether an expense may use category.
func ValidExpenseCategory(category string) bool {
	switch category {
	case "expense-food", "expense-transport", "expense-leisure",
		"expense-health", "expense-education", "expense-other":
		return true
	default:
		return false
	}
}

// ValidMonthCategory accepts either kind of category for a monthly filter.
func ValidMonthCategory(category string) bool {
	return ValidIncomeCategory(category) || ValidExpenseCategory(category)
}

// ValidIncomeCategory reports whether an income may use category.
func ValidIncomeCategory(category string) bool {
	switch category {
	case "income-salary", "income-extra", "income-yield", "income-other":
		return true
	default:
		return false
	}
}
