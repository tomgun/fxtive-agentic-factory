package audit

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestRules(t *testing.T) {
	dir := t.TempDir()
	unpackTS(dir)
	test, err := os.ReadFile("testdata/rules.cjs")
	if err != nil {
		t.Fatal(err)
	}
	put(filepath.Join(dir, "rules.cjs"), string(test))
	cmd := exec.Command("node", "rules.cjs")
	cmd.Dir = dir
	cmd.Env = []string{"LC_ALL=C"}
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
}
