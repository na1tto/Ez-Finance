package httpapi

import (
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"go.yaml.in/yaml/v3"
)

// openAPIPath is the hand-maintained public contract, relative to this package.
const openAPIPath = "../../../contracts/openapi.yaml"

// openAPIMethods are the path item keys that name an operation.
var openAPIMethods = []string{"get", "put", "post", "delete", "patch", "head", "options"}

type openAPIParameter struct {
	Ref      string `yaml:"$ref"`
	In       string `yaml:"in"`
	Name     string `yaml:"name"`
	Required bool   `yaml:"required"`
}

type openAPIOperation struct {
	Parameters []openAPIParameter `yaml:"parameters"`
}

// openAPIDocument keeps each path item as a node: a path item mixes HTTP
// methods with a path-level parameters list, so it is decoded per key.
type openAPIDocument struct {
	Paths      map[string]map[string]yaml.Node `yaml:"paths"`
	Components struct {
		Parameters map[string]openAPIParameter `yaml:"parameters"`
	} `yaml:"components"`
}

func loadOpenAPI(t *testing.T) openAPIDocument {
	t.Helper()
	data, err := os.ReadFile(openAPIPath)
	if err != nil {
		t.Fatal(err)
	}
	var doc openAPIDocument
	if err := yaml.Unmarshal(data, &doc); err != nil {
		t.Fatalf("parse %s: %v", openAPIPath, err)
	}
	return doc
}

// operations returns the sorted "METHOD /path" pairs under paths.
func (d openAPIDocument) operations() []string {
	var ops []string
	for path, item := range d.Paths {
		for key := range item {
			if slices.Contains(openAPIMethods, key) {
				ops = append(ops, strings.ToUpper(key)+" "+path)
			}
		}
	}
	slices.Sort(ops)
	return ops
}

// parameters returns the path-level and operation-level parameters of an
// operation, with references to components.parameters resolved.
func (d openAPIDocument) parameters(t *testing.T, method, path string) []openAPIParameter {
	t.Helper()
	item, ok := d.Paths[path]
	if !ok {
		t.Fatalf("path %s not found", path)
	}
	node, ok := item[strings.ToLower(method)]
	if !ok {
		t.Fatalf("operation %s %s not found", method, path)
	}
	var shared []openAPIParameter
	if level, ok := item["parameters"]; ok {
		if err := level.Decode(&shared); err != nil {
			t.Fatalf("decode %s parameters: %v", path, err)
		}
	}
	var op openAPIOperation
	if err := node.Decode(&op); err != nil {
		t.Fatalf("decode %s %s: %v", method, path, err)
	}
	params := slices.Concat(shared, op.Parameters)
	for i, param := range params {
		if name, ok := strings.CutPrefix(param.Ref, "#/components/parameters/"); ok {
			resolved, found := d.Components.Parameters[name]
			if !found {
				t.Fatalf("%s %s references missing parameter %q", method, path, param.Ref)
			}
			params[i] = resolved
		}
	}
	return params
}

func findParameter(params []openAPIParameter, in, name string) (openAPIParameter, bool) {
	for _, param := range params {
		if param.In == in && param.Name == name {
			return param, true
		}
	}
	return openAPIParameter{}, false
}

// TestRoutesMatchOpenAPI fails when a Chi route is missing from the contract or
// a documented operation has no route.
func TestRoutesMatchOpenAPI(t *testing.T) {
	documented := loadOpenAPI(t).operations()
	if len(documented) == 0 {
		t.Fatal("no operations found in the OpenAPI paths")
	}

	var mounted []string
	routes, ok := New(Dependencies{}).Routes().(chi.Routes)
	if !ok {
		t.Fatal("expected a Chi router")
	}
	err := chi.Walk(routes, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		mounted = append(mounted, method+" "+route)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(mounted)

	for _, op := range mounted {
		if !slices.Contains(documented, op) {
			t.Errorf("route %s is not documented in %s", op, openAPIPath)
		}
	}
	for _, op := range documented {
		if !slices.Contains(mounted, op) {
			t.Errorf("documented operation %s has no Chi route", op)
		}
	}
}

// TestOpenAPIDeclaresOperationIDOnMutations keeps the contract requiring the
// header the handlers read to reconcile a replacement or deletion. Creations
// are idempotent by the UUID in the body and take no such header.
func TestOpenAPIDeclaresOperationIDOnMutations(t *testing.T) {
	doc := loadOpenAPI(t)
	for _, op := range [][2]string{
		{http.MethodPut, "/v1/transactions/{id}"},
		{http.MethodDelete, "/v1/transactions/{id}"},
	} {
		param, ok := findParameter(doc.parameters(t, op[0], op[1]), "header", operationIDHeader)
		if !ok {
			t.Errorf("%s %s does not declare the %s header", op[0], op[1], operationIDHeader)
			continue
		}
		if !param.Required {
			t.Errorf("%s %s must require the %s header", op[0], op[1], operationIDHeader)
		}
	}
}

// TestOpenAPIDeclaresMonthlyQuery keeps the monthly query parameters read by
// the handler documented: month is mandatory and categoryId is optional.
func TestOpenAPIDeclaresMonthlyQuery(t *testing.T) {
	params := loadOpenAPI(t).parameters(t, http.MethodGet, "/v1/monthly")
	month, ok := findParameter(params, "query", "month")
	if !ok {
		t.Error("GET /v1/monthly does not declare the month query parameter")
	} else if !month.Required {
		t.Error("GET /v1/monthly must require the month query parameter")
	}
	category, ok := findParameter(params, "query", "categoryId")
	if !ok {
		t.Error("GET /v1/monthly does not declare the categoryId query parameter")
	} else if category.Required {
		t.Error("GET /v1/monthly must keep categoryId optional")
	}
}

// TestOpenAPIDeclaresBudgetParameters keeps the month and category the budget
// handlers read documented and mandatory.
func TestOpenAPIDeclaresBudgetParameters(t *testing.T) {
	doc := loadOpenAPI(t)
	for _, tc := range []struct{ method, path, in, name string }{
		{http.MethodGet, "/v1/budgets", "query", "month"},
		{http.MethodPut, "/v1/budgets/{categoryId}", "path", "categoryId"},
		{http.MethodDelete, "/v1/budgets/{categoryId}", "path", "categoryId"},
		{http.MethodDelete, "/v1/budgets/{categoryId}", "query", "month"},
	} {
		param, ok := findParameter(doc.parameters(t, tc.method, tc.path), tc.in, tc.name)
		if !ok || !param.Required {
			t.Errorf("%s %s must require the %s parameter %s", tc.method, tc.path, tc.in, tc.name)
		}
	}
}
