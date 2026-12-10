package httpapi

import (
	"net/http"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

// openAPIPath is the hand-maintained public contract, relative to this package.
const openAPIPath = "../../../contracts/openapi.yaml"

var (
	openAPIPathLine   = regexp.MustCompile(`^  (/v1/[^:\s]*):\s*$`)
	openAPIMethodLine = regexp.MustCompile(`^    (get|put|post|delete|patch|head|options):`)
)

// TestRoutesMatchOpenAPI fails when a Chi route is missing from the contract or
// a documented operation has no route. The YAML is read by indentation so no
// parser dependency is needed.
func TestRoutesMatchOpenAPI(t *testing.T) {
	data, err := os.ReadFile(openAPIPath)
	if err != nil {
		t.Fatal(err)
	}
	documented := openAPIOperations(string(data))
	if len(documented) == 0 {
		t.Fatal("no operations found in the OpenAPI paths")
	}

	var mounted []string
	routes, ok := New(Dependencies{}).Routes().(chi.Routes)
	if !ok {
		t.Fatal("expected a Chi router")
	}
	err = chi.Walk(routes, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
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

// openAPIOperations returns the sorted "METHOD /path" pairs under paths.
func openAPIOperations(yaml string) []string {
	var ops []string
	inPaths, path := false, ""
	for _, line := range strings.Split(strings.ReplaceAll(yaml, "\r\n", "\n"), "\n") {
		switch {
		case strings.TrimSpace(line) == "" || strings.HasPrefix(strings.TrimSpace(line), "#"):
			continue
		case !strings.HasPrefix(line, " "):
			inPaths, path = line == "paths:", ""
		case !inPaths:
			continue
		case !strings.HasPrefix(line, "    "):
			path = ""
			if match := openAPIPathLine.FindStringSubmatch(line); match != nil {
				path = match[1]
			}
		case path != "":
			if match := openAPIMethodLine.FindStringSubmatch(line); match != nil {
				ops = append(ops, strings.ToUpper(match[1])+" "+path)
			}
		}
	}
	slices.Sort(ops)
	return ops
}
