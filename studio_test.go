package main

import (
	"encoding/base64"
	"os"
	"strings"
	"testing"
)

func TestStudioChoice(t *testing.T) {
	dir := path(t.TempDir(), "session")
	startStudio(dir, "plan", "</script>", nil)
	addStudio(dir, "one", Files{"proposal.txt": "</script>"})
	fails(t, func() { makeBoard(dir) })
	fails(t, func() { addStudio(dir, "one", Files{"proposal.txt": "two"}) })
	fails(t, func() { addStudio(dir, "../two", Files{"proposal.txt": "two"}) })
	addStudio(dir, "two", studioReply("plan", "two"))
	put(path(dir, "entries", ".DS_Store"), "meta")
	b := makeBoard(dir)
	if strings.Contains(encode(b), "</script>") || b.Digest != makeBoard(dir).Digest {
		t.Fatal("unsafe or unstable board")
	}
	c := studioChoice{b.Digest, b.Items[0].ID, "ok"}
	out := path(dir, "winner")
	exportStudio(dir, c, out)
	if get(path(out, "proposal.txt")) != b.Items[0].Text {
		t.Fatal("wrong winner")
	}
	fails(t, func() { exportStudio(dir, c, out) })
	replace(path(dir, "entries", b.Items[1].Label, "proposal.txt"), "new")
	fails(t, func() { exportStudio(dir, c, path(dir, "stale")) })
	replace(path(dir, "prompt.txt"), "new")
	fails(t, func() { readStudio(dir) })
}
func TestStudioMedia(t *testing.T) {
	dir := path(t.TempDir(), "session")
	studioCLI([]string{"demo", dir})
	addStudio(dir, "unseen", studioReply("ui", "<!doctype html>"))
	b := makeBoard(dir)
	var missing int
	for _, i := range b.Items {
		if i.State == "missing" {
			missing++
			fails(t, func() { exportStudio(dir, studioChoice{b.Digest, i.ID, ""}, path(dir, "out")) })
		}
	}
	if missing != 1 {
		t.Fatal(missing)
	}
	f := tree("engine/studio-demo/hehku")
	for _, k := range []string{"index.html", "01-desktop.png", "extra.jpg"} {
		bad := mergedCode(f, Files{k: f[k] + "!"})
		fails(t, func() { checkRender(bad) })
	}
	fails(t, func() { studioRead(dir, 1) })
	link := t.TempDir()
	must(os.Symlink(path(dir, "prompt.txt"), path(link, "proposal.txt")))
	fails(t, func() { studioRead(link, 10000) })
}
func TestStudioCode(t *testing.T) {
	dir := path(t.TempDir(), "session")
	base := demoFiles()
	startStudio(dir, "code", "rename", base)
	k := "src/domain/award.ts"
	addStudio(dir, "good", Files{k: strings.ReplaceAll(base[k], "points", "value")})
	addStudio(dir, "broken", Files{k: strings.ReplaceAll(base[k], "points > 0", "points < 0")})
	for _, p := range []string{"tests/foo.ts", "requirements.json", "src/added.ts"} {
		fails(t, func() { addStudio(dir, "bad", Files{p: "bad"}) })
	}
	b := makeBoard(dir)
	for _, it := range b.Items {
		c := studioChoice{b.Digest, it.ID, ""}
		if it.Label == "good" {
			if it.State != "passed" {
				t.Fatal(it.Text)
			}
			exportStudio(dir, c, path(dir, "selected"))
			if get(path(dir, "selected", "requirements.json")) != base["requirements.json"] {
				t.Fatal("requirements lost")
			}
		} else {
			if it.State != "failed" {
				t.Fatal(it.Text)
			}
			fails(t, func() { exportStudio(dir, c, path(dir, "failed")) })
		}
	}
}
func TestStudioGoogle(t *testing.T) {
	png := asset("engine/studio-demo/hehku/01-desktop.png")
	data := base64.StdEncoding.EncodeToString([]byte(png))
	raw := `{"status":"completed","steps":[{"type":"model_output","content":[{"type":"image","mime_type":"image/png","data":"` + data + `"},{"type":"text","text":"ok"}]}]}`
	if googleOutput(raw, "image")["view-01.png"] != png || googleOutput(raw, "plan")["proposal.txt"] != "ok" {
		t.Fatal("lost content")
	}
	fails(t, func() { googleOutput(strings.Replace(raw, "completed", "failed", 1), "image") })
	fails(t, func() { googleOutput(strings.Replace(raw, "image/png", "image/jpeg", 1), "image") })
	fails(t, func() { studioReply("code", `{"src/a.ts":"one","src/a.ts":"two"}`) })
}
