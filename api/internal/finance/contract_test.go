package finance

import (
	"os"
	"slices"
	"testing"

	"go.yaml.in/yaml/v3"
)

// openAPIPath is the hand-maintained public contract, relative to this package.
const openAPIPath = "../../../contracts/openapi.yaml"

// contractSchema is the subset of an OpenAPI schema object these tests read.
type contractSchema struct {
	Ref                  string                    `yaml:"$ref"`
	Type                 string                    `yaml:"type"`
	AdditionalProperties *bool                     `yaml:"additionalProperties"`
	Required             []string                  `yaml:"required"`
	Properties           map[string]contractSchema `yaml:"properties"`
	Enum                 []string                  `yaml:"enum"`
	Minimum              *int64                    `yaml:"minimum"`
	Maximum              *int64                    `yaml:"maximum"`
	MaxLength            *int64                    `yaml:"maxLength"`
	Nullable             bool                      `yaml:"nullable"`
}

type contractParameter struct {
	In     string         `yaml:"in"`
	Name   string         `yaml:"name"`
	Schema contractSchema `yaml:"schema"`
}

type contractOperation struct {
	Parameters []contractParameter `yaml:"parameters"`
}

// contractDocument keeps each path item as a node: a path item mixes HTTP
// methods with a path-level parameters list, so it is decoded per method.
type contractDocument struct {
	Paths      map[string]map[string]yaml.Node `yaml:"paths"`
	Components struct {
		Schemas map[string]contractSchema `yaml:"schemas"`
	} `yaml:"components"`
}

func loadContract(t *testing.T) contractDocument {
	t.Helper()
	data, err := os.ReadFile(openAPIPath)
	if err != nil {
		t.Fatal(err)
	}
	var doc contractDocument
	if err := yaml.Unmarshal(data, &doc); err != nil {
		t.Fatalf("parse %s: %v", openAPIPath, err)
	}
	return doc
}

func (d contractDocument) schema(t *testing.T, name string) contractSchema {
	t.Helper()
	s, ok := d.Components.Schemas[name]
	if !ok {
		t.Fatalf("schema %q not found in components.schemas", name)
	}
	return s
}

func (d contractDocument) operation(t *testing.T, path, method string) contractOperation {
	t.Helper()
	node, ok := d.Paths[path][method]
	if !ok {
		t.Fatalf("operation %s %s not found", method, path)
	}
	var op contractOperation
	if err := node.Decode(&op); err != nil {
		t.Fatalf("decode %s %s: %v", method, path, err)
	}
	return op
}

func (s contractSchema) property(t *testing.T, name string) contractSchema {
	t.Helper()
	p, ok := s.Properties[name]
	if !ok {
		t.Fatalf("property %q not found", name)
	}
	return p
}

func bound(t *testing.T, name string, value *int64) int64 {
	t.Helper()
	if value == nil {
		t.Fatalf("%s is not declared", name)
		return 0
	}
	return *value
}

// TestOpenAPIMatchesFinanceRules keeps the category enums and numeric limits
// replicated in the OpenAPI contract aligned with the Go rules.
func TestOpenAPIMatchesFinanceRules(t *testing.T) {
	doc := loadContract(t)

	t.Run("categories", func(t *testing.T) {
		for _, tc := range []struct {
			schema string
			want   []string
		}{
			{"ExpenseInput", expenseCategories},
			{"Expense", expenseCategories},
			{"IncomeInput", incomeCategories},
			{"Income", incomeCategories},
		} {
			got := doc.schema(t, tc.schema).property(t, "categoryId").Enum
			if !slices.Equal(got, tc.want) {
				t.Errorf("%s.categoryId enum = %q, want %q", tc.schema, got, tc.want)
			}
		}
		var got []string
		found := false
		for _, param := range doc.operation(t, "/v1/monthly", "get").Parameters {
			if param.Name == "categoryId" {
				got, found = param.Schema.Enum, true
			}
		}
		if !found {
			t.Fatal("getMonth has no categoryId parameter")
		}
		if want := slices.Concat(expenseCategories, incomeCategories); !slices.Equal(got, want) {
			t.Errorf("getMonth categoryId enum = %q, want %q", got, want)
		}
	})

	t.Run("budgets", func(t *testing.T) {
		for _, schema := range []string{"BudgetInput", "BudgetLimit", "BudgetChange"} {
			limit := doc.schema(t, schema).property(t, "limitCents")
			if got := bound(t, schema+".limitCents minimum", limit.Minimum); got != 1 {
				t.Errorf("%s.limitCents minimum = %d, want 1", schema, got)
			}
			if got := bound(t, schema+".limitCents maximum", limit.Maximum); got != maxAmountCents {
				t.Errorf("%s.limitCents maximum = %d, want %d", schema, got, maxAmountCents)
			}
			// Only the write answer may carry null, which reports a removal.
			if limit.Nullable != (schema == "BudgetChange") {
				t.Errorf("%s.limitCents nullable = %v", schema, limit.Nullable)
			}
		}
		for _, schema := range []string{"BudgetLimit", "BudgetChange"} {
			got := doc.schema(t, schema).property(t, "categoryId").Enum
			if !slices.Equal(got, expenseCategories) {
				t.Errorf("%s.categoryId enum = %q, want %q", schema, got, expenseCategories)
			}
		}
		// The category is declared once for the path, shared by PUT and DELETE.
		node, ok := doc.Paths["/v1/budgets/{categoryId}"]["parameters"]
		var shared []contractParameter
		if !ok || node.Decode(&shared) != nil || len(shared) != 1 || shared[0].Name != "categoryId" {
			t.Fatal("/v1/budgets/{categoryId} does not declare its categoryId parameter")
		}
		if got := shared[0].Schema.Enum; !slices.Equal(got, expenseCategories) {
			t.Errorf("budget categoryId enum = %q, want %q", got, expenseCategories)
		}
		for _, name := range []string{"Budget", "BudgetInput", "BudgetLimit", "BudgetChange"} {
			if s := doc.schema(t, name); s.AdditionalProperties == nil || *s.AdditionalProperties {
				t.Errorf("%s must declare additionalProperties: false", name)
			}
		}
	})

	t.Run("kinds", func(t *testing.T) {
		for _, tc := range []struct {
			schema string
			want   []string
		}{
			{"TransactionFields", []string{IncomeKind, ExpenseKind}},
			{"Expense", []string{ExpenseKind}},
			{"IncomeInput", []string{IncomeKind}},
			{"Income", []string{IncomeKind}},
		} {
			got := doc.schema(t, tc.schema).property(t, "kind").Enum
			if !slices.Equal(got, tc.want) {
				t.Errorf("%s.kind enum = %q, want %q", tc.schema, got, tc.want)
			}
		}
	})

	t.Run("amountCents", func(t *testing.T) {
		for _, schema := range []string{"TransactionFields", "ExpenseInput", "Expense", "IncomeInput", "Income"} {
			amount := doc.schema(t, schema).property(t, "amountCents")
			if got := bound(t, schema+".amountCents minimum", amount.Minimum); got != 1 {
				t.Errorf("%s.amountCents minimum = %d, want 1", schema, got)
			}
			if got := bound(t, schema+".amountCents maximum", amount.Maximum); got != maxAmountCents {
				t.Errorf("%s.amountCents maximum = %d, want %d", schema, got, maxAmountCents)
			}
		}
	})

	t.Run("description", func(t *testing.T) {
		for _, schema := range []string{"TransactionFields", "ExpenseInput", "IncomeInput"} {
			limit := doc.schema(t, schema).property(t, "description").MaxLength
			if got := bound(t, schema+".description maxLength", limit); got != maxDescriptionLength {
				t.Errorf("%s.description maxLength = %d, want %d", schema, got, maxDescriptionLength)
			}
		}
		// Rows written before the limit may be longer, so responses declare none.
		for _, schema := range []string{"Expense", "Income"} {
			if limit := doc.schema(t, schema).property(t, "description").MaxLength; limit != nil {
				t.Errorf("%s.description maxLength = %d, want none in responses", schema, *limit)
			}
		}
	})

	t.Run("totals", func(t *testing.T) {
		totals := doc.schema(t, "Month").property(t, "totals")
		for _, tc := range []struct {
			field    string
			min, max int64
		}{
			{"incomeCents", 0, maxMonthTotal},
			{"expenseCents", 0, maxMonthTotal},
			{"balanceCents", -maxMonthTotal, maxMonthTotal},
		} {
			field := totals.property(t, tc.field)
			if got := bound(t, "totals."+tc.field+" minimum", field.Minimum); got != tc.min {
				t.Errorf("totals.%s minimum = %d, want %d", tc.field, got, tc.min)
			}
			if got := bound(t, "totals."+tc.field+" maximum", field.Maximum); got != tc.max {
				t.Errorf("totals.%s maximum = %d, want %d", tc.field, got, tc.max)
			}
		}
	})

	t.Run("closed objects", func(t *testing.T) {
		closed := map[string]contractSchema{"Month.totals": doc.schema(t, "Month").property(t, "totals")}
		for _, name := range []string{
			"TransactionFields", "ExpenseInput", "Expense", "IncomeInput", "Income", "Month", "OperationReceipt", "Error",
		} {
			closed[name] = doc.schema(t, name)
		}
		for name, s := range closed {
			if s.AdditionalProperties == nil || *s.AdditionalProperties {
				t.Errorf("%s must declare additionalProperties: false", name)
			}
		}
	})

	t.Run("error codes", func(t *testing.T) {
		errSchema := doc.schema(t, "Error")
		if !slices.Equal(errSchema.Required, []string{"code"}) {
			t.Errorf("Error.required = %q, want [code]", errSchema.Required)
		}
		// The codes written by httpapi: input, session, idempotency conflict,
		// availability and missing resource.
		want := []string{"invalid_input", "invalid_session", "conflict", "unavailable", "not_found"}
		if got := errSchema.property(t, "code").Enum; !slices.Equal(got, want) {
			t.Errorf("Error.code enum = %q, want %q", got, want)
		}
	})
}
