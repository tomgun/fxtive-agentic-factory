package main

import "local/fxtive/internal/audit"

type auditResult = audit.Result
type auditOptions = audit.Options

func auditCLI(args []string)                   { audit.CLI(args) }
func auditFiles(dir string) Files              { return readScope(dir, false) }
func readScope(dir string, sources bool) Files { return audit.ReadScope(dir, sources, false) }
func auditRun(files, base Files, strict bool, expected string) string {
	return executeAudit(files, base, strict, expected, auditOptions{})
}
func executeAudit(files, base Files, strict bool, expected string, opts auditOptions) string {
	return audit.Execute(files, base, strict, expected, opts)
}
