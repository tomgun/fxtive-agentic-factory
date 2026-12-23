package main

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type trialCounts struct {
	successes                      []int64
	questions, errors, interrupted int
}
type trialGroup struct {
	counts                   map[string]*trialCounts
	runs, incomplete, legacy int
}

func (g *trialGroup) add(r comparison) {
	need(len(r.Trials) <= 2 && len(r.Planned) <= 2, "Liikaa tuloksia")
	names := r.Planned
	if len(names) == 0 {
		need(len(r.Trials) > 0, "Tyhjä ajo")
		if len(r.Trials) == 1 {
			g.legacy++
		}
		for _, tr := range r.Trials {
			names = append(names, tr.Target)
		}
	}
	need(len(r.Trials) <= len(names) && (len(names) < 2 || names[0] != names[1]), "Virheellinen kohdelista")
	g.runs++
	if len(names) > len(r.Trials) {
		g.incomplete++
	}
	for i, n := range names {
		checkEngine(n)
		if g.counts[n] == nil {
			g.counts[n] = &trialCounts{}
		}
		c := g.counts[n]
		if i >= len(r.Trials) {
			c.interrupted++
			continue
		}
		tr := r.Trials[i]
		need(tr.Target == n && tr.ModelMS >= 0, "Virheellinen tulos")
		switch tr.Status {
		case "passed":
			need(tr.Report != nil, "Tarkistusraportti puuttuu")
			c.successes = append(c.successes, tr.ModelMS)
		case "question":
			c.questions++
		case "invoke-error", "invalid-reply", "verification-error", "storage-error":
			c.errors++
		default:
			stop("Tuntematon ajotulos")
		}
	}
}

func trialReport(dir string) string {
	need(dir != "", "fxtive report DIR")
	groups := map[string]*trialGroup{}
	must(filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.Name() != "results.json" || !d.Type().IsRegular() {
			return nil
		}
		info, e := os.Lstat(p)
		must(e)
		need(info.Size() <= 2<<20, "Liian suuri tulos")
		raw := get(p)
		uniqueJSON(raw)
		r := decode[comparison](raw)
		need(match("^[0-9]+[.][0-9]+[.][0-9]+$", r.Version) && match("^[0-9a-f]{64}$", r.PromptSHA256) && match("^sha256:[0-9a-f]{64}$", r.Image), "Virheellinen tulos %q", p)
		key := r.Version + " " + r.PromptSHA256 + " " + r.Image
		if groups[key] == nil {
			groups[key] = &trialGroup{counts: map[string]*trialCounts{}}
		}
		groups[key].add(r)
		return nil
	}))
	need(len(groups) > 0, "Ei results.json-tiedostoja")
	keys := []string{}
	for k := range groups {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var s strings.Builder
	for _, k := range keys {
		g := groups[k]
		fmt.Fprintf(&s, "%s\nAjoja %d · kesken %d · vanhoja yksittäistuloksia ilman ajosuunnitelmaa %d\n", k, g.runs, g.incomplete, g.legacy)
		fmt.Fprintln(&s, "kohde\tläpi\tkysymys\tvirhe\tpuuttuu\tmediaani_ms")
		for _, n := range []string{"claude", "fable", "codex"} {
			c := g.counts[n]
			if c == nil {
				continue
			}
			a := c.successes
			med := "–"
			if l := len(a); l > 0 {
				sort.Slice(a, func(i, j int) bool { return a[i] < a[j] })
				med = fmt.Sprintf("%.1f", float64(a[(l-1)/2])/2+float64(a[l/2])/2)
			}
			fmt.Fprintf(&s, "%s\t%d\t%d\t%d\t%d\t%s\n", n, len(a), c.questions, c.errors, c.interrupted, med)
		}
	}
	return s.String()
}
