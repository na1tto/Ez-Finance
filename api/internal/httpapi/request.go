package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"
	"unicode/utf8"
)

const (
	maxTransactionBody        = 16 << 10
	financialOperationTimeout = 5 * time.Second
)

// limitedBody caps the body of every write.
func limitedBody(w http.ResponseWriter, r *http.Request) io.Reader {
	return http.MaxBytesReader(w, r.Body, maxTransactionBody)
}

func decodeRequiredFields(body io.Reader, fields map[string]any) bool {
	data, err := io.ReadAll(body)
	if err != nil || !utf8.Valid(data) {
		return false
	}
	// Match field names exactly and reject ambiguous duplicate members.
	decoder := json.NewDecoder(bytes.NewReader(data))
	if token, err := decoder.Token(); err != nil || token != json.Delim('{') {
		return false
	}
	for decoder.More() {
		token, err := decoder.Token()
		key, ok := token.(string)
		if err != nil || !ok || fields[key] == nil || decoder.Decode(fields[key]) != nil {
			return false
		}
		delete(fields, key)
	}
	if token, err := decoder.Token(); err != nil || token != json.Delim('}') || len(fields) != 0 {
		return false
	}
	_, err = decoder.Token()
	return errors.Is(err, io.EOF)
}
