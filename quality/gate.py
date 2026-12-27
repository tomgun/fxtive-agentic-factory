"""Trace actual named test outcomes. Run curated one-change mutants on private copies."""
from collections import Counter
import hashlib
import os
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / 'quality/requirements.json'
EVENTS = ROOT / 'quality/events.mjs'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def distinct(pairs):
    require(len(pairs) == len(dict(pairs)), 'Duplicate JSON key')
    return dict(pairs)


def load():
    data = json.loads(REGISTRY.read_text(), object_pairs_hook=distinct)
    require(data['schema'] == 1 and data['requirements'], 'Missing registry')
    return data['requirements']


def validate(rows):
    seen = set()
    for r in rows:
        key = r['id']
        require(re.fullmatch('FX-[A-Z]+-[0-9]{2}', key) and key not in seen, key)
        seen.add(key)
        require(r['must'].strip() and r['files'] and r['tests'], key + ': empty requirement')
        for field in ('files', 'tests'):
            require(len(set(r[field])) == len(r[field]), key + ': duplicate ' + field)
        for f in r['files']:
            src = ROOT / f
            require(src.is_file() and src.resolve().is_relative_to(ROOT) and not Path(f).is_absolute()
                    and '..' not in Path(f).parts, 'Missing source ' + f)
        for ref in r['tests']:
            suite, name = ref.split('#')
            require(name and (suite.startswith('local/fxtive') or
                    (suite.endswith('.mjs') and (ROOT / suite).is_file()
                     and (ROOT / suite).resolve().is_relative_to(ROOT))), 'Invalid test ' + ref)
        require(r['mutations'], key + ': missing mutation')
        for m in r['mutations']:
            mid = m['id']
            require(re.fullmatch('M-[A-Z]+', mid) and mid not in seen, mid)
            seen.add(mid)
            require(m['file'] in r['files'] and m['test'] in r['tests'], mid + ': unlinked')
            source = (ROOT / m['file']).read_text()
            require(m['before'] and m['before'] != m['after'] and source.count(m['before']) == 1,
                    mid + ': expected one distinct mutation site')


def command(args, cwd=ROOT, timeout=90, env=None):
    return subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=timeout, env=env)


def events(output, go=False, root=ROOT):
    for line in output.splitlines():
        obj = json.loads(line)
        if go:
            if obj.get('Test') and obj['Action'] in ('pass', 'fail', 'skip'):
                yield obj['Package'] + '#' + obj['Test'], obj['Action'], ''
        else:
            name = Path(obj['file']).relative_to(root).as_posix() + '#' + obj['name']
            yield name, obj['state'], obj.get('code')


def evidence(rows, results):
    passed = Counter(ref for ref, state, _ in results if state == 'pass')
    for r in rows:
        for ref in r['tests']:
            require(passed[ref] == 1, r['id'] + ': expected exactly one passing test: ' + ref)


def baseline():
    results = []
    for go, args in [
        (True, ['go', 'test', '-json', '-count=1', './...']),
        (False, ['node', '--test', '--test-reporter=' + str(EVENTS),
                 *sorted((ROOT / 'factory/tests').glob('*.mjs')), ROOT / 'quality/architecture.test.mjs']),
    ]:
        print('Running', args[0], 'baseline', flush=True)
        p = command(args, timeout=600)
        require(p.returncode == 0, 'Failed baseline: ' + p.stdout + p.stderr)
        records = list(events(p.stdout, go))
        require(records and all(state == 'pass' for _, state, _ in records),
                'Unexpected test state: ' + str([x for x in records if x[1] != 'pass']))
        print(args[0], len(records), 'passed', flush=True)
        results.extend(records)
    return results


def classify(status, records, test, go):
    if status == 0 and [(ref, state) for ref, state, _ in records] == [(test, 'pass')]:
        return 'survived'
    if status == 1 and len(records) == 1:
        ref, state, code = records[0]
        if ref == test and state == 'fail' and (go or code == 'ERR_ASSERTION'):
            return 'killed'
    return 'invalid'


def mutate(m):
    suite, name = m['test'].split('#')
    src = ROOT / m['file']
    changed = src.read_text().replace(m['before'], m['after'], 1)
    go = src.suffix == '.go'
    with tempfile.TemporaryDirectory(prefix='fx-mut-') as tmp:
        base = Path(tmp).resolve()
        if go:
            target = base / src.name
            target.write_text(changed)
            overlay = base / 'overlay.json'
            overlay.write_text(json.dumps({'Replace': {str(src): str(target)}}))
            # The package test invokes go list. It must see the same overlay.
            env = dict(os.environ, GOFLAGS='-overlay=' + str(overlay))
            p = command(['go', 'test', '-json', '-count=1', '-run',
                         '^' + re.escape(name) + '$', suite], env=env)
            if 'panic:' in p.stdout or (m['id'] == 'M-NETWORK' and
                                       'Review imports for local/fxtive/cmd/eng-check' not in p.stdout):
                return 'invalid'
        else:
            shutil.copytree(ROOT / 'factory', base / 'factory')
            # Contract tests read the published schemas, examples and fixtures.
            shutil.copytree(ROOT / 'contract', base / 'contract')
            shutil.copyfile(ROOT / 'dev', base / 'dev')
            # Same controller markers as the original for project exclusion tests.
            (base / 'control').mkdir()
            (base / 'control/guest.py').touch()
            (base / 'vm.go').touch()
            if suite.startswith('quality/'):
                for f in ('quality/architecture.mjs', suite, 'internal/audit/ts/typescript.js.gz'):
                    (base / f).parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(ROOT / f, base / f)
            (base / m['file']).write_text(changed)
            p = command(['node', '--test', '--test-reporter=' + str(EVENTS),
                         '--test-name-pattern=^' + re.escape(name) + '$', suite], cwd=base)
        records = list(events(p.stdout, go, base))
        state = classify(p.returncode, records, m['test'], go)
        if state == 'invalid':
            print(p.stdout[-1200:], p.stderr[-500:])
        return state


def run(rows, results):
    validate(rows)
    evidence(rows, results)
    coverage(rows, results)
    mutants = {}
    for row in rows:
        for m in row['mutations']:
            try:
                state = mutate(m)
            except subprocess.TimeoutExpired:
                state = 'timeout'
            mutants[m['id']] = state
            print(m['id'], state, flush=True)
    require(mutants and set(mutants.values()) == {'killed'}, 'Mutation gate failed ' + str(mutants))
    sources = {f for r in rows for f in r['files']}
    sources.update(ref.split('#')[0] for r in rows for ref in r['tests'] if '.mjs#' in ref)
    sources.update(p.relative_to(ROOT).as_posix() for p in ROOT.rglob('*.go') if 'node_modules' not in p.parts)
    sources.update(['quality/requirements.json', 'quality/gate.py', 'quality/events.mjs',
                    'quality/test_gate.py', 'quality/render.py', 'release/check.py', 'capture/factory.mjs'])
    return {'schema': 1, 'requirements': rows, 'mutations': mutants,
            'tests': sorted(ref for ref, state, _ in results if state == 'pass'),
            'sha256': {f: hashlib.sha256((ROOT / f).read_bytes()).hexdigest() for f in sorted(sources)}}


def coverage(rows, results):
    declared = {test for r in rows for test in r['tests']}
    bound = {f for r in rows for f in r['files']}
    modules = {p.relative_to(ROOT).as_posix() for p in (ROOT / 'factory').rglob('*')
               if p.suffix in ('.mjs', '.js') and 'tests' not in p.relative_to(ROOT).parts}
    missing = (modules | {'dev'}) - bound
    require(not missing, 'Unlinked implementation: ' + str(sorted(missing)))
    missing = {ref for ref, _, _ in results if ref.startswith(('factory/', 'quality/'))} - declared
    require(not missing, 'Unlinked test: ' + str(sorted(missing)))
