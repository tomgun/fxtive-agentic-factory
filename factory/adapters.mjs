// Test framework adapters. An adapter knows four things about one kind of test file and nothing
// else: which files are its tests, how one file is started, how its output becomes named results,
// and what the file can be shown to depend on. Isolation of the run, the meaning of a result,
// approval and adequacy are decided elsewhere and are the same for every adapter.
import fs from 'node:fs'
import path from 'node:path'
import { cases, pyCases, closure } from './trace.mjs'

// Outcome of each named test of one file, from TAP. Nested tests are listed by their own name.
export function testResults(out, file) {
  const rows = []
  for (const [, state, name, mark] of out.matchAll(/^\s*(not ok|ok) \d+ - (.*?)(?: # (SKIP|TODO)\b.*)?$/gm))
    rows.push({
      ref: file + '#' + name.replaceAll('\\#', '#').replaceAll('\\\\', '\\'),
      state: state === 'not ok' ? 'fail' : mark ? 'skip' : 'pass',
    })
  return rows
}
export function testSummary(result) {
  const nums = {}
  for (const [, key, n] of result.out.matchAll(/^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$/gm)) nums[key] = Number(n)
  return nums
}
// Loads one file as a module, runs its unittest cases and prints one line for each test. Reading
// the runner's own records does not depend on the text format of any Python version.
const pythonRunner = `
import importlib.util, json, os, sys, unittest
path = sys.argv[1]
sys.path.insert(0, os.getcwd())
sys.path.insert(0, os.path.dirname(os.path.abspath(path)))
spec = importlib.util.spec_from_file_location('fxtive_test_module', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
suite = unittest.defaultTestLoader.loadTestsFromModule(module)
class Result(unittest.TestResult):
    def note(self, test, state):
        print('FXTIVE-RESULT ' + json.dumps({'name': type(test).__name__ + '.' + test._testMethodName, 'state': state}), flush=True)
    def addSuccess(self, test):
        self.note(test, 'pass')
    def addFailure(self, test, err):
        super().addFailure(test, err); self.note(test, 'fail')
    def addError(self, test, err):
        super().addError(test, err); self.note(test, 'fail')
    def addSkip(self, test, reason):
        self.note(test, 'skip')
    def addExpectedFailure(self, test, err):
        self.note(test, 'skip')
    def addUnexpectedSuccess(self, test):
        super().addUnexpectedSuccess(test); self.note(test, 'fail')
result = Result()
suite.run(result)
for test, text in result.failures + result.errors:
    sys.stderr.write(text[-600:])
sys.exit(0 if result.wasSuccessful() else 1)
`
// The interpreter of the person who started Fxtive. The test process itself gets no search path.
export function findPython(env = process.env) {
  for (const dir of String(env.PATH || '').split(path.delimiter).filter(Boolean))
    for (const name of ['python3', 'python']) {
      const file = path.join(dir, name)
      if (fs.existsSync(file)) return file
    }
}
export const adapters = {
  node: {
    key: 'node',
    label: 'Node',
    file: /^[\w][\w./-]*\.(?:[cm]?js|ts)$/,
    cases,
    closure,
    // Read access to the copy only: no writes, no child processes, no network modules without it.
    command: (dir, file) => ({ bin: process.execPath, args: ['--permission', '--allow-fs-read=' + dir, '--test', '--test-isolation=none', '--test-reporter=tap', file] }),
    // Node reports a file without tests as one passing test named after the file. It proves nothing.
    results: (run, file) => testResults(run.out, file).filter((x) => x.ref !== file + '#' + file),
    summary: (run, rows) => (rows.length ? testSummary(run) : { ...testSummary(run), tests: 0, pass: 0 }),
  },
  python: {
    key: 'python',
    label: 'Python',
    file: /^[\w][\w./-]*\.py$/,
    cases: pyCases,
    // What a Python module imports depends on the search path at run time, which is not analysed.
    // The set is left open, so a result holds only for exactly the same content.
    closure: (file, sources, files) => ({ deps: files[file] ? { [file]: files[file] } : {}, open: 'Python-testin riippuvuuksia ei rajata: ' + file }),
    command: (dir, file) => {
      const bin = findPython()
      if (!bin) throw Error('Python-tulkkia ei löydy polusta. Asenna python3 tai poista Python-testit testivalinnasta.')
      return { bin, args: ['-B', '-c', pythonRunner, file] }
    },
    results: (run, file) =>
      [...run.out.matchAll(/^FXTIVE-RESULT (\{.*\})$/gm)].map(([, json]) => {
        const row = JSON.parse(json)
        return { ref: file + '#' + row.name, state: ['pass', 'fail', 'skip'].includes(row.state) ? row.state : 'fail' }
      }),
    summary: (run, rows) => ({ tests: rows.length, pass: rows.filter((x) => x.state === 'pass').length, fail: rows.filter((x) => x.state === 'fail').length, skipped: rows.filter((x) => x.state === 'skip').length, todo: 0, cancelled: 0 }),
  },
}
export const adapterFor = (file) => (file.endsWith('.py') ? adapters.python : adapters.node)
