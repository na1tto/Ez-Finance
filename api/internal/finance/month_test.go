package finance

import "testing"

func TestMonthTotalsContractRange(t *testing.T) {
	for _, tc := range []struct {
		name string
		kind string
		want MonthTotals
	}{
		{name: IncomeKind, kind: IncomeKind, want: MonthTotals{IncomeCents: maxMonthTotal, BalanceCents: maxMonthTotal}},
		{name: ExpenseKind, kind: ExpenseKind, want: MonthTotals{ExpenseCents: maxMonthTotal, BalanceCents: -maxMonthTotal}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var got MonthTotals
			if !got.Add(Transaction{TransactionFields: TransactionFields{Kind: tc.kind, AmountCents: maxMonthTotal}}) || got != tc.want {
				t.Fatalf("at the limit: got %+v, want %+v", got, tc.want)
			}
			if got.Add(Transaction{TransactionFields: TransactionFields{Kind: tc.kind, AmountCents: 1}}) || got != tc.want {
				t.Fatalf("over the limit: got %+v, want prior totals %+v", got, tc.want)
			}
		})
	}
}

func TestValidMonth(t *testing.T) {
	for month, want := range map[string]bool{"0001-01": true, "9999-12": true, "0000-01": false, "2026-1": false, "2026-00": false, "2026-13": false, "2026-01-01": false} {
		if got := ValidMonth(month); got != want {
			t.Errorf("ValidMonth(%q) = %t", month, got)
		}
	}
}
