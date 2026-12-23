package main

import (
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestWeb(t *testing.T) {
	dir := path(t.TempDir(), "dist")
	writeNew(dir, gameFiles("export function score(){return 1}", "test"))
	h := webHandler(readWeb(dir), "/secret/")
	for _, x := range []struct {
		method, url string
		code        int
	}{{"GET", "/", 404}, {"GET", "/secret/", 200}, {"GET", "/secret/score.js", 200}, {"HEAD", "/secret/score.js", 200}, {"POST", "/secret/", 404}, {"GET", "/secret/../file.js", 404}, {"GET", "/secret/%2e%2e/file.js", 404}} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(x.method, x.url, nil))
		if w.Code != x.code || w.Header().Get("Cache-Control") != "no-store" || !strings.Contains(w.Header().Get("Content-Security-Policy"), "worker-src 'none'") {
			t.Fatal(x, w.Code)
		}
	}
	put(path(dir, ".env"), "secret")
	fails(t, func() { readWeb(dir) })
	must(os.Remove(path(dir, ".env")))
	must(os.Symlink("index.html", path(dir, "leak.js")))
	fails(t, func() { readWeb(dir) })
}
func TestGame(t *testing.T) {
	cfg := Config{Profile: "light", Rules: gameRules}
	f := tree("engine/game")
	cfg.payload(f, "change score")
	if len(f) != 3 {
		t.Fatal()
	}
}
