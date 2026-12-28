package main

import (
	"slices"
	"strings"
	"testing"
)

func TestClaudeConfigChoice(t *testing.T) {
	dir, other := t.TempDir(), t.TempDir()
	set := func(named, ambient, key string) {
		t.Setenv("FX_CLAUDE_CONFIG_DIR", named)
		t.Setenv("CLAUDE_CONFIG_DIR", ambient)
		t.Setenv("ANTHROPIC_API_KEY", key)
	}
	const override = "FX_AUTH_OVERRIDE=1"
	set("", "", "")
	if len(claudeAuthEnv()) != 0 {
		t.Fatal("default login must pass no account settings")
	}
	// An ambient config directory alone is never an explicit choice.
	set("", dir, "")
	if env := claudeAuthEnv(); !slices.Contains(env, override) || slices.Contains(env, "CLAUDE_CONFIG_DIR="+dir) {
		t.Fatal(env)
	}
	for _, ambient := range []string{"", dir} {
		set(dir, ambient, "")
		env := claudeAuthEnv()
		if slices.Contains(env, override) || !slices.Contains(env, "CLAUDE_CONFIG_DIR="+dir) || !slices.Contains(env, "FX_CLAUDE_CONFIG_DIR="+dir) {
			t.Fatal(env)
		}
	}
	set(dir, other, "")
	if !slices.Contains(claudeAuthEnv(), override) {
		t.Fatal("conflicting directories must block calls")
	}
	set(dir, dir, "PRIVATE-TEST-VALUE")
	if !slices.Contains(claudeAuthEnv(), override) {
		t.Fatal("API key must still block calls")
	}
	for _, bad := range []string{"relative", dir + "/missing", dir + "/"} {
		set(bad, "", "")
		fails(t, func() { claudeAuthEnv() })
	}
}

func TestDoctor(t *testing.T) {
	run := func(have string, claude, codex string, config bool) string {
		look := func(name string) (string, bool) {
			return "/bin/" + name, strings.Contains(" "+have+" ", " "+name+" ")
		}
		asked := []string{}
		ask := func(name string, args ...string) (string, bool) {
			asked = append(asked, name+" "+strings.Join(args, " "))
			if name == "claude" {
				return claude, claude != ""
			}
			return codex, codex != ""
		}
		out := strings.Join(doctorLines(look, ask, config), "\n")
		// Only the two status commands are ever run: nothing here can reach a model.
		for _, a := range asked {
			if a != "claude auth status" && a != "codex login status" {
				t.Fatal("unexpected command: " + a)
			}
		}
		return out
	}
	has := func(out string, want ...string) {
		t.Helper()
		for _, w := range want {
			if !strings.Contains(out, w) {
				t.Fatalf("missing %q in:\n%s", w, out)
			}
		}
	}
	lacks := func(out string, not ...string) {
		t.Helper()
		for _, w := range not {
			if strings.Contains(out, w) {
				t.Fatalf("unexpected %q in:\n%s", w, out)
			}
		}
	}
	in := `{ "loggedIn": true, "authMethod": "claude.ai" }`
	all := run("node claude codex isolagent docker python3 go git tailscale", in, "Logged in using ChatGPT", true)
	has(all, "Tila: käyttövalmis.", "kirjautunut ChatGPT-tilauksella", "config.json löytyy", "Mallia ei kutsuttu.")
	lacks(all, "PUUTTUU", "EI KIRJAUTUNUT")
	// Without Node nothing starts, and that is said first of all states.
	has(run("claude", in, "", false), "PUUTTUU  node", "Tila: ei käyttövalmis. Asenna Node.js.", "config.json puuttuu")
	// A program that is installed but not signed in is not a model in use.
	out := run("node claude codex isolagent", `{"loggedIn":false}`, "Not logged in", true)
	has(out, "EI KIRJAUTUNUT · aja claude auth login", "EI KIRJAUTUNUT · aja codex login", "Yhtään mallia ei ole kirjautuneena.")
	// An API key is not the subscription: Codex is named as not usable.
	out = run("node codex isolagent", "", "Logged in using an API key", true)
	has(out, "KIRJAUTUNUT API-AVAIMELLA", "PUUTTUU  claude", "Yhtään mallia ei ole kirjautuneena.")
	// Isolation is a recommendation: without it the tool is usable, and what is lost is named.
	out = run("node claude", in, "", true)
	has(out, "PUUTTUU  isolagent · agentti ei voi toteuttaa tehtäviä itsenäisesti", "Tila: käyttövalmis keskusteluun ja ehdotuksiin. Agenttityö vaatii Isolagentin.")
	lacks(out, "Tila: käyttövalmis.\n")
}
