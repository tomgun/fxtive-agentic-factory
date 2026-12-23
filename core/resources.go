// Package core distributes the project rules with no filesystem or service dependencies.
package core

import "embed"

//go:embed *.cjs
var rules embed.FS

func Rule(name string) ([]byte, error) { return rules.ReadFile(name) }
