"""Repeatable local release checks. No real model credentials required."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import os
import re

original = Path.cwd()
os.chdir(Path(__file__).resolve().parents[1])
sys.path.insert(0, str(Path.cwd() / 'quality'))
import gate


root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--browser', action='store_true', help='requires Playwright in capture/')
parser.add_argument('--docker', action='store_true', help='includes isolated Docker integration')
parser.add_argument('--report', type=Path, help='new report path without extension (JSON + HTML)')
options = parser.parse_args()
if options.report:
    options.report = original / options.report
    if any(Path(str(options.report) + ext).exists() for ext in ('.json', '.html')):
        raise SystemExit('Choose a new report name')


def run(*args, capture=False, code=0):
    print('+', *args, flush=True)
    result = subprocess.run(args, cwd=root, stdout=subprocess.PIPE if capture else None)
    if result.returncode != code:
        raise SystemExit(f'Expected {code}, got {result.returncode} for {args}')
    return result.stdout


def check_typescript():
    # A skipped Go fixture must never look like a completed release check.
    bundled = root / 'capture/node_modules/typescript/lib/typescript.js'
    path = Path(os.environ.get('ENG_FIXTURE_TSC') or (bundled if bundled.is_file() else root / 'node_modules/typescript/lib/typescript.js'))
    if not path.is_file() or not path.with_name('tsc.js').is_file():
        raise SystemExit('Run ./dev setup or set ENG_FIXTURE_TSC to TypeScript 5.9.3 lib/typescript.js')
    os.environ['ENG_FIXTURE_TSC'] = str(path.resolve())
    version = run('node', str(path.with_name('tsc.js')), '--version', capture=True)
    if version.strip() != b'Version 5.9.3':
        raise SystemExit('TypeScript 5.9.3 required')


check_typescript()
if run('gofmt', '-l', '.', capture=True).strip():
    raise SystemExit('Run gofmt -l . and format the listed sources')
run('go', 'vet', './...')


def suite(directory):
    p = subprocess.run([sys.executable, '-m', 'unittest', 'discover', '-s', directory],
                       text=True, stderr=subprocess.PIPE)
    print(p.stderr, flush=True)
    count = re.search(r'^Ran (\d+) tests? in ', p.stderr, re.MULTILINE)
    if p.returncode or not count or not p.stderr.rstrip().endswith('OK'):
        raise SystemExit('Missing, failed or skipped Python tests in ' + directory)
    return int(count.group(1))


meta = suite('quality')
rows = gate.load()
gate.validate(rows)
results = gate.baseline()
report = gate.run(rows, results)
print(len(rows), 'requirements;', len(report['mutations']), 'mutants killed')

report['python'] = {'quality': meta, 'checks': suite('checks')}
report['browser'] = options.browser
report['docker'] = options.docker
report['graph'] = json.loads(run('node', 'quality/architecture.mjs', capture=True))

with tempfile.TemporaryDirectory() as temp:
    exe = Path(temp) / 'fxtive'
    app = Path(temp) / 'Pulse'
    run('go', 'build', '-trimpath', '-o', exe, '.')
    run(exe, 'quality-demo', app)
    info = subprocess.check_output([exe, 'commands', app], input=b'{"v":1,"op":"init"}\n')
    if json.loads(info)['result']['history'] is not False:
        raise SystemExit('Unexpected storage dependency')
    report['version'] = subprocess.check_output([exe, 'version'], text=True).split()[3]
    cfg = {'schema': 1, 'audit': 'strict', 'node': ['native-tests.mjs'], 'minTests': 18}
    (app / 'fxtive.tests.json').write_text(json.dumps(cfg))
    cmd = (exe, 'verify', '--node-tests', app)
    green = run(*cmd, capture=True)
    demo = json.loads(green)
    if not demo['ok'] or [s['count'] for s in demo['stages']] != [70, 18]:
        raise SystemExit('Pulse coverage changed')
    if green != run(*cmd, capture=True):
        raise SystemExit('Inconsistent verification reports')
    src = app / 'src/domain/score.ts'
    src.write_text(src.read_text().replace('distance <= 10', 'distance < 10'))
    red = json.loads(run(*cmd, capture=True, code=1))
    if red['ok'] or len(red['stages']) != 2 or any(s['ok'] for s in red['stages']):
        raise SystemExit('Both checks must reject the boundary mutation')
    report['pulse'] = {'inputs': 70, 'tests': 18, 'repeatable': True, 'mutationDetected': True}
    if options.browser:
        run('node', 'capture/factory.mjs', exe)
    else:
        print('SKIP browser (enable --browser)')
if options.docker:
    run(sys.executable, 'checks/integration.py')
else:
    print('SKIP Docker integration (enable --docker)')
if options.report:
    from render import write_report
    write_report(report, options.report)
print('PASS selected checks')
