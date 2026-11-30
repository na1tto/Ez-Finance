package finance

import "testing"

func TestMonthTotalsContractRange(t *testing.T) {
	for _, tc := range []struct {
		name string
		kind string
		want MonthTotals
	}{
		{name: "income", kind: "income", want: MonthTotals{IncomeCents: maxMonthTotal, BalanceCents: maxMonthTotal}},
		{name: "expense", kind: "expense", want: MonthTotals{ExpenseCents: maxMonthTotal, BalanceCents: -maxMonthTotal}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var got MonthTotals
			if !got.Add(MonthItem{Kind: tc.kind, AmountCents: maxMonthTotal}) || got != tc.want {
				t.Fatalf("at the limit: got %+v, want %+v", got, tc.want)
			}
			if got.Add(MonthItem{Kind: tc.kind, AmountCents: 1}) || got != tc.want {
				t.Fatalf("over the limit: got %+v, want prior totals %+v", got, tc.want)
			}
		})
	}
}
