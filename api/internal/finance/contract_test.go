package finance

import (
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// openAPIPath is the hand-maintained public contract, relative to this package.
const openAPIPath = "../../../contracts/openapi.yaml"

// TestOpenAPIMatchesFinanceRules keeps the category enums and numeric limits
// replicated in the OpenAPI contract aligned with the Go rules.
func TestOpenAPIMatchesFinanceRules(t *testing.T) {
	data, err := os.ReadFile(openAPIPath)
	if err != nil {
		t.Fatal(err)
	}
	doc := append(yamlLines{documentHeader}, strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")...)
	schemas := doc.child(t, "components").child(t, "schemas")

	t.Run("categories", func(t *testing.T) {
		for _, tc := range []struct {
			schema string
			want   []string
		}{
			{"ExpenseInput", expenseCategories},
			{"Expense", expenseCategories},
			{"Income", incomeCategories},
		} {
			got := schemas.child(t, tc.schema).child(t, "properties").child(t, "categoryId").child(t, "enum").list()
			if !slices.Equal(got, tc.want) {
				t.Errorf("%s.categoryId enum = %q, want %q", tc.schema, got, tc.want)
			}
		}
		params := doc.child(t, "paths").child(t, "/v1/monthly").child(t, "get").child(t, "parameters")
		got := params.after(t, "name: categoryId").child(t, "schema").child(t, "enum").list()
		if want := slices.Concat(expenseCategories, incomeCategories); !slices.Equal(got, want) {
			t.Errorf("getMonth categoryId enum = %q, want %q", got, want)
		}
	})

	t.Run("kinds", func(t *testing.T) {
		for _, tc := range []struct {
			schema string
			want   []string
		}{
			{"TransactionFields", []string{IncomeKind, ExpenseKind}},
			{"Expense", []string{ExpenseKind}},
			{"Income", []string{IncomeKind}},
		} {
			got := schemas.child(t, tc.schema).child(t, "properties").child(t, "kind").enum(t)
			if !slices.Equal(got, tc.want) {
				t.Errorf("%s.kind enum = %q, want %q", tc.schema, got, tc.want)
			}
		}
	})

	t.Run("amountCents", func(t *testing.T) {
		for _, schema := range []string{"TransactionFields", "ExpenseInput", "Expense", "Income"} {
			amount := schemas.child(t, schema).child(t, "properties").child(t, "amountCents")
			if got := amount.integer(t, "minimum"); got != 1 {
				t.Errorf("%s.amountCents minimum = %d, want 1", schema, got)
			}
			if got := amount.integer(t, "maximum"); got != maxAmountCents {
				t.Errorf("%s.amountCents maximum = %d, want %d", schema, got, maxAmountCents)
			}
		}
	})

	t.Run("totals", func(t *testing.T) {
		totals := schemas.child(t, "Month").child(t, "properties").child(t, "totals").child(t, "properties")
		for _, tc := range []struct {
			field    string
			min, max int64
		}{
			{"incomeCents", 0, maxMonthTotal},
			{"expenseCents", 0, maxMonthTotal},
			{"balanceCents", -maxMonthTotal, maxMonthTotal},
		} {
			field := totals.child(t, tc.field)
			if got := field.integer(t, "minimum"); got != tc.min {
				t.Errorf("totals.%s minimum = %d, want %d", tc.field, got, tc.min)
			}
			if got := field.integer(t, "maximum"); got != tc.max {
				t.Errorf("totals.%s maximum = %d, want %d", tc.field, got, tc.max)
			}
		}
	})
}

// yamlLines is a block of the contract: its first line is the header and the
// rest are the lines nested under it. It reads only the indentation-based
// subset of YAML used by contracts/openapi.yaml, so no parser dependency is needed.
type yamlLines []string

// documentHeader is a synthetic header that holds the whole file.
const documentHeader = "\x00"

func indentOf(line string) int {
	if line == documentHeader {
		return -1
	}
	return len(line) - len(strings.TrimLeft(line, " "))
}

// nested returns the lines more indented than the header at index i.
func (b yamlLines) nested(i int) yamlLines {
	end := i + 1
	for end < len(b) && (strings.TrimSpace(b[end]) == "" || indentOf(b[end]) > indentOf(b[i])) {
		end++
	}
	return b[i:end]
}

// body returns the non-blank lines under the header.
func (b yamlLines) body() yamlLines {
	var out yamlLines
	for _, line := range b[1:] {
		if strings.TrimSpace(line) != "" {
			out = append(out, line)
		}
	}
	return out
}

// child finds the direct child mapping key under the header of b.
func (b yamlLines) child(t *testing.T, key string) yamlLines {
	t.Helper()
	level := -1
	for i := 1; i < len(b); i++ {
		trimmed := strings.TrimSpace(b[i])
		if trimmed == "" {
			continue
		}
		if level < 0 {
			level = indentOf(b[i])
		}
		if indentOf(b[i]) == level && (trimmed == key+":" || strings.HasPrefix(trimmed, key+": ")) {
			return b.nested(i)
		}
	}
	t.Fatalf("key %q not found under %q", key, strings.TrimSpace(b[0]))
	return nil
}

// after returns a pseudo-block holding the lines that follow the list item
// field line, so that its siblings can be found with child.
func (b yamlLines) after(t *testing.T, line string) yamlLines {
	t.Helper()
	for i, candidate := range b {
		if strings.TrimSpace(candidate) == line {
			level := indentOf(candidate)
			end := i + 1
			for end < len(b) && (strings.TrimSpace(b[end]) == "" || indentOf(b[end]) >= level) {
				end++
			}
			return append(yamlLines{strings.Repeat(" ", level-1) + "-"}, b[i:end]...)
		}
	}
	t.Fatalf("line %q not found under %q", line, strings.TrimSpace(b[0]))
	return nil
}

// list returns the block sequence items under the header.
func (b yamlLines) list() []string {
	var items []string
	for _, line := range b.body() {
		if item, ok := strings.CutPrefix(strings.TrimSpace(line), "- "); ok {
			items = append(items, strings.TrimSpace(item))
		}
	}
	return items
}

var (
	flowEnum   = regexp.MustCompile(`\benum: \[([^\]]*)\]`)
	flowNumber = func(name string) *regexp.Regexp { return regexp.MustCompile(`\b` + name + `: (-?\d+)`) }
)

// inline returns the flow mapping after the header key, such as "{type: integer, maximum: 1}".
func (b yamlLines) inline() string {
	_, value, _ := strings.Cut(strings.TrimSpace(b[0]), ": ")
	return value
}

// enum reads an enum written either as a flow list or as a block sequence.
func (b yamlLines) enum(t *testing.T) []string {
	t.Helper()
	if match := flowEnum.FindStringSubmatch(b.inline()); match != nil {
		parts := strings.Split(match[1], ",")
		items := make([]string, 0, len(parts))
		for _, item := range parts {
			items = append(items, strings.TrimSpace(item))
		}
		return items
	}
	return b.child(t, "enum").list()
}

// integer reads a numeric attribute written in flow or block style.
func (b yamlLines) integer(t *testing.T, name string) int64 {
	t.Helper()
	var raw string
	if match := flowNumber(name).FindStringSubmatch(b.inline()); match != nil {
		raw = match[1]
	} else {
		raw = b.child(t, name).inline()
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		t.Fatalf("%s of %q: %v", name, strings.TrimSpace(b[0]), err)
	}
	return value
}
