package main

import (
	"strings"
	"testing"
)

type quickAPI struct {
	*fake
	direct bool
}

func (a *quickAPI) Call(method, endpoint string, data any) string {
	if method == "PATCH" {
		m := data.(obj)
		need(endpoint == "repos/test/room/git/refs/heads/main" && m["force"] == false && m["sha"] == a.head, "bad write")
		a.direct = true
		return encode(obj{"object": obj{"sha": a.head}})
	}
	return a.fake.Call(method, endpoint, data)
}
func quickFixture(t *testing.T) (worker, *quickAPI) {
	w, f := fakeWorker(t)
	a := &quickAPI{fake: f}
	w.api = a
	w.generate = func(prompt string) string {
		f.calls++
		out := decode[obj](asset("engine/answer.json"))
		out["memo"] = memo{"Toteutus", "Valinta", "Seuraava"}
		return encode(out)
	}
	return w, a
}
func yes(string) bool { return true }
func TestQuickAndDraft(t *testing.T) {
	for _, action := range []string{"quick", "draft", "note"} {
		w, a := quickFixture(t)
		w.session(action, "do", yes)
		draft := action == "draft"
		if a.direct == draft || strings.Contains(strings.Join(a.posts, ","), "/pulls") != draft || a.writes[journal] == "" {
			t.Fatal(a.posts)
		}
		if action == "note" && (a.calls != 0 || len(a.writes) != 1) {
			t.Fatal()
		}
		if action == "quick" && strings.Contains(strings.Join(a.posts, ","), "/git/refs") {
			t.Fatal()
		}
	}
}
func TestQuickGuards(t *testing.T) {
	w, a := quickFixture(t)
	w.session("quick", "do", func(string) bool { return false })
	fails(t, func() { w.session("quick", "do", func(string) bool { a.c.Base = a.head; return true }) })
	if len(a.posts) != 0 || a.direct {
		t.Fatal()
	}
	w, a = quickFixture(t)
	w.check = func(base, changes Files) (Files, Report) { need(changes == nil, "failed gate"); return nil, Report{} }
	fails(t, func() { w.session("quick", "do", yes) })
	if len(a.posts) != 0 || a.direct {
		t.Fatal()
	}
}
func TestExtract(t *testing.T) {
	file := path(t.TempDir(), "c.jsonl")
	put(file, `{"type":"user","message":{"role":"user","content":"private"}}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"thinking","text":"hidden"},{"type":"tool_use","text":"tool"},{"type":"text","text":"ok"}]}}
{"type":"assistant","isSidechain":true,"message":{"role":"assistant","content":[{"type":"text","text":"other"}]}}`)
	lines := recent(readTranscript(file))
	if len(lines) != 1 || lines[0] != "ok" {
		t.Fatal(lines)
	}
	fails(t, func() { recent(nil) })
	fails(t, func() { recent([]string{strings.Repeat("x", 13000)}) })
}
