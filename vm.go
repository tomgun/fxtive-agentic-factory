package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

func interactive(dir string, env []string, name string, args ...string) *exec.Cmd {
	cmd := exec.Command(name, args...)
	cmd.Dir = dir
	cmd.Env = env
	cmd.Stdin = os.Stdin
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd
}

const vmBase = `FROM node:24.14.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 git zsh ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN usermod -l claude -d /home/claude -m -s /bin/zsh node
RUN npm install --global --no-audit --no-fund %s && %s --version
%sUSER claude
WORKDIR /home/claude
RUN mkdir -p /home/claude/.claude-data && touch /home/claude/.zshrc
ENV CLAUDE_CONFIG_DIR=/home/claude/.claude-data
ENV CODEX_HOME=/home/claude/.claude-data/codex
ENV LANG=C.UTF-8
WORKDIR /work
ENTRYPOINT ["/usr/bin/env"]
CMD ["zsh"]
`

const vmBrowser = `ENV PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright
RUN mkdir -p /opt/pw && cd /opt/pw && npm init -y >/dev/null && npm install --no-audit --no-fund playwright@1.56.1 && node_modules/.bin/playwright install --with-deps chromium && ln -s /opt/pw/node_modules /node_modules && ln -s /opt/pw/node_modules/.bin/playwright /usr/local/bin/playwright && chmod -R a+rX /opt/ms-playwright /opt/pw
`

func vmFiles() Files {
	root := path(state(), "vm")
	files := Files{"config.toml": fmt.Sprintf("flavors_dir = %s\nhost_claude_dir = %s\np10k_file = %s\ntunnel_ports = []\nmodel_access = \"subscription\"\n", encode(path(root, "flavors")), encode(path(root, "empty")), encode(path(root, "empty", "blank"))), "empty/blank": ""}
	// Managed empty sources suppress Isolagent's automatic keychain/gh fallback.
	files["config.toml"] += "\n[secrets]\n"
	// The Claude subscription token is the one exception: Isolagent reads it from the host keychain
	// and adds it on the host to traffic for the model service only, so the guest never holds it.
	for _, key := range []string{"GH_TOKEN", "LINEAR_API_KEY", "CURSOR_API_KEY", "ANTHROPIC_API_KEY", "AWS_BEARER_TOKEN_BEDROCK"} {
		files["config.toml"] += key + " = { command = [\"/usr/bin/true\"] }\n"
	}
	for _, engine := range []string{"claude", "codex"} {
		pkg := "@anthropic-ai/claude-code@2.1.353"
		// The guest holds no login of the account, only a placeholder for the token, and reaches the
		// model service alone. The account's connectors (mail, files, calendar) use another host,
		// which is also denied by name: a deny rule wins if the allow list is ever widened.
		hosts := []string{"api.anthropic.com", "!mcp-proxy.anthropic.com"}
		if engine == "codex" {
			pkg = "@openai/codex@0.179.0"
			hosts = []string{"chatgpt.com", "auth.openai.com", "api.openai.com"}
		}
		pref := "flavors/claude-eng-" + engine + "/"
		// The Claude worker gets a browser, so it sees what it builds and can leave screenshots of it.
		// The package sits above /work, where a script in the work copy finds it without installing anything.
		browser := ""
		if engine == "claude" {
			browser = vmBrowser
		}
		files[pref+"Dockerfile"] = fmt.Sprintf(vmBase, pkg, engine, browser)
		files[pref+"isolagent.toml"] = "allow = " + encode(hosts) + "\nmodel_access = \"subscription\"\ntunnel_ports = []\n"
	}
	return files
}
func vmEnv() []string {
	dir := path(state(), "vm")
	for k, v := range vmFiles() {
		need(get(path(dir, k)) == v, "VM-asetus muuttunut: %s", k)
	}
	return append(cleanEnv(), "ISOLAGENT_CONFIG="+path(dir, "config.toml"), "GH_CONFIG_DIR="+path(dir, "empty"), "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL=/dev/null")
}
func checkEngine(s string) {
	need(s == "claude" || s == "fable" || s == "codex", "Valitse claude, fable tai codex")
}
func provider(engine string) string {
	checkEngine(engine)
	if engine == "fable" {
		return "claude"
	}
	return engine
}
func vmCommand(action, engine string) {
	dir := path(state(), "vm")
	mkdir(state())
	if action == "vm-init" {
		for k, v := range vmFiles() {
			dest := path(dir, k)
			if !exists(dest) {
				put(dest, v)
			} else {
				need(get(dest) == v, "En korvaa omaa tiedostoa: %s", dest)
			}
		}
		fmt.Println("Tarkasta ennen rakentamista:", dir, "\nSeuraavaksi fxtive vm-build claude tai fxtive vm-build codex")
		return
	}
	if engine == "" && action == "vm-build" {
		engine = "claude"
	}
	checkEngine(engine)
	if action == "vm-build" {
		must(interactive(dir, vmEnv(), "isolagent", "build", "claude-eng-"+provider(engine)).Run())
		return
	}
	if action == "login" {
		if provider(engine) == "claude" {
			fmt.Println("Claude ei kirjaudu virtuaalikoneessa. Luo tunnus isännällä halutun tilauksen asetuskansiolla ja tallenna se avainnippuun:\n  claude setup-token\n  security add-generic-password -s claude-code-oauth-token -a \"$USER\" -w\nIsolagent lisää tunnuksen liikenteeseen isännällä, eikä se ole virtuaalikoneessa. Kokeile: fxtive smoke claude")
			return
		}
		vm(engine, "", true)
		return
	}
	reply := vm(engine, `Return exactly this JSON without Markdown: {"question":"ok"}`, false)
	_, q := parseReply(Config{}, reply)
	need(q == "ok", "Odottamaton vastaus")
	fmt.Println(engine, "OK")
}

type startedVM struct {
	Name, Flavor, Workdir string
	Guest                 string `json:"guest_workdir"`
	Existing              bool   `json:"already_running"`
}

// vmUp starts a disposable VM that shares only the given folder and returns its name and shutdown.
func vmUp(engine, workspace, idle string, extra ...string) (string, func()) {
	dir := path(state(), "vm")
	env := vmEnv()
	flavor := "claude-eng-" + provider(engine)
	name := "eng-" + nonce()
	args := append([]string{"up", "--name", name, "--flavor", flavor, "--no-project-file", "--idle-timeout", idle}, extra...)
	cfg := decode[startedVM](run(dir, env, "", 2*time.Minute, "isolagent", append(args, "--json", workspace)...))
	need(!cfg.Existing && cfg.Name == name, "Odottamaton virtuaalikone")
	down := func() {
		if err := guarded(func() { run(dir, env, "", 45*time.Second, "isolagent", "down", name) }); err != nil {
			fmt.Fprintln(os.Stderr, "Tarkista virtuaalikoneen sammutus:", name)
		}
	}
	actual, e := filepath.EvalSymlinks(cfg.Workdir)
	if e != nil || cfg.Guest != "/work" || actual != workspace || cfg.Flavor != flavor {
		down()
		need(false, "VM:n jako tai profiili poikkeaa")
	}
	return name, down
}

// Fixed Python from the verified release is passed as an argument, outside the writable share.
func guestCode(tail string) string {
	return strings.Split(asset("control/guest.py"), "def emit(")[0] + `
if os.geteuid()==0 or sys.platform!='linux': sys.exit(71)
environment()
` + tail
}

func vm(engine, prompt string, login bool) string {
	checkEngine(engine)
	dir := path(state(), "vm")
	env := vmEnv()
	workspace, err := os.MkdirTemp("", "eng-vm-")
	must(err)
	defer os.RemoveAll(workspace)
	workspace, err = filepath.EvalSymlinks(workspace)
	must(err)
	name, down := vmUp(engine, workspace, "15m")
	defer down()
	code := guestCode(`if sys.argv[2]=='login':
    command=['claude','auth','login','--claudeai'] if sys.argv[1]=='claude' else ['codex','login','--device-auth']
    os.execvpe(command[0],command,environment())
else:
    try:
        answer=invoke(sys.argv[1],sys.stdin.read(),sys.argv[3]=="fable")
        sys.stdout.write(answer)
    except Exception:
        sys.exit(73)
`)
	args := []string{"exec", "--name", name, "--cwd", "/work"}
	if !login {
		args = append(args, "--no-tty")
	}
	args = append(args, "--", "python3", "-I", "-c", code, provider(engine))
	if login {
		must(interactive(dir, env, "isolagent", append(args, "login")...).Run())
		return ""
	}
	return run(dir, env, prompt, 11*time.Minute, "isolagent", append(args, "submit", engine)...)
}

// vmWork lets the model work in several steps inside a VM whose only share is a plain work copy.
// The copy must hold no Git data: a worktree would point the guest at the host repository.
func vmWork(engine, prompt, workdir string, turns, minutes int) string {
	checkEngine(engine)
	need(provider(engine) == "claude", "Työtila tukee toistaiseksi vain Claude Codea")
	need(turns >= 1 && turns <= 40 && minutes >= 1 && minutes <= 30, "Rajat: 1–40 vuoroa ja 1–30 minuuttia")
	actual, e := filepath.EvalSymlinks(workdir)
	info, statErr := os.Stat(workdir)
	need(e == nil && statErr == nil && filepath.IsAbs(workdir) && actual == workdir && info.IsDir(), "Anna työkopion koko polku")
	need(!exists(path(workdir, ".git")), "Git-työpuuta ei viedä virtuaalikoneeseen. Käytä tavallista työkopiota.")
	name, down := vmUp(engine, workdir, fmt.Sprintf("%dm", minutes+5))
	defer down()
	code := guestCode(`import json
try:
    result=work(sys.argv[1],sys.stdin.read(),'/work',int(sys.argv[4]),int(sys.argv[5]),sys.argv[3]=="fable")
    sys.stdout.write(json.dumps(result))
except Exception:
    sys.exit(73)
`)
	args := []string{"exec", "--name", name, "--cwd", "/work", "--no-tty", "--", "python3", "-I", "-c", code, provider(engine), "work", engine, fmt.Sprint(turns), fmt.Sprint(minutes)}
	return run(path(state(), "vm"), vmEnv(), prompt, time.Duration(minutes+3)*time.Minute, "isolagent", args...)
}

// vmRun starts the project's own server inside a VM whose only share is a throwaway copy, and
// publishes one guest port on the host's loopback. The command is the operator's, never a model's.
// It ends by itself after the given minutes (at most a week), when the command exits or when the VM is stopped.
func vmRun(command, workdir string, host, guest, minutes int) {
	need(host >= 1024 && host <= 65535 && guest >= 1 && guest <= 65535 && minutes >= 1 && minutes <= 10080, "Rajat: isännän portti 1024–65535, vieraan portti 1–65535 ja 1–10080 minuuttia")
	need(len(command) >= 1 && len(command) <= 2000 && !strings.ContainsRune(command, 0), "Virheellinen käynnistyskomento")
	actual, e := filepath.EvalSymlinks(workdir)
	info, statErr := os.Stat(workdir)
	need(e == nil && statErr == nil && filepath.IsAbs(workdir) && actual == workdir && info.IsDir(), "Anna kopion koko polku")
	need(!exists(path(workdir, ".git")), "Git-työpuuta ei viedä virtuaalikoneeseen. Käytä tavallista kopiota.")
	name, down := vmUp("claude", workdir, fmt.Sprintf("%dm", minutes+5), "-p", fmt.Sprintf("%d:%d", host, guest))
	defer down()
	// The caller reads this line to know which VM to stop.
	fmt.Println("fxtive-run " + name)
	cmd := interactive(path(state(), "vm"), vmEnv(), "isolagent", "exec", "--name", name, "--cwd", "/work", "--no-tty", "--env", fmt.Sprintf("PORT=%d", guest), "--env", "HOST=0.0.0.0", "--", "timeout", fmt.Sprintf("%dm", minutes), "sh", "-c", command)
	cmd.Stdin = nil
	cmd.Stderr = os.Stdout
	_ = cmd.Run()
}

// vmStop stops one VM that vmRun started. Only a name of the form vmUp gives is accepted.
func vmStop(name string) {
	need(match("^eng-[0-9a-f]{16}$", name), "Virheellinen virtuaalikoneen nimi")
	run(path(state(), "vm"), vmEnv(), "", 45*time.Second, "isolagent", "down", name)
}
