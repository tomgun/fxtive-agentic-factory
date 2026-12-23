package audit

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"local/fxtive/core"
	"local/fxtive/internal/buildinfo"
	"local/fxtive/internal/guard"
	"local/fxtive/internal/process"
	"local/fxtive/internal/strictjson"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

//go:embed ts/*.gz runner.cjs
var assets embed.FS

const version = buildinfo.Version

type Files = map[string]string
type obj = map[string]any

func encode(v any) string          { b, e := json.Marshal(v); guard.Must(e); return string(b) }
func decode[T any](s string) T     { var v T; guard.Must(json.Unmarshal([]byte(s), &v)); return v }
func hash(s string) string         { return fmt.Sprintf("%x", sha256.Sum256([]byte(s))) }
func match(p, s string) bool       { return regexp.MustCompile(p).MatchString(s) }
func path(dir, name string) string { return filepath.Join(dir, name) }
func put(p, data string)           { guard.Must(os.WriteFile(p, []byte(data), 0600)) }
func get(p string) string          { b, e := os.ReadFile(p); guard.Must(e); return string(b) }
func auditFiles(dir string) Files  { return ReadScope(dir, false, false) }
func ReadScope(dir string, sources, planOnly bool) Files {
	data := Files{}
	root, err := os.OpenRoot(dir)
	guard.Must(err)
	defer root.Close()
	total := 0
	scope := []string{"requirements.json", "src", "tests", "docs"}
	if sources {
		scope = []string{"src"}
	}
	if planOnly {
		scope = []string{"requirements.json"}
	}
	for _, p := range scope {
		err := fs.WalkDir(root.FS(), p, func(name string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			guard.Need(d.Type()&os.ModeSymlink == 0 && match("^[a-zA-Z0-9._/-]+$", name), "Unsupported path or link %q", name)
			if d.IsDir() {
				guard.Need(p != "requirements.json", "Expected file %s", p)
				return nil
			}
			guard.Need(name == p && p == "requirements.json" || strings.HasPrefix(name, p+"/"), "Expected directory %s", p)
			guard.Need(p != "src" || strings.HasSuffix(name, ".ts") && !strings.HasSuffix(name, ".d.ts"), "Only .ts source files supported: %s", name)
			guard.Need(p != "tests" || strings.HasSuffix(name, ".json"), "Only .json cases supported: %s", name)
			info, e := d.Info()
			guard.Must(e)
			guard.Need(info.Mode().IsRegular() && info.Size() <= 256<<10 && len(data) < 512, "File limit: %s", name)
			f, e := root.Open(name)
			guard.Must(e)
			b, e := io.ReadAll(io.LimitReader(f, (256<<10)+1))
			f.Close()
			guard.Must(e)
			total += len(b)
			guard.Need(len(b) <= 256<<10 && total <= 4<<20 && utf8.Valid(b), "Invalid UTF-8 or size: %s", name)
			if strings.HasSuffix(name, ".json") && p != "docs" {
				if err := guard.Guarded(func() { strictjson.Validate(string(b)) }); err != nil {
					guard.Stop("%s: %v", name, err)
				}
			}
			data[name] = string(b)
			return nil
		})
		guard.Must(err)
	}
	guard.Need(len(data) > 0, "Empty scope")
	return data
}
func unpackTS(dir string) {
	for _, name := range []string{"typescript.js", "libs.json"} {
		b, e := assets.ReadFile("ts/" + name + ".gz")
		guard.Must(e)
		reader, e := gzip.NewReader(bytes.NewReader(b))
		guard.Must(e)
		v, e := io.ReadAll(reader)
		guard.Must(e)
		guard.Must(reader.Close())
		put(path(dir, name), string(v))
	}
	runner, err := assets.ReadFile("runner.cjs")
	guard.Must(err)
	put(path(dir, "runner.cjs"), string(runner))
	for _, name := range []string{"plan.cjs", "audit.cjs", "integer.cjs", "source.cjs", "table.cjs"} {
		b, e := core.Rule(name)
		guard.Must(e)
		put(path(dir, name), string(b))
	}
}

type Options struct {
	Plan     bool            `json:"plan"`
	Sources  bool            `json:"sources"`
	Refactor bool            `json:"refactor"`
	Evidence json.RawMessage `json:"evidence,omitempty"`
}

func auditRun(files, base Files, strict bool, expected string) string {
	return Execute(files, base, strict, expected, Options{})
}
func Execute(files, base Files, strict bool, expected string, flags Options) string {
	dir, e := os.MkdirTemp("", "eng-check-")
	guard.Must(e)
	defer os.RemoveAll(dir)
	dir, e = filepath.Abs(dir)
	guard.Must(e)
	unpackTS(dir)
	payload := encode(obj{"options": flags, "version": version, "files": files, "base": base, "strict": strict, "expected": expected, "digest": hash(encode(files))})
	raw := process.Run(false, dir, []string{"LC_ALL=C", "TZ=UTC"}, payload, 45*time.Second, "node", "--max-old-space-size=512", "runner.cjs")
	guard.Need(json.Valid([]byte(raw)), "Audit output invalid")
	return raw
}

type Finding struct {
	Level, Rule, File, Message, ID string
	Line                           int
}
type Result struct {
	Stages   [][]string
	OK       bool
	Digest   string
	Findings []Finding
	Modules  []struct {
		File        string
		Imports     []string
		MaxBranches int
	}
	Requirements []struct {
		ID, Status                                  string
		Cases, Inputs, Killed, Survived, Equivalent int
	}
}

func CLI(args []string) {
	opts := flag.NewFlagSet("audit", flag.ContinueOnError)
	planOnly := opts.Bool("plan", false, "check manifest and order requirements only")
	asJSON := opts.Bool("json", false, "JSON report")
	strict := opts.Bool("strict", false, "fail on warnings and manual debt")
	base := opts.String("base", "", "previous approved directory")
	expected := opts.String("expect", "", "approved content digest")
	sources := opts.Bool("sources", false, "only type and structure checks under src/")
	refactor := opts.Bool("refactor", false, "require unchanged contracts, cases and docs")
	evidence := opts.String("evidence", "", "external manual review JSON")
	guard.Must(opts.Parse(args))
	guard.Need(opts.NArg() == 1, "fxtive audit [--strict] [--json] [--base OLD] [--expect HASH] PROJECT")
	var raw string
	err := guard.Guarded(func() {
		guard.Need(!*planOnly || (!*sources && *base == "" && !*refactor && *evidence == "" && !*strict && *expected == ""), "--plan accepts only --json and a directory")
		guard.Need(*expected == "" || match("^[0-9a-f]{64}$", *expected), "Invalid SHA-256")
		guard.Need(!*sources || *base == "" && !*refactor && *evidence == "", "--sources checks src/ alone")
		guard.Need(!*refactor || *base != "", "--refactor needs --base")
		flags := Options{Plan: *planOnly, Sources: *sources, Refactor: *refactor}
		if *evidence != "" {
			info, e := os.Lstat(*evidence)
			guard.Must(e)
			guard.Need(info.Mode().IsRegular() && info.Size() <= 256<<10, "Invalid evidence file")
			data := get(*evidence)
			guard.Need(utf8.ValidString(data), "Invalid evidence encoding")
			strictjson.Validate(data)
			flags.Evidence = json.RawMessage(data)
		}
		var prior Files
		if *base != "" {
			prior = auditFiles(*base)
			if *refactor {
				old := decode[Result](auditRun(prior, nil, false, ""))
				guard.Need(old.OK, "Baseline fails audit")
			}
		}
		raw = Execute(ReadScope(opts.Arg(0), *sources, *planOnly), prior, *strict, *expected, flags)
	})
	if err != nil {
		if *asJSON {
			fmt.Println(encode(obj{"schema": 1, "version": version, "ok": false, "findings": []obj{{"level": "error", "rule": "input", "message": err.Error()}}}))
		}
		guard.Stop("%v", err)
	}
	result := decode[Result](raw)
	if *asJSON {
		fmt.Print(raw)
	} else {
		fmt.Println("Fxtive", version, "· audit · SHA-256", result.Digest)
		if *planOnly {
			for i, stage := range result.Stages {
				fmt.Printf("Vaihe %d · %s\n", i+1, strings.Join(stage, ", "))
			}
			fmt.Println("Vain vaatimusrakenne ja riippuvuudet. Koodia, testejä ja odotusarvoja ei tarkistettu.")
		} else if *sources {
			fmt.Println("Vain lähdekoodi. Vaatimuksia tai testejä ei tarkistettu.")
		}
		for _, m := range result.Modules {
			fmt.Printf("%s · riippuvuuksia %d · haaraluku %d\n", m.File, len(m.Imports), m.MaxBranches)
		}
		for _, r := range result.Requirements {
			fmt.Printf("%s  %s  | testejä %d · syötteitä %d · mutaatiot havaittu %d / läpi %d / vastaava %d\n", r.ID, r.Status, r.Cases, r.Inputs, r.Killed, r.Survived, r.Equivalent)
		}
		for _, v := range result.Findings {
			fmt.Printf("%s %s %s %q:%d %q\n", v.Level, v.Rule, v.ID, v.File, v.Line, v.Message)
		}
		if !*sources && !*planOnly {
			total := 0
			for _, r := range result.Requirements {
				total += r.Inputs
			}
			fmt.Printf("Vaatimuksia %d · vertailusyötteitä %d\n", len(result.Requirements), total)
		}
		if result.OK && !*planOnly {
			fmt.Println("Automaattiset estävät tarkistukset läpäisty. Havainnot:", len(result.Findings))
		}
	}
	guard.Need(result.OK, "Tarkistus ei läpäissyt valittua tasoa")
}
