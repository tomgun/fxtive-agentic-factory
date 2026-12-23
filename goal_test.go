package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestGoal(t *testing.T) {
	raw := encode(exampleGoal())
	goal := parseGoal(raw)
	rows := pulseRows()
	actual := make([]json.RawMessage, 51)
	for i := range actual {
		v := "0"
		if i <= 10 {
			v = "100"
		} else if i <= 20 {
			v = "50"
		}
		actual[i] = json.RawMessage(v)
	}
	goal.verify(actual, rows, goal.docLine())
	for _, doc := range []string{"", goal.docLine() + "\n" + goal.docLine(), goal.docLine() + "\n[PULSE-01] other"} {
		fails(t, func() { goal.verify(actual, rows, doc) })
	}
	fails(t, func() { goal.verify(actual, rows[1:], goal.docLine()) })
	actual[11] = json.RawMessage("0")
	fails(t, func() { goal.verify(actual, rows, goal.docLine()) })
	for _, s := range []string{strings.Replace(raw, "11,20", "12,20", 1), strings.Replace(raw, "21,50", "20,50", 1), strings.Replace(raw, "[0,", "[null,", 1), strings.Replace(raw, "21,50", "21,49", 1), raw + "{}"} {
		fails(t, func() { parseGoal(s) })
	}
	cfg := Config{Profile: "light", Rules: gameRules}
	old := cfg.command(Issue{Number: 1})
	cfg.Goal = raw
	if old == cfg.command(Issue{Number: 1}) || !strings.Contains(cfg.guidance(), goal.docLine()) {
		t.Fatal()
	}
}
