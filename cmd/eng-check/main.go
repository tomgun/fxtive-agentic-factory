// eng-check is the standalone local quality checker.
package main

import (
	"fmt"
	"local/fxtive/internal/audit"
	"local/fxtive/internal/guard"
	"os"
)

func main() {
	if err := guard.Guarded(func() { audit.CLI(os.Args[1:]) }); err != nil {
		fmt.Fprintln(os.Stderr, "fxtive-check:", err)
		os.Exit(1)
	}
}
