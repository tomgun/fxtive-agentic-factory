"""Small TS function with append-only JSON examples, no external oracle."""
import json
import re
import sys
from rooms import require
from consistency import unique

cfg = json.loads(sys.modules['__main__'].approved_contract, object_pairs_hook=unique)
CODE, CASES, SPEC = WRITE = [cfg[k] for k in ('code', 'cases', 'spec')]
ALLOWED_CALLS = []
name = cfg['function']
require(re.fullmatch('[a-zA-Z][a-zA-Z0-9_]*', name), 'Invalid function')
DRIVER = 'import {' + name + """ as call} from './subject.ts'
import {readFileSync} from 'node:fs'
process.stdout.write(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(args => call(...args))))
"""

def rows(text):
    data = json.loads(text, object_pairs_hook=unique)
    require(type(data) is list and 1 <= len(data) <= 256, 'Expected 1..256 examples')
    seen = set()
    for row in data:
        require(set(row) == {'args','expected'} and type(row['args']) is list, 'Bad case')
        for v in [*row['args'], row['expected']]:
            require(type(v) in (str, bool) or type(v) is int and abs(v)<2**53, 'Use scalar values')
        key = json.dumps(row['args'])
        require(key not in seen, 'Duplicate input')
        seen.add(key)
    return data

def evaluate(base, files, target):
    code = files[CODE]
    sig = base[CODE].partition('{')[0]
    require('{' in base[CODE] and sig.startswith('export function '+name+'(')
            and code.startswith(sig+'{') and len(code)<3000 and not re.search(
            r'@ts-|<reference|eslint-disable|istanbul ignore|c8 ignore', code, re.I), 'Signature or suppression')
    old, cases = rows(base[CASES]), rows(files[CASES])
    if target:
        require(len(cases)>len(old) and json.dumps(cases[:len(old)],sort_keys=True)==json.dumps(old,sort_keys=True),
                'Keep prior examples and append a regression')
        require(files[SPEC].strip() and files[SPEC].strip()!=base[SPEC].strip(), 'Update documentation')
    print(json.dumps(dict(rows=[c['args'] for c in cases], expected=[c['expected'] for c in cases],
                          driver=DRIVER, old=len(old), report={'mode':'off'})))
