package finance

import "slices"

// The public contract repeats these lists; contract_test.go keeps them aligned.
var (
	expenseCategories = []string{
		"expense-food", "expense-transport", "expense-leisure",
		"expense-health", "expense-education", "expense-other",
	}
	incomeCategories = []string{"income-salary", "income-extra", "income-yield", "income-other"}
)

// ValidExpenseCategory reports whether an expense may use category.
func ValidExpenseCategory(category string) bool {
	return slices.Contains(expenseCategories, category)
}

// ValidMonthCategory accepts either kind of category for a monthly filter.
func ValidMonthCategory(category string) bool {
	return ValidIncomeCategory(category) || ValidExpenseCategory(category)
}

// ValidIncomeCategory reports whether an income may use category.
func ValidIncomeCategory(category string) bool {
	return slices.Contains(incomeCategories, category)
}
