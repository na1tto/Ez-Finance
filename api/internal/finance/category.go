// Package finance owns financial data and rules shared by HTTP and persistence.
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
	return validIncomeCategory(category) || ValidExpenseCategory(category)
}

func validIncomeCategory(category string) bool {
	switch category {
	case "income-salary", "income-extra", "income-yield", "income-other":
		return true
	default:
		return false
	}
}
