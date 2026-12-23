package main

import (
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const gameRules = `{"code":"src/score.ts","cases":"tests/score.json","spec":"docs/score.md","function":"score"}`

func gameFiles(js, id string) Files {
	need(match("^[a-z0-9-]+$", id), "Version tunniste")
	return Files{"index.html": strings.ReplaceAll(asset("engine/pulse.html"), "__BUILD__", id), "score.js": js}
}
func (w worker) exportPulse(ref string) {
	need(w.Profile == "light" && w.fields() == (Config{Profile: "light", Rules: gameRules}).fields(), "Valitse Pulse-pelin game-profiili")
	w.checkBase()
	sha := w.Base
	base := w.snapshot(sha)
	w.check(base, nil)
	if match("^eng/quick-[0-9a-f]{16}$", ref) {
		sha = decode[struct{ Object struct{ SHA string } }](w.get("/git/ref/heads/" + ref)).Object.SHA
		need(match("^[0-9a-f]{40}$", sha), "Virheellinen haara")
		parents := decode[commit](w.get("/git/commits/" + sha)).Parents
		need(len(parents) == 1 && parents[0].SHA == w.Base, "Väärä lähtöversio")
		snapshot := w.snapshot(sha)
		changes := Files{}
		for _, k := range w.keys() {
			changes[k] = snapshot[k]
		}
		base, _ = w.check(base, changes)
	} else if ref != "main" {
		n := number(ref)
		i := w.issue(n)
		var changes Files
		sha, changes = w.checkpointFiles(w.branch(i), base)
		out, _ := w.check(base, changes)
		need(encode(out) == encode(changes), "Muutos ei täsmää")
		base = out
	}
	js := isolated(image(w.Config), base[w.fields().Code], "node", "-e", `process.stdout.write(require('node:module').stripTypeScriptTypes(require('fs').readFileSync(0,'utf8')))`)
	dir := "pulse-" + sha[:12]
	writeNew(dir, gameFiles(js, sha[:12]))
	fmt.Printf("Tarkistettu %s. Käynnistä fxtive preview %s\n", sha, dir)
}
func writeNew(dir string, f Files) {
	need(dir != "", "Anna uusi kansio")
	must(os.Mkdir(dir, 0700))
	for k, v := range f {
		put(path(dir, k), v)
	}
}
func readWeb(dir string) Files {
	need(dir != "", "Anna julkaisuun tarkoitettu staattinen hakemisto")
	root, e := os.OpenRoot(dir)
	must(e)
	defer root.Close()
	files := Files{}
	budget := int64(128 << 20)
	must(filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if p == dir {
			return nil
		}
		need(!strings.HasPrefix(d.Name(), ".") && d.Type()&os.ModeSymlink == 0 && d.Name() != "node_modules", "Piilotiedosto, riippuvuushakemisto tai linkki")
		if d.IsDir() {
			return nil
		}
		k, e := filepath.Rel(dir, p)
		must(e)
		need(d.Type().IsRegular() && len(files) < 4096 && match(`(?i)\.(html|css|js|mjs|png|jpg|jpeg|webp|svg|ico|ogg|mp3|wav|woff2|json|glb|gltf|bin|wasm|avif|gif|mp4)$`, k), "Poista julkaisuun kuulumaton tiedosto: %q", k)
		f, e := root.Open(k)
		must(e)
		defer f.Close()
		b, e := io.ReadAll(io.LimitReader(f, budget+1))
		must(e)
		budget -= int64(len(b))
		need(budget >= 0, "Esikatselu ylittää 128 MiB")
		files[filepath.ToSlash(k)] = string(b)
		return nil
	}))
	need(files["index.html"] != "", "index.html puuttuu")
	return files
}
func webHandler(files Files, prefix string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'")
		if (r.Method != "GET" && r.Method != "HEAD") || !strings.HasPrefix(r.URL.Path, prefix) {
			http.NotFound(w, r)
			return
		}
		k := strings.TrimPrefix(r.URL.Path, prefix)
		if k == "" {
			k = "index.html"
		}
		data, ok := files[k]
		if !ok || !fs.ValidPath(k) {
			http.NotFound(w, r)
			return
		}
		typ := mime.TypeByExtension(filepath.Ext(k))
		if typ == "" {
			typ = "application/octet-stream"
		}
		w.Header().Set("Content-Type", typ)
		http.ServeContent(w, r, k, time.Time{}, strings.NewReader(data))
	})
}
func serveGame(files Files) {
	prefix := "/" + nonce() + nonce() + "/"
	l, e := net.Listen("tcp4", "127.0.0.1:4173")
	must(e)
	fmt.Printf("http://127.0.0.1:4173%s\nCtrl-C lopettaa. Jaa polku vain luotetuille testaajille.\n", prefix)
	s := http.Server{Handler: webHandler(files, prefix), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second, WriteTimeout: 60 * time.Second, MaxHeaderBytes: 16384}
	must(s.Serve(l))
}
