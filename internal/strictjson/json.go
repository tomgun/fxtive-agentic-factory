package strictjson

import (
	"encoding/json"
	"io"
	"local/fxtive/internal/guard"
	"strings"
)

// JSON.parse and encoding/json normally accept repeated keys. Reject ambiguous policy
// or case files before they reach the checker, including escaped duplicate names.
func Validate(s string) {
	d := json.NewDecoder(strings.NewReader(s))
	d.UseNumber()
	var value func(int)
	value = func(depth int) {
		guard.Need(depth <= 48, "JSON nesting > 48")
		tok, err := d.Token()
		guard.Must(err)
		switch tok {
		case json.Delim('{'):
			seen := map[string]bool{}
			for d.More() {
				k, err := d.Token()
				guard.Must(err)
				key, ok := k.(string)
				guard.Need(ok && !seen[key], "duplicate JSON field %q", k)
				seen[key] = true
				value(depth + 1)
			}
			_, err = d.Token()
			guard.Must(err)
		case json.Delim('['):
			for d.More() {
				value(depth + 1)
			}
			_, err = d.Token()
			guard.Must(err)
		}
	}
	value(0)
	_, err := d.Token()
	guard.Need(err == io.EOF, "trailing JSON")
}
