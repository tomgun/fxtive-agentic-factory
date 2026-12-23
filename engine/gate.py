"""Trusted oracle container. Receives JSON only. Never executes project code."""
import json
import sys
import rooms
import consistency as trace

doc=json.load(sys.stdin,object_pairs_hook=trace.unique)
mode=doc['profile']
if mode=='light':
    approved_contract=doc['contract']
    import light
    base=doc['base']
    changes=doc['changes'] or {}
    trace.require(not changes or set(changes)==set(light.WRITE),'Write scope')
    cfg=base.get('.engineering/consistency.json')
    trace.require(cfg is None or trace.decode(cfg) is None,'Use contract for enabled requirements')
    light.evaluate(base,base|changes,bool(changes))
    sys.exit(0)
if mode=='contract':
    approved_contract=doc["contract"]
    import contract as p
else:
    p=rooms
    if mode=='adopt':
        p.under('engineering-pilot')
base=doc['base']
changes=doc['changes'] or {}
target=bool(changes)
if target:
    trace.require(set(changes)==set(p.WRITE),'Write scope')
files=base|changes
inputs,n=p.validate(base,files,target)
config=base.get(trace.paths(p)[0])
cfg=trace.decode(config) if config is not None else None
report,examples,artifacts=trace.assess(p,files,cfg,target,
                None if target or doc.get('generate') else base) if cfg else ({},[],{})
corpus=p.corpus()
rows=inputs+corpus
expected=[p.oracle(row,target) for row in rows]
if target and not any(p.oracle(row,False)!=p.oracle(row,True) for row in inputs[n:]):
    raise ValueError('No distinguishing cases')
print(json.dumps(dict(rows=rows,expected=expected,driver=p.DRIVER,outputs=artifacts,
    examples=examples,report=report,extra=len(corpus),calls=p.ALLOWED_CALLS,old=n,
    previous=[p.oracle(row,False) for row in inputs[n:]]),allow_nan=False))
