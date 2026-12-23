"""Small pure functions with scalar outputs, no imports, trusted finite truth table."""
import json
from pathlib import Path
import re
from rooms import require

import sys
CFG = json.loads(sys.modules['__main__'].approved_contract if hasattr(sys.modules['__main__'],'approved_contract')
                 else Path(__file__).with_suffix('.json').read_text())
CODE, CASES, SPEC = [CFG[k] for k in ('code','cases','spec')]
WRITE = [CODE, CASES, SPEC]
READ = WRITE.copy()
for key in WRITE:
    require(re.fullmatch(r'[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*\.[a-z]+',key)
            and CODE.endswith('.ts') and CASES.endswith('.json') and SPEC.endswith('.md'),
            'Use simple relative paths')
ALLOWED_CALLS = CFG['calls']
require(re.fullmatch('[a-zA-Z][a-zA-Z0-9_]*',CFG['function']), 'Bad function name')
DRIVER = 'import {' + CFG['function'] + """ as call} from './subject.ts'
import {readFileSync} from 'node:fs'
const cases = JSON.parse(readFileSync(0,'utf8'))
process.stdout.write(JSON.stringify(cases.map(args => call(...args))))
"""


def key(args):
    return json.dumps(args, allow_nan=False, sort_keys=True)


TABLE = {key(r['args']):r for r in CFG['examples']}
REQUIRED = {key(r) for r in CFG['requiredNew']}
require(len(TABLE)==len(CFG['examples']) and len(REQUIRED)>0 and
        all(key(TABLE[k]['before']) != key(TABLE[k]['after']) for k in REQUIRED),
        'Required inputs must discriminate')


def corpus():
    return [r['args'] for r in TABLE.values()]


def oracle(row, target=True):
    return TABLE[key(row)]['after' if target else 'before']


def validate(base, files, target):
    code, sig = files[CODE], CFG['signature']
    require(sig in code and code.partition(sig)[0] == base[CODE].partition(sig)[0] and
            len(code.splitlines())<=60 and len(code)<3000 and
            not re.search(r'@ts-|<reference|eslint-disable|istanbul ignore|c8 ignore',code,re.I),
            'Signature, size or suppression')
    spec = base[SPEC]
    require(spec.count(CFG['specBefore']) == 1, 'Expected one source requirement')
    require(files[SPEC] == (spec.replace(CFG['specBefore'],CFG['specAfter']) if target else spec),
            'Spec differs')
    old, rows = (json.loads(x[CASES]) for x in (base,files))
    require(type(rows) is list and key(rows[:len(old)])==key(old),'Preserve prior cases')
    inputs = []
    for row in rows:
        require(set(row)=={'args','expected'} and key(row['expected'])==key(oracle(row['args'],target)),
                'Unknown or incorrect case')
        inputs.append(row['args'])
    require(len(set(map(key,inputs)))==len(rows),'Duplicate')
    if target:
        require(REQUIRED.issubset(set(map(key,inputs[len(old):]))),'Missing boundary case')
    return inputs,len(old)
