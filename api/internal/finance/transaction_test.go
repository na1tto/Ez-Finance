package finance

import (
	"strings"
	"testing"
	"time"
	_ "time/tzdata"
)

func TestDescriptionLimitCountsCodePointsAfterTrim(t *testing.T) {
	now := time.Date(2026, time.December, 1, 12, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name, description string
		valid             bool
	}{
		{name: "at the limit", description: strings.Repeat("a", 500), valid: true},
		{name: "multibyte at the limit", description: strings.Repeat("😀", 500), valid: true},
		{name: "padding does not count", description: " \uFEFF" + strings.Repeat("ç", 500) + "\u2028 ", valid: true},
		{name: "one above", description: strings.Repeat("a", 501)},
		{name: "multibyte above", description: strings.Repeat("😀", 501)},
		{name: "combining marks count", description: strings.Repeat("e\u0301", 251)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, ok := NormalizeTransactionFields(TransactionFields{
				Kind: ExpenseKind, Description: tc.description, AmountCents: 1,
				OccurredOn: "2026-12-01", CategoryID: "expense-food",
			}, now)
			if ok != tc.valid {
				t.Fatalf("valid = %t, want %t", ok, tc.valid)
			}
		})
	}
}

func TestNormalizeID(t *testing.T) {
	const id = "41992281-26da-4400-89cc-52117832c18e"
	for _, raw := range []string{id, strings.ToUpper(id), strings.ReplaceAll(id, "-", ""), "{" + id + "}", " " + id, id[:35] + "g", ""} {
		got, ok := NormalizeID(raw)
		wantOK := raw == id || raw == strings.ToUpper(id)
		if ok != wantOK || (wantOK && got != id) || (!wantOK && got != "") {
			t.Errorf("NormalizeID(%q) = %q, %t", raw, got, ok)
		}
	}
}

func TestNormalizeTransactionFields(t *testing.T) {
	// The São Paulo civil day changes at 03:00 UTC on this date.
	midnight := time.Date(2026, 11, 13, 3, 0, 0, 0, time.UTC)
	base := TransactionFields{Kind: ExpenseKind, CategoryID: "expense-food", AmountCents: 1, Description: "Almoço", OccurredOn: "2026-11-12"}
	for _, tc := range []struct {
		name        string
		change      func(*TransactionFields)
		valid       bool
		description string
	}{
		{"minimum cents", func(f *TransactionFields) { f.AmountCents = 1 }, true, "Almoço"},
		{"maximum cents", func(f *TransactionFields) { f.AmountCents = 99_999_999 }, true, "Almoço"},
		{"zero cents", func(f *TransactionFields) { f.AmountCents = 0 }, false, ""},
		{"over maximum cents", func(f *TransactionFields) { f.AmountCents = 100_000_000 }, false, ""},
		{"ECMAScript trim", func(f *TransactionFields) { f.Description = "\ufeff\u00a0Almoço\u2028" }, true, "Almoço"},
		{"non-trimmed Unicode", func(f *TransactionFields) { f.Description = "\u0085Almoço" }, true, "\u0085Almoço"},
		{"only whitespace", func(f *TransactionFields) { f.Description = "\ufeff\t " }, false, ""},
		{"embedded NUL", func(f *TransactionFields) { f.Description = "A\x00B" }, false, ""},
		{"future day", func(f *TransactionFields) { f.OccurredOn = "2026-11-13" }, false, ""},
		{"invalid leap day", func(f *TransactionFields) { f.OccurredOn = "1900-02-29" }, false, ""},
		{"valid leap day", func(f *TransactionFields) { f.OccurredOn = "2000-02-29" }, true, "Almoço"},
		{"year zero", func(f *TransactionFields) { f.OccurredOn = "0000-01-01" }, false, ""},
		{"unknown kind", func(f *TransactionFields) { f.Kind = "other" }, false, ""},
		{"income rejects expense category", func(f *TransactionFields) { f.Kind = IncomeKind }, false, ""},
		{"expense rejects income category", func(f *TransactionFields) { f.CategoryID = "income-salary" }, false, ""},
		{"income category", func(f *TransactionFields) { f.Kind = IncomeKind; f.CategoryID = "income-salary" }, true, "Almoço"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			in := base
			tc.change(&in)
			got, ok := NormalizeTransactionFields(in, midnight.Add(-time.Nanosecond))
			want := TransactionFields{}
			if tc.valid {
				want = in
				want.Description = tc.description
			}
			if ok != tc.valid || got != want {
				t.Errorf("got %+v, %t; want %+v, %t", got, ok, want, tc.valid)
			}
		})
	}
	base.OccurredOn = "2026-11-13"
	if got, ok := NormalizeTransactionFields(base, midnight); !ok || got != base {
		t.Errorf("new civil day at midnight: %+v, %t", got, ok)
	}
}
