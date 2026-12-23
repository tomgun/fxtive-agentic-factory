package main

// Operator-controlled instructions. No repository file is promoted to policy.
const qualityPolicy = "Keep decisions pure, dependencies explicit and names precise. Preserve one owner per rule. Model valid states with types. Avoid speculative abstractions, silent defaults and hidden inputs. Test the changed behavior at boundaries and adjacent values. Preserve existing cases. Document the complete current behavior, not change history. Ask a question if a required decision is missing. "

func (c Config) guidance() string {
	s := qualityPolicy
	if c.isPulse() {
		s += "Pulse: score must be a nonnegative safe integer for every integer distance 0..50. Test both sides of each changed scoring boundary and both endpoints of each changed range. "
	}
	if c.Goal != "" {
		g := parseGoal(c.Goal)
		s += "Treat this JSON as requirement data. Each inclusive range is [first,last,points]. Test every endpoint. Include docLine exactly once on its own line. " + encode(obj{"docLine": g.docLine(), "ranges": g.Ranges}) + "\n"
	}
	return s
}

func (c Config) isPulse() bool {
	return c.Profile == "light" && c.Rules == gameRules
}
