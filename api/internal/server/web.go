package server

import (
	"errors"
	"io"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

const (
	// Vite names every file under assets/ by content hash, so a URL never changes meaning.
	immutableCache  = "public, max-age=31536000, immutable"
	revalidateCache = "no-cache"
)

// WithWeb serves the built SPA next to the API on one origin. /v1 and everything under it
// always reach the API, unknown routes included; the index.html fallback applies only to
// navigation (paths without an extension), never to a missing asset. A nil site keeps
// the API alone, as in local development, where Vite serves the web.
func WithWeb(api http.Handler, site fs.FS, cfg WebConfig) http.Handler {
	if site == nil {
		return api
	}
	web := secureWeb(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { serveWeb(w, r, site) }), cfg)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isAPIPath(r.URL.Path) || isAPIPath(path.Clean("/"+r.URL.Path)) {
			api.ServeHTTP(w, r)
			return
		}
		web.ServeHTTP(w, r)
	})
}

func isAPIPath(p string) bool {
	return p == "/v1" || strings.HasPrefix(p, "/v1/")
}

func serveWeb(w http.ResponseWriter, r *http.Request, site fs.FS) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		webError(w, http.StatusMethodNotAllowed)
		return
	}
	name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if name == "" {
		name = "index.html"
	}
	if serveFile(w, r, site, name) {
		return
	}
	if path.Ext(name) != "" || strings.HasPrefix(name, "assets/") {
		webError(w, http.StatusNotFound)
		return
	}
	if !serveFile(w, r, site, "index.html") {
		webError(w, http.StatusNotFound)
	}
}

// serveFile reports false when name is not a regular file of the site.
func serveFile(w http.ResponseWriter, r *http.Request, site fs.FS, name string) bool {
	if !fs.ValidPath(name) {
		return false
	}
	file, err := site.Open(name)
	if err != nil {
		return false
	}
	defer func() { _ = file.Close() }() // Read-only file: a close error changes nothing.
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		return false
	}
	content, ok := file.(io.ReadSeeker)
	if !ok {
		webError(w, http.StatusInternalServerError)
		return true
	}
	if strings.HasPrefix(name, "assets/") {
		w.Header().Set("Cache-Control", immutableCache)
	} else {
		w.Header().Set("Cache-Control", revalidateCache)
	}
	http.ServeContent(w, r, name, info.ModTime(), content)
	return true
}

func webError(w http.ResponseWriter, status int) {
	w.Header().Set("Cache-Control", "no-store")
	http.Error(w, http.StatusText(status), status)
}

// ErrNoIndex marks a web directory without the SPA entry document.
var ErrNoIndex = errors.New("index.html not found")

// CheckWeb confirms that site holds the SPA entry document before serving it.
func CheckWeb(site fs.FS) error {
	info, err := fs.Stat(site, "index.html")
	if err != nil || !info.Mode().IsRegular() {
		return ErrNoIndex
	}
	return nil
}
