"""Optional project traceability. Read policy from the approved Git tree only."""
import hashlib
import json
from pathlib import Path
import re
import subprocess as sp
import sys


def canonical(obj):
    return json.dumps(obj,sort_keys=True,allow_nan=False,ensure_ascii=True,separators=(',',':'))


def unique(pairs):
    if len(dict(pairs))!=len(pairs):
        raise ValueError('Duplicate JSON key')
    return dict(pairs)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def paths(profile):
    prefix=profile.CODE.removesuffix('src/domain/join.ts') if hasattr(profile,'under') else ''
    return tuple(prefix+p for p in ('.engineering/consistency.json',
                 'tests/requirements.generated.test.mjs','docs/requirements.generated.md'))


def read(repo,sha,key):
    entry=sp.check_output(['git','-C',repo,'ls-tree',sha,'--',key],timeout=10).decode()
    if not entry:
        return None
    require(entry.startswith('100644 blob ') and entry.split('\t',1)[1]==key+'\n',
            'Expected regular file '+key)
    obj=entry.split()[2]
    require(int(sp.check_output(['git','-C',repo,'cat-file','-s',obj],timeout=10))<=100000,
            'Oversized file '+key)
    return sp.check_output(['git','-C',repo,'cat-file','blob',obj],timeout=10).decode()


def load(profile,repo,sha):
    key,_,_=paths(profile)
    raw=read(repo,sha,key)
    if raw is None:
        return None
    return decode(raw)


def decode(raw):
    cfg=json.loads(raw,object_pairs_hook=unique)
    require(type(cfg) is dict and type(cfg.get('version')) is int and cfg['version']==1 and
            set(cfg)<= {'version','mode','requirements'} and cfg.get('mode') in ('off','warn','enforce'),
            'Invalid consistency settings')
    if cfg['mode']=='off':
        return None
    rules=cfg.get('requirements')
    require(type(rules) is list and 1<=len(rules)<=64,'Missing requirements')
    return cfg


def records(profile,files,cfg,target):
    lines=files[profile.SPEC].splitlines()
    result=[]
    seen_ids,seen_inputs,covered=set(),set(),set()
    is_room=hasattr(profile,'under')
    for rule in cfg['requirements']:
        keys={'id','inputs'} | ({'prefix','resultIndex'} if is_room else set())
        require(type(rule) is dict and set(rule)==keys,'Bad requirement fields')
        rid=rule['id']
        require(type(rid) is str and re.fullmatch('[A-Z][A-Z0-9-]{1,48}',rid)
                and rid not in seen_ids,'Invalid or repeated requirement ID')
        seen_ids.add(rid)
        require(type(rule['inputs']) is list and rule['inputs'],rid+' has no tests')
        if is_room:
            prefix=rule['prefix']
            require(isinstance(prefix,str) and prefix.strip(),rid+' empty prefix')
            hits=[line for line in lines if line.startswith(prefix)]
            require(len(hits)==1,rid+' missing or ambiguous spec line')
            sentence=hits[0]
            idx=rule['resultIndex']
            outputs=re.findall(r'`([a-z]+)`',sentence)
            require(type(idx) is int and 0<=idx<len(outputs),rid+' missing spec output')
            require((sentence,idx) not in covered,rid+' overlapping mapping')
            covered.add((sentence,idx))
        else:
            sentence=profile.CFG['specAfter' if target else 'specBefore']
            require(lines.count(sentence)==1,rid+' expected exactly one matching statement')
        for n,row in enumerate(rule['inputs'],1):
            require(len(result)<128 and canonical(row) not in seen_inputs,rid+' repeated or excess input')
            seen_inputs.add(canonical(row))
            if is_room:
                require(type(row) is dict and set(row)=={'capacity','players','locked','player'}
                        and type(row['capacity']) is int and 1<=row['capacity']<=64
                        and type(row['players']) is list and len(row['players'])<=row['capacity']
                        and type(row['locked']) is bool
                        and all(type(v) is str and 0<len(v)<=40 for v in [row['player'],*row['players']])
                        and len(set(row['players']))==len(row['players']),rid+' invalid input')
                expected=outputs[idx]
                require(expected==profile.oracle(row,target),rid+' spec disagrees with trusted behavior')
            else:
                require(type(row) is list and profile.key(row) in profile.TABLE,rid+' unknown case')
                expected=profile.oracle(row,target)
            result.append(dict(id=f'{rid}.{n}',rule=sentence,input=row,expected=expected))
    if is_room:
        for line in lines:
            if re.match(r'^\d+\. ',line):
                literals=re.findall(r'`([a-z]+)`',line)
                require(literals and all((line,i) in covered for i in range(len(literals))),
                        'Unmapped numbered rule: '+line[:80])
    else:
        require(profile.REQUIRED <= {profile.key(row['input']) for row in result},
                'Missing required boundary examples')
    return result


def generate(profile,rows):
    _,test,doc=paths(profile)
    room=hasattr(profile,'under')
    name='decide' if room else profile.CFG['function']
    code=profile.CODE.removeprefix('engineering-pilot/') if room else profile.CODE
    spec=profile.SPEC.removeprefix('engineering-pilot/') if room else profile.SPEC
    js=["// Generated by engineering-template. Do not edit.",
        "import { test } from 'node:test'", "import assert from 'node:assert/strict'",
        f"import {{ {name} as subject }} from '../{code}'",'']
    md=['# Vaatimukset ja hyväksymistestit','',
        'Automaattisesti tuotettu. Päivitä lähdemäärittely ja tarkista esimerkit.','',
        f'[Speksi](../{spec}) · [Toteutus](../{code}) · [Testit](../tests/requirements.generated.test.mjs)','']
    for row in rows:
        key,rule,data,out=(row[k] for k in ('id','rule','input','expected'))
        js.append(f"test('{key}', () => {{")
        if room:
            state={k:v for k,v in data.items() if k!='player'}
            js.extend(['  const room = '+canonical(state),'  Object.freeze(room.players)',
                       '  const value = subject(Object.freeze(room), '+canonical(data['player'])+')'])
        else:
            js.append('  const value = subject(...JSON.parse('+canonical(canonical(data))+'))')
        js.extend(['  assert.deepStrictEqual(value, '+canonical(out)+')','})',''])
        md.extend(['## '+key,'',rule,'','Syöte ja odotettu tulos','','```json',
                   canonical({'input':data,'expected':out}),'```',''])
    outputs={test:'\n'.join(js),doc:'\n'.join(md)}
    require(all(len(s.encode())<=100000 for s in outputs.values()),'Generated output too large')
    return outputs


def assess(profile,files,cfg,target,actual=None):
    """actual=None generates only. Existing files are always compared when verifying."""
    if cfg is None:
        return {},[],{}
    try:
        rows=records(profile,files,cfg,target)
        outputs=generate(profile,rows)
        stats=dict(mode=cfg['mode'],requirements=len(cfg['requirements']),examples=len(rows),
                   digest=hashlib.sha256(canonical(rows).encode()).hexdigest())
        if actual is not None:
            drift=[p for p,v in outputs.items() if actual.get(p)!=v]
            require(not drift,'Stale or missing: '+', '.join(drift))
        return stats,rows,outputs
    except ValueError as exc:
        if cfg['mode']=='enforce':
            raise
        print('Consistency warning:',ascii(str(exc)),file=sys.stderr)
        return dict(mode='warn',warning=str(exc)),[],{}


def committed(profile,repo,sha):
    return {p:read(repo,sha,p) for p in paths(profile)[1:]}


def verify(profile,repo,base_sha,base,files,target,image,commit=None):
    import sandbox
    cfg=load(profile,repo,base_sha)
    actual=committed(profile,repo,commit) if cfg and commit else None
    report,rows,outputs=assess(profile,files,cfg,target,actual)
    stats=sandbox.verify(profile,base,files,target,image,examples=rows,advisory=bool(cfg and cfg["mode"]=="warn"))
    if cfg:
        if 'requirement_warning' in stats:
            report['warning']=stats.pop('requirement_warning')
            print(report['warning'],file=sys.stderr)
        stats['consistency']=report
    return stats,outputs
