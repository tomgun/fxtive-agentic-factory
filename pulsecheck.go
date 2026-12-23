package main

import (
	"encoding/json"
	"fmt"
	"strings"
)

func pulseRows() []json.RawMessage {
	rows := make([]json.RawMessage, 51)
	for i := range rows {
		rows[i] = json.RawMessage(fmt.Sprintf("[%d]", i))
	}
	return rows
}

func scoreValues(raw []json.RawMessage) []int64 {
	need(len(raw) == 51, "Pulse: tuloksia puuttuu")
	values := make([]int64, 51)
	for i, v := range raw {
		need(string(v) != "null" && json.Unmarshal(v, &values[i]) == nil && values[i] >= 0 && values[i] < 1<<53, "Pulse: virheellinen pistemäärä etäisyydellä %d", i)
	}
	return values
}

// Derive required witnesses from observable changes, independently of the model's examples.
// A witness proves what changed. It cannot certify the intended score.
func pulseBoundaries(before, after []json.RawMessage, tests []json.RawMessage) int {
	old, now := scoreValues(before), scoreValues(after)
	seen := map[int]bool{}
	for _, row := range tests {
		var a []int
		need(json.Unmarshal(row, &a) == nil && len(a) == 1 && a[0] >= 0 && a[0] <= 50 && string(row) == "["+fmt.Sprint(a[0])+"]", "Pulse: testin syötteen tulee olla yksi kokonaisluku 0–50")
		seen[a[0]] = true
	}
	required := map[int]bool{}
	for i := range old {
		if old[i] == now[i] {
			continue
		}
		for _, j := range []int{i - 1, i + 1} {
			if j < 0 || j >= len(old) {
				required[i] = true
				continue
			}
			if old[j] != old[i] || now[j] != now[i] {
				required[i] = true
				required[j] = true
			}
		}
	}
	need(len(required) > 0, "Pulse: pisteytys ei muuttunut välillä 0–50")
	var missing []string
	for i := range old {
		if required[i] && !seen[i] {
			missing = append(missing, fmt.Sprint(i))
		}
	}
	need(len(missing) == 0, "Pulse: rajatestit puuttuvat etäisyyksiltä %s", strings.Join(missing, ", "))
	return len(required)
}
