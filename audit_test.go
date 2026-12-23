package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"strings"
	"testing"
)

const demoPath = "engine/quality-demo"
const manifestPath = "requirements.json"

func demoFiles() Files { return tree(demoPath) }
func checkLocal(t *testing.T, data, previous Files, strict bool, digest string) auditResult {
	t.Helper()
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("Node required for audit")
	}
	return decode[auditResult](auditRun(data, previous, strict, digest))
}
func hasFinding(t *testing.T, r auditResult, key string) {
	t.Helper()
	for _, f := range r.Findings {
		if f.Rule == key {
			return
		}
	}
	t.Fatalf("missing %s: %+v", key, r)
}
func TestAuditGolden(t *testing.T) {
	f := demoFiles()
	dir := path(t.TempDir(), "example")
	writeNew(dir, f)
	snapshot := auditFiles(dir)
	if encode(f) != encode(snapshot) {
		t.Fatal("reader mismatch")
	}
	raw := auditRun(snapshot, nil, true, "")
	a := decode[auditResult](raw)
	if !a.OK || len(a.Requirements) != 3 || len(a.Findings) > 0 || a.Requirements[0].Inputs != 51 || a.Requirements[0].Killed != 2 || a.Requirements[2].Equivalent != 1 {
		t.Fatal(raw)
	}
	if next := auditRun(snapshot, nil, true, ""); raw != next {
		t.Fatal("nondeterministic")
	}
	if b := checkLocal(t, snapshot, f, true, a.Digest); !b.OK {
		t.Fatal(b)
	}
}
func TestAuditRejectsFalseGreen(t *testing.T) {
	f := demoFiles()
	key := "src/domain/score.ts"
	f[key] = strings.Replace(f[key], "distance <= 20", "distance >= 12 && distance <= 20", 1)
	f["tests/score.json"] = strings.Replace(f["tests/score.json"], "  {\"args\":[11],\"expected\":50},\n", "", 1)
	a := checkLocal(t, f, demoFiles(), false, strings.Repeat("a", 64))
	if a.OK {
		t.Fatal()
	}
	for _, k := range []string{"boundary", "oracle", "lost-test", "stale"} {
		hasFinding(t, a, k)
	}
}
func TestMutationAndDebt(t *testing.T) {
	f := demoFiles()
	// The guard at 17 is always false, but its <= mutant changes exactly input 17.
	f["src/domain/score.ts"] = strings.Replace(f["src/domain/score.ts"], "return ", "return distance >= 17 && distance < 17 ? 999 : ", 1)
	a := checkLocal(t, f, nil, false, "")
	if !a.OK || a.Requirements[0].Survived < 1 {
		t.Fatal(a)
	}
	hasFinding(t, a, "mutation")
	if checkLocal(t, f, nil, true, "").OK {
		t.Fatal("strict")
	}
	f["tests/score.json"] = strings.Replace(f["tests/score.json"], "[\n", "[\n  {\"args\":[16],\"expected\":50}, {\"args\":[17],\"expected\":50},", 1)
	if b := checkLocal(t, f, nil, true, ""); !b.OK {
		t.Fatal(b)
	}
}
func TestAuditManual(t *testing.T) {
	f := demoFiles()
	doc := decode[obj](f[manifestPath])
	row := doc["requirements"].([]any)[1].(map[string]any)
	for _, k := range []string{"fn", "test", "min", "max", "ranges"} {
		delete(row, k)
	}
	row["manual"] = "Run a complete round"
	delete(f, "tests/finished.json")
	f[manifestPath] = encode(doc)
	a := checkLocal(t, f, nil, false, "")
	if !a.OK || a.Requirements[1].Status != "manual-open" {
		t.Fatal(a)
	}
	hasFinding(t, a, "untested")
	b := checkLocal(t, f, demoFiles(), true, "")
	if b.OK {
		t.Fatal()
	}
	review := obj{"id": "PULSE-02", "observation": "Confirmed finish on hit 5", "reviewer": "sample", "passed": true}
	run := func(d string) auditResult {
		flags := auditOptions{Evidence: json.RawMessage(encode(obj{"digest": d, "reviews": []obj{review}}))}
		return decode[auditResult](executeAudit(f, nil, true, "", flags))
	}
	if result := run(a.Digest); !result.OK || result.Requirements[1].Status != "manual-confirmed" {
		t.Fatal(result)
	}
	if run("stale").OK {
		t.Fatal("stale evidence")
	}
	review["passed"] = false
	hasFinding(t, run(a.Digest), "manual-failed")
	hasFinding(t, b, "downgrade")
	hasFinding(t, b, "decision")
}
func TestAuditStaticAnalysis(t *testing.T) {
	f := demoFiles()
	f["src/ui/display.ts"] = "export {score} from '../domain/score.ts'\n"
	f["src/domain/score.ts"] += "\nexport {score as again} from '../ui/display.ts'\n"
	f["src/domain/bad.ts"] = "export function process(a:boolean,b:boolean):any {return a&&b}\nexport const bad: number='str'\n"
	f["docs/orphan.md"] = "orphan"
	a := checkLocal(t, f, nil, false, "")
	if a.OK {
		t.Fatal()
	}
	for _, k := range []string{"cycle", "import-direction", "boolean-parameters", "unowned", "name", "type-escape", "TS2322"} {
		hasFinding(t, a, k)
	}
}
func TestAuditPolicyAndTraceability(t *testing.T) {
	f := demoFiles()
	f[manifestPath] = strings.Replace(f[manifestPath], "\"branches\": 7", "\"branches\": 9", 1)
	f["docs/rules.md"] = "outdated"
	f["tests/score.json"] = `[{"args":[0],"expected":5}]`
	delete(f, "src/domain/finished.ts")
	a := checkLocal(t, f, demoFiles(), false, "")
	for _, k := range []string{"doc-link", "policy-drift", "missing", "contract", "test-drift"} {
		hasFinding(t, a, k)
	}
}
func TestAuditUntrustedFiles(t *testing.T) {
	for _, s := range []string{`{"x":1,"\u0078":2}`, `[{"a":1,"a":2}]`, `[]{}`, `{}` + "\nfalse", strings.Repeat("[", 60)} {
		fails(t, func() { uniqueJSON(s) })
	}
	uniqueJSON(`{"a":[1,null,true,{}],"b":{"a":1}}`)
	dir := path(t.TempDir(), "demo")
	writeNew(dir, demoFiles())
	must(os.Symlink("../requirements.json", path(dir, "docs", "linked.md")))
	fails(t, func() { auditFiles(dir) })
}
func TestAuditNoExecution(t *testing.T) {
	f := demoFiles()
	marker := path(t.TempDir(), "should-not-exist")
	f["src/domain/score.ts"] += "\nrequire('node:fs').writeFileSync(" + encode(marker) + ",'oops')\n"
	r := checkLocal(t, f, nil, false, "")
	if r.OK || exists(marker) {
		t.Fatal(r)
	}
}
func TestAuditRefactor(t *testing.T) {
	f := demoFiles()
	f["src/domain/award.ts"] = strings.ReplaceAll(f["src/domain/award.ts"], "points", "value")
	run := func() auditResult {
		return decode[auditResult](executeAudit(f, demoFiles(), true, "", auditOptions{Refactor: true}))
	}
	if a := run(); !a.OK {
		t.Fatal(a)
	}
	f["docs/rules.md"] += "\n"
	hasFinding(t, run(), "refactor-drift")
}
func TestAuditSources(t *testing.T) {
	dir := t.TempDir()
	put(path(dir, "src", "index.ts"), "export {plus} from './math.ts'\n")
	put(path(dir, "src", "math.ts"), "export function plus(x:number):number{return x+1}\n")
	f := readScope(dir, true)
	r := decode[auditResult](executeAudit(f, nil, true, "", auditOptions{Sources: true}))
	if !r.OK || len(r.Modules) != 2 || len(r.Modules[0].Imports) != 1 || len(r.Requirements) != 0 {
		t.Fatal(r)
	}
}
func TestAuditTable(t *testing.T) {
	f := demoFiles()
	f["src/domain/award.ts"] = strings.ReplaceAll(f["src/domain/award.ts"], "valid &&", "!valid &&")
	a := checkLocal(t, f, nil, false, "")
	hasFinding(t, a, "oracle")
	if a.OK || a.Requirements[2].Status != "failed" {
		t.Fatal(a)
	}
}
func TestAuditManifest(t *testing.T) {
	for _, s := range []string{`{"schema":1,"requirements":[]}`, `{"schema":2,"requirements":[{}]}`, `{"schema":1,"requirements":[{"id":"A-1","unknown":1}]}`} {
		f := demoFiles()
		f[manifestPath] = s
		hasFinding(t, checkLocal(t, f, nil, false, ""), "configuration")
	}
}
func TestAuditNoTopLevelChanges(t *testing.T) {
	f := demoFiles()
	f["src/domain/finished.ts"] += "\nif (false) {throw new Error('test')}\n"
	hasFinding(t, checkLocal(t, f, nil, false, ""), "contract")
}
func TestDuplicateResponse(t *testing.T) {
	fails(t, func() { parseReply(Config{}, `{"question":"first","question":"last"}`) })
}
