package process

import (
	"bytes"
	"context"
	"fmt"
	"local/fxtive/internal/guard"
	"os/exec"
	"strings"
	"time"
)

type limited struct {
	Buffer    bytes.Buffer
	remaining int
}

func (b *limited) Write(p []byte) (int, error) {
	if len(p) > b.remaining {
		return 0, fmt.Errorf("output limit")
	}
	b.remaining -= len(p)
	return b.Buffer.Write(p)
}

// Run without a shell. Only trusted executables from the operator's PATH.
func Run(redact bool, dir string, env []string, input string, timeout time.Duration, name string, args ...string) string {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Dir = dir
	cmd.Env = env
	cmd.WaitDelay = time.Second * 3
	var out, errout limited
	out.remaining = 8 << 20
	errout.remaining = 65536
	cmd.Stdin = strings.NewReader(input)
	cmd.Stdout = &out
	cmd.Stderr = &errout
	err := cmd.Run()
	if err != nil {
		detail := ""
		if !redact {
			s := errout.Buffer.String()
			if len(s) > 400 {
				s = s[:400]
			}
			detail = fmt.Sprintf(" %q", s)
		}
		guard.Stop("%s %s: %v%s", name, first(args), err, detail)
	}
	return out.Buffer.String()
}

func first(args []string) string {
	if len(args) == 0 {
		return ""
	}
	return args[0]
}
