package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"unicode/utf8"
)

// A goal is a local operator decision. Never read goals from agent output or the remote tree.
type pulseGoal struct {
	ID     string    `json:"id"`
	Must   string    `json:"must"`
	Ranges [][]int64 `json:"ranges"`
}

func parseGoal(raw string) pulseGoal {
	need(len(raw) <= 8192 && utf8.ValidString(raw), "Tavoite enintään 8192 UTF-8 tavua")
	uniqueJSON(raw)
	fields := decode[map[string]json.RawMessage](raw)
	need(len(fields) == 3 && fields["id"] != nil && fields["must"] != nil && fields["ranges"] != nil, "Anna id, must ja ranges")
	g := decode[pulseGoal](raw)
	need(match("^[A-Z][A-Z0-9-]{1,63}$", g.ID) && len(g.Must) <= 1000 && strings.TrimSpace(g.Must) != "" && !match("[[:cntrl:]\\x{202a}-\\x{202e}\\x{2066}-\\x{2069}]", g.Must), "Tarkista tunnus ja vaatimusteksti")
	need(!strings.Contains(string(fields["ranges"]), "null"), "Tyhjää arvoa ei sallita")
	next := int64(0)
	for _, r := range g.Ranges {
		need(len(r) == 3 && r[0] == next && r[1] >= next && r[1] <= 50 && r[2] >= 0 && r[2] < 1<<53, "Virheellinen pisteväli kohdassa %d", next)
		next = r[1] + 1
	}
	need(next == 51, "Tavoitteen on katettava 0–50")
	return g
}
func (g pulseGoal) docLine() string { return "[" + g.ID + "] " + g.Must }
func (g pulseGoal) verify(outputs, rows []json.RawMessage, doc string) {
	values := scoreValues(outputs)
	seen := map[string]bool{}
	for _, v := range rows {
		seen[string(v)] = true
	}
	for _, r := range g.Ranges {
		for i := r[0]; i <= r[1]; i++ {
			need(values[i] == r[2], "%s: etäisyys %d, odotettu %d, saatu %d", g.ID, i, r[2], values[i])
		}
		for _, x := range r[:2] {
			need(seen[fmt.Sprintf("[%d]", x)], "%s: rajatesti %d puuttuu", g.ID, x)
		}
	}
	count := 0
	for _, line := range strings.Split(doc, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "["+g.ID+"]") {
			need(strings.TrimSpace(line) == g.docLine(), "%s: ristiriitainen ohjerivi", g.ID)
			count++
		}
	}
	need(count == 1, "%s: ohjerivi puuttuu tai toistuu", g.ID)
}
func exampleGoal() pulseGoal {
	return decode[struct{ Requirements []pulseGoal }](asset("engine/quality-demo/requirements.json")).Requirements[0]
}
func goalCommand(arg string) {
	if arg == "example" {
		fmt.Println(encode(exampleGoal()))
		return
	}
	cfg := load()
	need(cfg.isPulse(), "Valitse ensin game-profiili")
	if arg == "" {
		fmt.Println("Pulse:", cfg.Goal)
		return
	}
	next := cfg
	if arg == "off" {
		next.Goal = ""
	} else {
		next.Goal = encode(parseGoal(get(arg)))
	}
	fmt.Printf("Projekti %s · nykyinen %q · uusi %q\n", cfg.Repo, cfg.Goal, next.Goal)
	if ask("Tallenna paikallinen tavoite? Se välitetään tuleviin toteutuspyyntöihin. (kyllä/ei)", "ei") != "kyllä" {
		return
	}
	need(cfg == load(), "Asetukset muuttuivat")
	replace(path(state(), "project.json"), encode(next))
	fmt.Println("Päivitetty. Käynnistä jono uudelleen ja pyydä uusi plan.")
}
