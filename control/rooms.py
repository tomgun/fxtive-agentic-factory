"""Trusted, task-specific contract. Never import code from the target repository."""
import itertools
import json
import re

CODE = 'src/domain/join.ts'
CASES = 'tests/rooms.json'
SPEC = 'docs/specs/rooms.md'
ALLOWED_CALLS = ['room.players.includes']
READ = [CODE, CASES, SPEC, 'AGENTS.md']
WRITE = [CODE, CASES, SPEC]
# Each candidate sees inputs, never the trusted expected outputs.
DRIVER = """
import {decide} from './subject.ts'
import {readFileSync} from 'node:fs'
const cases = JSON.parse(readFileSync(0,'utf8'))
function run({player,...room}) {
  Object.freeze(room.players)
  return decide(Object.freeze(room),player)
}
process.stdout.write(JSON.stringify(cases.map(run)))
"""


def require(ok, message):
    if not ok:
        raise ValueError(message)


def oracle(row, target=True):
    if row['player'] in row['players']:
        return 'resume' if target else 'duplicate'
    if row['locked']:
        return 'locked'
    return 'full' if len(row['players']) == row['capacity'] else 'join'


def corpus():
    rows = []
    for capacity in range(1, 65):
        for size in sorted({0, 1, capacity // 2, capacity - 1, capacity}):
            players = [f'p{i}' for i in range(size)]
            for locked, player in itertools.product((False, True), ('p0', f'p{size-1}', 'P0', 'other')):
                rows.append(dict(capacity=capacity, players=players, locked=locked, player=player))
    return rows


def validate(base, files, target):
    code = files[CODE]
    signature = 'export function decide(room: Room, player: string): Decision {'
    require(signature in code and code.partition(signature)[0] == base[CODE].partition(signature)[0],
            'Preserve the public contract')
    require(len(code.splitlines()) <= 45 and len(code) < 1600 and
            not re.search(r'@ts-|<reference|eslint-disable|istanbul ignore|c8 ignore', code, re.I),
            'Size or suppression rule')
    spec = base[SPEC].replace('`duplicate`', '`resume`') if target else base[SPEC]
    require(files[SPEC] == spec and (not target or spec != base[SPEC]), 'Unexpected spec change')
    old, rows = (json.loads(x[CASES]) for x in (base, files))
    require(type(rows) is list and len(rows) <= 64 and rows[:len(old)] == old, 'Preserve cases')
    seen, groups, inputs = set(), set(), []
    for index, row in enumerate(rows):
        require(type(row) is dict and set(row) == {'capacity','player','players','locked','expected'},
                'Bad case fields')
        cap, ids = row['capacity'], row['players']
        require(type(cap) is int and 1 <= cap <= 64 and type(row['locked']) is bool and
                type(ids) is list and len(ids) <= cap and
                all(type(s) is str and 0 < len(s) <= 40 for s in [*ids,row['player']]) and
                len(set(ids)) == len(ids), 'Bad case inputs')
        require(row['expected'] == oracle(row, target), f'Wrong expectation at {index}')
        key = (cap, tuple(sorted(ids)), row['locked'], row['player'])
        require(key not in seen, 'Redundant case')
        seen.add(key)
        if index >= len(old) and oracle(row) != oracle(row, False):
            groups.add('locked' if row['locked'] else 'full' if len(ids) == cap else 'free')
        inputs.append({k:v for k,v in row.items() if k != 'expected'})
    if target:
        require(groups == {'locked','full','free'}, 'New tests must kill duplicate in all three states')
    return inputs, len(old)

def under(prefix):
    global READ, WRITE, CODE, CASES, SPEC
    CODE, CASES, SPEC = [prefix + '/' + p for p in WRITE]
    WRITE = [CODE, CASES, SPEC]
    READ = WRITE + [prefix + '/AGENTS.md']
