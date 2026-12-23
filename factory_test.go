package main

import (
	"slices"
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
