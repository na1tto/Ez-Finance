package httpapi

import (
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"

	"go.yaml.in/yaml/v3"
)

type openAPIResponse struct {
	Ref     string `yaml:"$ref"`
	Headers map[string]struct {
		Schema struct {
			Type    string `yaml:"type"`
			Minimum *int   `yaml:"minimum"`
		} `yaml:"schema"`
	} `yaml:"headers"`
	Content map[string]struct {
		Schema struct {
			Ref string `yaml:"$ref"`
		} `yaml:"schema"`
		Example map[string]any `yaml:"example"`
	} `yaml:"content"`
}

type openAPIResponses struct {
	// Path items mix operations with a parameters list, so each key is decoded alone.
	Paths      map[string]map[string]yaml.Node `yaml:"paths"`
	Components struct {
		Responses map[string]openAPIResponse `yaml:"responses"`
		Schemas   struct {
			RateLimitedError struct {
				Type                 string   `yaml:"type"`
				AdditionalProperties *bool    `yaml:"additionalProperties"`
				Required             []string `yaml:"required"`
				Properties           struct {
					Code struct {
						Type string   `yaml:"type"`
						Enum []string `yaml:"enum"`
					} `yaml:"code"`
				} `yaml:"properties"`
			} `yaml:"RateLimitedError"`
		} `yaml:"schemas"`
	} `yaml:"components"`
}

func (d openAPIResponses) responses(t *testing.T, method, path string) map[string]openAPIResponse {
	t.Helper()
	node, ok := d.Paths[path][strings.ToLower(method)]
	if !ok {
		t.Fatalf("operation %s %s not found", method, path)
	}
	var op struct {
		Responses map[string]openAPIResponse `yaml:"responses"`
	}
	if err := node.Decode(&op); err != nil {
		t.Fatalf("decode %s %s: %v", method, path, err)
	}
	return op.Responses
}

// TestOpenAPIDeclaresRateLimit keeps the 429 contract consumed by the web client
// on every financial operation, and off the public probes.
func TestOpenAPIDeclaresRateLimit(t *testing.T) {
	data, err := os.ReadFile(openAPIPath)
	if err != nil {
		t.Fatal(err)
	}
	var doc openAPIResponses
	if err := yaml.Unmarshal(data, &doc); err != nil {
		t.Fatal(err)
	}
	// 429 has its own schema so the shared Error enum, returned by the older
	// statuses, never advertises rate_limited.
	limited := doc.Components.Schemas.RateLimitedError
	if limited.Type != "object" || limited.AdditionalProperties == nil || *limited.AdditionalProperties {
		t.Error("RateLimitedError must be a closed object")
	}
	if !slices.Equal(limited.Required, []string{"code"}) {
		t.Errorf("RateLimitedError.required = %q, want [code]", limited.Required)
	}
	if code := limited.Properties.Code; code.Type != "string" || !slices.Equal(code.Enum, []string{"rate_limited"}) {
		t.Errorf("RateLimitedError.code = %s %q, want string [rate_limited]", code.Type, code.Enum)
	}
	for _, op := range [][2]string{
		{http.MethodPost, "/v1/expenses"}, {http.MethodPost, "/v1/incomes"},
		{http.MethodGet, "/v1/transactions/{id}"}, {http.MethodPut, "/v1/transactions/{id}"},
		{http.MethodDelete, "/v1/transactions/{id}"}, {http.MethodGet, "/v1/monthly"},
		{http.MethodGet, "/v1/budgets"}, {http.MethodPut, "/v1/budgets/{categoryId}"},
		{http.MethodDelete, "/v1/budgets/{categoryId}"},
	} {
		response, ok := doc.responses(t, op[0], op[1])["429"]
		if !ok {
			t.Errorf("%s %s does not declare 429", op[0], op[1])
			continue
		}
		if name, ok := strings.CutPrefix(response.Ref, "#/components/responses/"); ok {
			response = doc.Components.Responses[name]
		}
		retry, ok := response.Headers["Retry-After"]
		if !ok || retry.Schema.Type != "integer" || retry.Schema.Minimum == nil || *retry.Schema.Minimum != 1 {
			t.Errorf("%s %s 429 must declare an integer Retry-After >= 1", op[0], op[1])
		}
		body := response.Content["application/json"]
		if body.Schema.Ref != "#/components/schemas/RateLimitedError" || body.Example["code"] != "rate_limited" {
			t.Errorf("%s %s 429 must return RateLimitedError with code rate_limited", op[0], op[1])
		}
	}
	for _, path := range []string{"/v1/health", "/v1/ready"} {
		if _, ok := doc.responses(t, http.MethodGet, path)["429"]; ok {
			t.Errorf("GET %s must not declare 429", path)
		}
	}
}
