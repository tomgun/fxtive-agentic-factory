package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestPolicyReachesModel(t *testing.T) {
	for _, a := range []string{"issue", "quick", "draft"} {
		w, _ := quickFixture(t)
		seen := false
		gen := w.generate
		w.generate = func(p string) string {
			seen = true
			if strings.Count(p, qualityPolicy) != 1 {
				t.Fatal(a)
			}
			if a == "issue" {
				return asset("engine/answer.json")
			}
			return gen(p)
		}
		if a == "issue" {
			w.cycle()
		} else {
			w.session(a, "change", func(string) bool { return false })
		}
		if !seen {
			t.Fatal(a)
		}
	}
	cfg := Config{Profile: "light", Rules: gameRules}
	if !strings.Contains(cfg.payload(tree("engine/game"), "task"), "0..50") {
		t.Fatal()
	}
}
func TestPulseWitnesses(t *testing.T) {
	before := make([]json.RawMessage, 51)
	for i := range before {
		before[i] = json.RawMessage("0")
	}
	for _, p := range [][2]int{{0, 0}, {11, 20}, {50, 50}, {0, 50}, {1, 49}} {
		after := append([]json.RawMessage{}, before...)
		for i := p[0]; i <= p[1]; i++ {
			after[i] = json.RawMessage("50")
		}
		if pulseBoundaries(before, after, pulseRows()) < 2 {
			t.Fatal()
		}
		rows := pulseRows()
		fails(t, func() { pulseBoundaries(before, after, append(rows[:p[0]], rows[p[0]+1:]...)) })
	}
	for _, v := range []string{"null", "-1", "1.5", "9007199254740992"} {
		before[0] = json.RawMessage(v)
		fails(t, func() { scoreValues(before) })
	}
}
