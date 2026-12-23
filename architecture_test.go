package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Inspect the actual build graph including transitive dependencies.
func TestCheckerBoundary(t *testing.T) {
	raw, err := exec.Command("go", "list", "-deps", "-f", "{{if not .Standard}}{{.ImportPath}}{{end}}", "./cmd/eng-check").Output()
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range strings.Fields(string(raw)) {
		switch strings.TrimPrefix(name, "local/fxtive/") {
		case "cmd/eng-check", "core", "internal/audit", "internal/process", "internal/strictjson", "internal/guard", "internal/buildinfo":
		default:
			t.Fatal("Unexpected checker dependency:", name)
		}
	}
	raw, err = exec.Command("go", "list", "-f", "{{join .Imports \",\"}}", "./core").Output()
	if err != nil || strings.TrimSpace(string(raw)) != "embed" {
		t.Fatalf("Core Go imports %s %v", raw, err)
	}
}

func TestIndependentProject(t *testing.T) {
	dir := path(t.TempDir(), "app")
	scaffold(dir)
	node, err := exec.LookPath("node")
	if err != nil {
		t.Fatal(err)
	}
	runTests := func() error {
		cmd := exec.Command(node, "--test", "tests/*.test.mjs")
		cmd.Dir = dir
		cmd.Env = []string{"PATH=" + t.TempDir(), "HOME=" + t.TempDir()}
		return cmd.Run()
	}
	if err := runTests(); err != nil {
		t.Fatal(err)
	}
	// Deliberately break a fresh copy. The project's own tests must detect it.
	must(os.WriteFile(filepath.Join(dir, "src/domain/join.ts"), []byte("export function decide(){return 'incorrect'}"), 0600))
	if runTests() == nil {
		t.Fatal("Broken implementation passed native tests")
	}
}

func TestPlanBeforeImplementation(t *testing.T) {
	dir := t.TempDir()
	manifest := demoFiles()["requirements.json"]
	put(path(dir, "requirements.json"), manifest)
	auditCLI([]string{"--plan", dir})
	fails(t, func() { auditCLI([]string{"--plan", "--strict", dir}) })
	fails(t, func() { auditCLI([]string{"--strict", dir}) })
}

func TestQualityDemoNative(t *testing.T) {
	dir := path(t.TempDir(), "example")
	cli([]string{"quality-demo", dir})
	node, err := exec.LookPath("node")
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(node, "--test", "native-tests.mjs")
	cmd.Dir = dir
	cmd.Env = []string{"PATH=" + t.TempDir(), "HOME=" + t.TempDir()}
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
}

// Review every production edge when adding a Go package, adapter or dependency.
func TestPackageEdges(t *testing.T) {
	const base = "local/fxtive"
	allowed := map[string]string{
		"":                    "bufio crypto/rand crypto/sha256 embed encoding/base64 encoding/hex encoding/json fmt io io/fs local/fxtive/internal/audit local/fxtive/internal/buildinfo local/fxtive/internal/guard local/fxtive/internal/process local/fxtive/internal/strictjson mime net net/http os os/exec path/filepath regexp runtime sort strconv strings syscall time unicode/utf8",
		"cmd/eng-check":       "fmt local/fxtive/internal/audit local/fxtive/internal/guard os",
		"core":                "embed",
		"internal/audit":      "bytes compress/gzip crypto/sha256 embed encoding/json flag fmt io io/fs local/fxtive/core local/fxtive/internal/buildinfo local/fxtive/internal/guard local/fxtive/internal/process local/fxtive/internal/strictjson os path/filepath regexp strings time unicode/utf8",
		"internal/buildinfo":  "",
		"internal/guard":      "fmt",
		"internal/process":    "bytes context fmt local/fxtive/internal/guard os/exec strings time",
		"internal/strictjson": "encoding/json io local/fxtive/internal/guard strings",
	}
	raw, err := exec.Command("go", "list", "-f", `{{.ImportPath}}|{{join .Imports " "}}`, "./...").Output()
	if err != nil {
		t.Fatal(err)
	}
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		name, deps, ok := strings.Cut(line, "|")
		key := strings.TrimPrefix(strings.TrimPrefix(name, base), "/")
		want, exists := allowed[key]
		if !ok || !exists || want != deps {
			t.Errorf("Review imports for %s: %q, want %q", name, deps, want)
		}
		delete(allowed, key)
	}
	if len(allowed) > 0 {
		t.Errorf("Missing packages %v", allowed)
	}
}
