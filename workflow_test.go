package main

import (
	"encoding/base64"
	"fmt"
	"strings"
	"testing"
)

type fake struct {
	c        Config
	i        Issue
	comments []Comment
	actions  bool
	posts    []string
	head     string
	writes   Files
	calls    int
	extra    bool
}

func fakeWorker(t *testing.T) (worker, *fake) {
	t.Setenv("HOME", t.TempDir())
	c := Config{Repo: "test/room", Owner: "owner", UID: 7, Machine: "mini", Engine: "claude", Base: strings.Repeat("a", 40), Profile: "new"}
	f := &fake{c: c, i: Issue{Number: 1, State: "open", Title: "Test", Body: "task"}, head: strings.Repeat("b", 40)}
	f.add(c.command(f.i))
	check := func(base, changes Files) (Files, Report) {
		return changes, Report{Cases: 6, External: 2512, RedGreen: true}
	}
	gen := func(prompt string) string { f.calls++; return asset("engine/answer.json") }
	return worker{remote{c, f}, check, gen}, f
}
func (f *fake) add(s string) {
	f.i.Comments++
	f.comments = append(f.comments, Comment{Body: s, User: user{"owner", "User", 7}, ID: int64(f.i.Comments), URL: "https://api.github.com/repos/test/room/issues/1", Created: "now", Updated: "now"})
}
func (f *fake) Call(method, endpoint string, data any) string {
	p := strings.TrimPrefix(endpoint, "repos/test/room")
	if method == "POST" {
		f.posts = append(f.posts, p)
		m := data.(obj)
		switch p {
		case "/issues/1/comments":
			f.add(m["body"].(string))
		case "/git/trees":
			f.writes = Files{}
			for _, v := range m["tree"].([]obj) {
				f.writes[v["path"].(string)] = v["content"].(string)
			}
		case "/pulls":
			need(m["draft"] == true, "not draft")
			return `{"html_url":"https://github.com/test/room/pull/2"}`
		}
		return encode(obj{"sha": f.head})
	}
	switch p {
	case "user":
		return encode(user{"owner", "User", 7})
	case "":
		return `{"full_name":"test/room","private":true,"default_branch":"main"}`
	case "/actions/permissions":
		return encode(obj{"enabled": f.actions})
	case "/git/ref/heads/main":
		return encode(obj{"object": obj{"sha": f.c.Base}})
	case "/issues/1":
		return encode(f.i)
	case "/issues/1/comments?per_page=100":
		return encode(f.comments)
	case "/issues/comments?sort=created&direction=desc&per_page=50":
		a := []Comment{}
		for j := len(f.comments) - 1; j >= 0; j-- {
			a = append(a, f.comments[j])
		}
		return encode(a)
	}
	if strings.HasPrefix(p, "/git/matching-refs/") {
		return "[]"
	}
	if strings.HasPrefix(p, "/git/ref/heads/") {
		return encode(obj{"object": obj{"sha": f.head}})
	}
	if strings.HasPrefix(p, "/git/commits/") {
		return encode(obj{"tree": obj{"sha": p[len("/git/commits/"):]}, "parents": []obj{{"sha": f.c.Base}}})
	}
	if strings.HasPrefix(p, "/git/trees/") || strings.HasPrefix(p, "/git/blobs/") {
		entries := []obj{}
		for k, v := range fixture() {
			for _, text := range []string{v, f.writes[k]} {
				if p == "/git/blobs/"+hash(text) {
					return encode(obj{"encoding": "base64", "content": base64.StdEncoding.EncodeToString([]byte(text))})
				}
			}
			if strings.Contains(p, f.head) && f.writes[k] != "" {
				v = f.writes[k]
			}
			entries = append(entries, obj{"path": k, "size": len(v), "sha": hash(v), "type": "blob", "mode": "100644"})
		}
		if f.extra && strings.Contains(p, f.head) {
			entries = append(entries, obj{"path": "other", "type": "blob", "mode": "100644", "sha": "zzz"})
		}
		return encode(obj{"tree": entries})
	}
	panic(fmt.Sprint("unexpected ", p))
}
func TestQueueDraftOnce(t *testing.T) {
	w, f := fakeWorker(t)
	if !w.cycle() || w.cycle() || f.calls != 1 || len(f.writes) != 3 || !strings.Contains(strings.Join(f.posts, " "), "/pulls") {
		t.Fatal(f.posts)
	}
}
func TestCancel(t *testing.T) {
	w, f := fakeWorker(t)
	w.generate = func(string) string { f.add("/eng cancel"); return asset("engine/answer.json") }
	fails(t, func() { w.cycle() })
	if len(f.writes) > 0 {
		t.Fatal()
	}
}
func TestPlanNoModel(t *testing.T) {
	w, f := fakeWorker(t)
	f.add(f.c.request())
	if w.cycle() || f.calls != 0 || len(f.posts) != 1 {
		t.Fatal(f.posts)
	}
}
func TestStale(t *testing.T) {
	w, f := fakeWorker(t)
	f.i.Body += " changed"
	if w.cycle() || f.calls != 0 {
		t.Fatal()
	}
}
func TestBlocked(t *testing.T) {
	w, f := fakeWorker(t)
	f.actions = true
	fails(t, func() { w.cycle() })
	fails(t, func() { w.post("/pulls", obj{}) })
	if len(f.posts) > 0 || f.calls != 0 {
		t.Fatal()
	}
}
func TestApprovalIdentity(t *testing.T) {
	for _, key := range []string{"user", "machine", "edited", "engine"} {
		w, f := fakeWorker(t)
		switch key {
		case "user":
			f.comments[0].User.ID = 9
		case "machine":
			w.Machine = "book"
		case "edited":
			f.comments[0].Updated = "later"
		case "engine":
			w.Engine = "codex"
		}
		if w.cycle() || len(f.posts) > 0 || f.calls != 0 {
			t.Fatal(key)
		}
	}
}
func TestHandoff(t *testing.T) {
	w, f := fakeWorker(t)
	w.cycle()
	w.Machine = "book"
	sha, files := w.checkpointFiles(w.branch(f.i), fixture())
	if len(files) != 3 || sha != f.head {
		t.Fatal()
	}
	f.extra = true
	fails(t, func() { w.checkpointFiles(w.branch(f.i), fixture()) })
}
func TestQuestionKeptLocal(t *testing.T) {
	w, f := fakeWorker(t)
	w.generate = func(string) string { return `{"question":"private details?"}` }
	if !w.cycle() || len(f.writes) > 0 || strings.Contains(encode(f.comments), "private details") {
		t.Fatal()
	}
}
func TestFreshReview(t *testing.T) {
	w, f := fakeWorker(t)
	w.cycle()
	before := len(f.posts)
	w.Machine = "another"
	w.resume(1, false)
	if len(f.posts) != before || f.calls != 1 {
		t.Fatal("review must not publish")
	}
}
func TestProjectSeparation(t *testing.T) {
	t.Setenv("ENG_PROJECT", "first")
	a := state()
	t.Setenv("ENG_PROJECT", "second")
	if state() == a {
		t.Fatal()
	}
	t.Setenv("ENG_PROJECT", "../test")
	fails(t, func() { state() })
}
