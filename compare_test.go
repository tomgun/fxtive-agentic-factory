package main

import (
	"bufio"
	"strings"
	"testing"
)

func TestComparison(t *testing.T) {
	for _, bad := range []string{"", "fable", "codex,codex", "fable,claude,codex", "x,claude", "fable --extra,codex"} {
		fails(t, func() { targets(bad) })
	}
	for _, first := range []string{"invoke-error", "question", "invalid-reply", "verification-error", "passed"} {
		dir := t.TempDir()
		calls := []string{}
		run := func() {
			runTrials(dir, targets("fable,codex"), "same", "pinned", func(engine, p string) string {
				calls = append(calls, engine)
				if p != "same" {
					t.Fatal(p)
				}
				if engine == "fable" {
					switch first {
					case "invoke-error":
						need(false, "failed")
					case "question":
						return `{"question":"why"}`
					case "invalid-reply":
						return "x"
					}
				}
				return asset("engine/answer.json")
			}, func(changes Files) (Files, Report) {
				if len(calls) == 1 && first == "verification-error" {
					need(false, "failed")
				}
				return changes, Report{External: 2512}
			})
		}
		if first == "question" || first == "passed" {
			run()
		} else {
			fails(t, run)
		}
		r := decode[comparison](get(path(dir, "results.json")))
		if strings.Join(calls, ",") != "fable,codex" || len(r.Trials) != 2 || r.Trials[0].Status != first || r.Trials[1].Status != "passed" || r.PromptSHA256 != hash("same") || r.Image != "pinned" || r.Trials[1].Report.External != 2512 {
			t.Fatal(r)
		}
		if exists(path(dir, "fable", "status")) != (first == "passed") || !exists(path(dir, "codex", "status")) {
			t.Fatal(first)
		}
	}
}
func TestFableDraft(t *testing.T) {
	w, a := quickFixture(t)
	old := w.command(a.i)
	w.Engine = "fable"
	if w.command(a.i) == old || w.request() != "/eng plan mini fable" {
		t.Fatal()
	}
	w.session("draft", "do", yes)
	if a.direct || decode[[]entry](a.writes[journal])[0].Source != "fable" {
		t.Fatal()
	}
}
func TestCancelProviderSwitch(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("ENG_PROJECT", "")
	cfg := Config{Repo: "test/room", Machine: "mini", Profile: "new", Engine: "codex"}
	put(path(state(), "project.json"), encode(cfg))
	old := reader
	defer func() { reader = old }()
	reader = bufio.NewReader(strings.NewReader("\n"))
	cli([]string{"draft", "fable", "task"})
	if load() != cfg {
		t.Fatal("default changed")
	}
	fails(t, func() { cli([]string{"quick", "fable", "task"}) })
}

func TestTrialReport(t *testing.T) {
	dir := t.TempDir()
	r := comparison{Version: version, PromptSHA256: hash("a"), Image: "sha256:" + hash("img"), Planned: []string{"fable", "codex"}}
	r.Trials = []trial{{Target: "fable", Status: "passed", ModelMS: 3, Report: &Report{}}}
	save := func(n string) { put(path(dir, n, "results.json"), encode(r)) }
	save("partial")
	r.Trials[0].ModelMS = 10
	r.Trials = append(r.Trials, trial{Target: "codex", Status: "question"})
	save("pair")
	r.Planned = nil
	r.Trials = []trial{{Target: "fable", Status: "invalid-reply", ModelMS: 500}}
	save("legacy")
	r.PromptSHA256 = hash("b")
	save("different")
	r.Image = "sha256:" + hash("other")
	save("other")
	r.Version = "9.0.0"
	save("version")
	s := trialReport(dir)
	if strings.Count(s, "Ajoja ") != 4 || !strings.Contains(s, "fable\t2\t0\t1\t0\t6.5") || !strings.Contains(s, "codex\t0\t1\t0\t1\t–") || !strings.Contains(s, "kesken 1") {
		t.Fatal(s)
	}
	r.Trials[0].Status = "passed"
	save("bad")
	fails(t, func() { trialReport(dir) })
}
