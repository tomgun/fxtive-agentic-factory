package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func fails(t *testing.T, f func()) {
	t.Helper()
	if guarded(f) == nil {
		t.Fatal("expected rejection")
	}
}
func TestOffline(t *testing.T) {
	demo()
	root := path(t.TempDir(), "room")
	scaffold(root)
	fails(t, func() { scaffold(root) })
	for k, v := range fixture() {
		if get(path(root, k)) != v {
			t.Fatal(k)
		}
	}
}
func TestUnsafeReply(t *testing.T) {
	for _, s := range []string{"{}", "null", `{"files":{},"question":"fake"}`, `{"files":{"../a":"x"}}`} {
		fails(t, func() { parseReply(Config{}, s) })
	}
}
func TestEnv(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("GH_TOKEN", "PRIVATE-TEST-VALUE")
	t.Setenv("ANTHROPIC_API_KEY", "PRIVATE-TEST-VALUE")
	vmCommand("vm-init", "")
	if strings.Contains(strings.Join(vmEnv(), " "), "PRIVATE-TEST-VALUE") {
		t.Fatal()
	}
	for k, v := range vmFiles() {
		if strings.HasSuffix(k, "isolagent.toml") && strings.Contains(v, "github") {
			t.Fatal(k)
		}
		// The Claude guest reaches the model service alone, and the account's connectors are denied by name.
		if strings.HasSuffix(k, "claude-eng-claude/isolagent.toml") && !strings.HasPrefix(v, `allow = ["api.anthropic.com","!mcp-proxy.anthropic.com"]`+"\n") {
			t.Fatal(k, v)
		}
		// The Claude worker has a browser for looking at its result. The Codex image is as it was.
		if k == "flavors/claude-eng-claude/Dockerfile" && !strings.Contains(v, "playwright@1.56.1") || k == "flavors/claude-eng-codex/Dockerfile" && strings.Contains(v, "playwright") {
			t.Fatal(k)
		}
		// Every host secret is kept out of the guest except the subscription token, which Isolagent adds on the host.
		if k == "config.toml" && (strings.Contains(v, "CLAUDE_CODE_OAUTH_TOKEN") || !strings.Contains(v, `ANTHROPIC_API_KEY = { command = ["/usr/bin/true"] }`)) {
			t.Fatal(k)
		}
	}
	replace(path(state(), "vm", "config.toml"), "bad")
	fails(t, func() { vmEnv() })
}
func TestConfig(t *testing.T) {
	c := Config{Repo: "test/repo", Machine: "mini", Engine: "claude", Profile: "contract", Rules: asset("control/contract.json")}
	c.validate()
	c.Repo = "a/../b"
	fails(t, c.validate)
	c.Repo = "a/b"
	c.Rules = strings.Replace(c.Rules, "src/domain/", "../", 1)
	fails(t, c.validate)
}
func TestCredentials(t *testing.T) {
	for _, s := range []string{"../", "x;bad", "", "codex -a"} {
		fails(t, func() { checkEngine(s) })
	}
}
func TestGateRealTools(t *testing.T) {
	// Only for the immutable synthetic fixture; never a production execution path.
	if os.Getenv("ENG_FIXTURE_TSC") == "" {
		t.Skip("Set ENG_FIXTURE_TSC to TypeScript 5.9.3 lib/typescript.js")
	}
	ts := os.Getenv("ENG_FIXTURE_TSC")
	dir := t.TempDir()
	for k, v := range contextFiles() {
		put(path(dir, k), strings.ReplaceAll(v, "/usr/local/lib/node_modules/typescript", ts))
	}
	runner := func(input string, cmd ...string) string {
		var args []string
		switch cmd[0] {
		case "python3":
			args = []string{"python3", "-B", "gate.py"}
		case "sh":
			replace(path(dir, "subject.ts"), input)
			run(dir, os.Environ(), "", 30*time.Second, "node", filepath.Join(filepath.Dir(ts), "tsc.js"), "-p", "strict.json")
			args = append([]string{"node", "lint.cjs", "subject.ts"}, cmd[2:]...)
		case "node":
			os.Remove(path(dir, "subject.ts"))
			args = cmd
		default:
			t.Fatal("unexpected")
		}
		return run(dir, os.Environ(), input, 30*time.Second, args[0], args[1:]...)
	}
	c := Config{Profile: "new"}
	base := fixture()
	_, s := c.check(base, nil, runner)
	if s.External != 2512 || s.Requirements != 6 {
		t.Fatal(s)
	}
	changes, _ := parseReply(c, asset("engine/answer.json"))
	out, s := c.check(base, changes, runner)
	if len(out) != 5 || !s.RedGreen {
		t.Fatal(s)
	}
	changes[c.fields().Code] = base[c.fields().Code]
	fails(t, func() { c.check(base, changes, runner) })
	changes[c.fields().Code] += "\nconst bad: number = 'string'\n"
	fails(t, func() { c.check(base, changes, runner) })
	other := Config{Profile: "contract", Rules: asset("control/contract.json")}
	data := Files{}
	for _, k := range other.keys() {
		data[k] = get(path("example-existing", k))
	}
	other.check(data, nil, runner)
	fix := Files{"src/domain/seat.ts": strings.Replace(data["src/domain/seat.ts"], ": 1", ": 0", 1), "docs/seat.md": "Never show a negative seat count. Zero is allowed.\n", "tests/seat.json": `[{"args":[2,1],"expected":1},{"args":[2,2],"expected":0},{"args":[1,2],"expected":0}]`}
	other.check(data, fix, runner)
	game := Config{Profile: "light", Rules: gameRules}
	inputs := tree("engine/game")
	game.check(inputs, nil, runner)
	upgrade := tree("engine/game")
	upgrade["src/score.ts"] = strings.Replace(upgrade["src/score.ts"], "100 : 0", "100 : distance <= 20 ? 50 : 0", 1)
	upgrade["tests/score.json"] = strings.Replace(upgrade["tests/score.json"], "}]", `},{"args":[20],"expected":50},{"args":[21],"expected":0}]`, 1)
	upgrade["docs/score.md"] = "Etäisyys 11–20 antaa 50 pistettä. Muut pisteet ennallaan."
	fails(t, func() { game.check(inputs, upgrade, runner) })
	upgrade["tests/score.json"] = strings.Replace(upgrade["tests/score.json"], "}]", `},{"args":[11],"expected":50}]`, 1)
	_, pulse := game.check(inputs, upgrade, runner)
	if pulse.Consistency["pulseBoundaries"] != 4 {
		t.Fatal(pulse)
	}
	game.Goal = encode(exampleGoal())
	upgrade["tests/score.json"] = strings.Replace(upgrade["tests/score.json"], "}]", `},{"args":[50],"expected":0}]`, 1)
	upgrade["docs/score.md"] = exampleGoal().docLine() + "\n"
	_, confirmed := game.check(inputs, upgrade, runner)
	if confirmed.Consistency["goalDigest"] != hash(game.Goal) {
		t.Fatal(confirmed)
	}
	game.Goal = ""
	upgrade["src/score.ts"] = strings.Replace(upgrade["src/score.ts"], "distance <= 20", "distance >= 12 && distance <= 20", 1)
	fails(t, func() { game.check(inputs, upgrade, runner) })
	other.Profile = "light"
	other.check(data, nil, runner)
	_, stats := other.check(data, fix, runner)
	if !stats.RedGreen || stats.External != 0 {
		t.Fatal(stats)
	}
	fails(t, func() { other.check(fix, fix, runner) })
	data[".engineering/consistency.json"] = asset("examples/rooms.consistency.json")
	fails(t, func() { other.check(data, fix, runner) })
	data[".engineering/consistency.json"] = `{"version":1,"mode":"off"}`
	other.check(fix, nil, runner)
	fix["tests/seat.json"] = `[{"args":[2,1],"expected":1},{"args":[4,1],"expected":3}]`
	fails(t, func() { other.check(data, fix, runner) })
}
func TestNativeParse(t *testing.T) {
	if _, e := exec.LookPath("node"); e != nil {
		t.Skip()
	}
	dir := t.TempDir()
	scaffold(path(dir, "app"))
	cmd := exec.Command("node", "--test")
	cmd.Dir = path(dir, "app")
	if out, e := cmd.CombinedOutput(); e != nil {
		t.Fatal(string(out))
	}
}
func TestVMTransport(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("PATH", dir+":/usr/bin:/bin")
	t.Setenv("GH_TOKEN", "host-only")
	put(path(dir, "isolagent"), `#!/bin/sh
set -eu
[ -z "${GH_TOKEN:-}" ]
case "$1" in
up)
  [ "$6" = "--no-project-file" ]
  printf '{"name":"%s","flavor":"%s","workdir":"%s","guest_workdir":"/work","already_running":false}' "$3" "$5" "${10}" ;;
exec)
  [ "$6" = "--no-tty" ]
  [ "$8" = "python3" ]
  [ "$(cat)" = "synthetic" ]
  [ "${13}" = "submit" ]
  case "${12}/${14}" in claude/claude|claude/fable|codex/codex) ;; *) exit 15 ;; esac
  echo "${14}" > "$HOME/target"
  printf '{"question":"ok"}' ;;
down) echo stopped > "$HOME/down" ;;
*) exit 12 ;;
esac
`)
	must(os.Chmod(path(dir, "isolagent"), 0700))
	vmCommand("vm-init", "")
	for _, engine := range []string{"claude", "fable", "codex"} {
		if vm(engine, "synthetic", false) != `{"question":"ok"}` || !exists(path(dir, "down")) || get(path(dir, "target")) != engine+"\n" {
			t.Fatal()
		}
	}
}
func TestVMRun(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("PATH", dir+":/usr/bin:/bin")
	put(path(dir, "isolagent"), `#!/bin/sh
set -eu
case "$1" in
up)
  [ "$8" = "35m" ] && [ "$9" = "-p" ] && [ "${10}" = "4180:3000" ] && [ "${11}" = "--json" ]
  echo "${12}" > "$HOME/shared"
  printf '{"name":"%s","flavor":"%s","workdir":"%s","guest_workdir":"/work","already_running":false}' "$3" "$5" "${12}" ;;
exec)
  [ "$6" = "--no-tty" ] && [ "$8" = "PORT=3000" ] && [ "${10}" = "HOST=0.0.0.0" ]
  [ "${12}/${13}/${14}/${15}" = "timeout/30m/sh/-c" ]
  printf '%s' "${16}" > "$HOME/command"
  echo listening ;;
down) echo "$2" >> "$HOME/down" ;;
*) exit 12 ;;
esac
`)
	must(os.Chmod(path(dir, "isolagent"), 0700))
	vmCommand("vm-init", "")
	work, e := filepath.EvalSymlinks(t.TempDir())
	must(e)
	// The server's command is passed whole, the one port is published, and the VM is stopped when the command ends.
	vmRun("node server.mjs --port $PORT", work, 4180, 3000, 30)
	if get(path(dir, "command")) != "node server.mjs --port $PORT" || get(path(dir, "shared")) != work+"\n" || !exists(path(dir, "down")) {
		t.Fatal()
	}
	must(os.Remove(path(dir, "down")))
	// Only a VM name of the form this program gives can be stopped.
	vmStop("eng-0123456789abcdef")
	if get(path(dir, "down")) != "eng-0123456789abcdef\n" {
		t.Fatal()
	}
	put(path(work, ".git"), "gitdir: /host/repo")
	for _, bad := range []func(){
		func() { vmRun("x", work, 4180, 3000, 30) },
		func() { vmRun("", t.TempDir(), 4180, 3000, 30) },
		func() { vmRun("x", "suhteellinen", 4180, 3000, 30) },
		func() { vmRun("x", t.TempDir(), 80, 3000, 30) },
		func() { vmRun("x", t.TempDir(), 4180, 0, 30) },
		func() { vmRun("x", t.TempDir(), 4180, 3000, 10081) },
		func() { vmStop("eng-probe1") },
		func() { vmStop("../x") },
	} {
		fails(t, bad)
	}
}
func TestVMWork(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("PATH", dir+":/usr/bin:/bin")
	put(path(dir, "isolagent"), `#!/bin/sh
set -eu
case "$1" in
up)
  [ "$8" = "12m" ]
  echo "${10}" > "$HOME/shared"
  printf '{"name":"%s","flavor":"%s","workdir":"%s","guest_workdir":"/work","already_running":false}' "$3" "$5" "${10}" ;;
exec)
  [ "$6" = "--no-tty" ]
  [ "$(cat)" = "task" ]
  [ "${12}/${13}/${14}/${15}/${16}" = "claude/work/fable/9/7" ]
  printf done > "$(cat "$HOME/shared")/made.txt"
  printf '{"ok":true,"stopped":"","summary":"done"}' ;;
down) echo stopped > "$HOME/down" ;;
*) exit 12 ;;
esac
`)
	must(os.Chmod(path(dir, "isolagent"), 0700))
	vmCommand("vm-init", "")
	work, e := filepath.EvalSymlinks(t.TempDir())
	must(e)
	if vmWork("fable", "task", work, 9, 7) != `{"ok":true,"stopped":"","summary":"done"}` || get(path(work, "made.txt")) != "done" || !exists(path(dir, "down")) {
		t.Fatal()
	}
	put(path(work, ".git"), "gitdir: /host/repo")
	for _, bad := range []func(){
		func() { vmWork("fable", "task", work, 9, 7) },
		func() { vmWork("codex", "task", t.TempDir(), 9, 7) },
		func() { vmWork("fable", "task", t.TempDir(), 41, 7) },
		func() { vmWork("fable", "task", t.TempDir(), 9, 31) },
		func() { vmWork("fable", "task", "relative", 9, 7) },
	} {
		must(os.Remove(path(dir, "down")))
		if guarded(bad) == nil || exists(path(dir, "down")) {
			t.Fatal("limit or copy check did not stop before the VM")
		}
		put(path(dir, "down"), "")
	}
}
