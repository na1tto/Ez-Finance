package finance

import "testing"

func TestCategoryMembership(t *testing.T) {
	for _, group := range []struct {
		categories     []string
		expense, month bool
	}{
		{[]string{"expense-food", "expense-transport", "expense-leisure", "expense-health", "expense-education", "expense-other"}, true, true},
		{[]string{"income-salary", "income-extra", "income-yield", "income-other"}, false, true},
		{[]string{"", "Expense-food", "expense-unknown", "income-unknown"}, false, false},
	} {
		for _, category := range group.categories {
			if got := ValidExpenseCategory(category); got != group.expense {
				t.Errorf("ValidExpenseCategory(%q) = %t", category, got)
			}
			if got := ValidMonthCategory(category); got != group.month {
				t.Errorf("ValidMonthCategory(%q) = %t", category, got)
			}
		}
	}
}
