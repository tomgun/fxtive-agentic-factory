"""Operator-run GitHub queue. No webhook, hosted runner or deployment credentials."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import time
from types import SimpleNamespace
import bridge
import github
import pilot
import sandbox


def digest(obj):
    return hashlib.sha256(pilot.dump(obj).encode()).hexdigest()


def inspect_job(args,number,engine):
    path = github.project(args.repo)
    github.disabled(path)
    sha = pilot.git(args.project,'rev-parse','HEAD').strip()
    if github.api(path+'/git/ref/heads/main')['object']['sha']!=sha:
        raise ValueError('Remote main differs from local HEAD. Review main before advancing.')
    task = github.issue(args.repo,number)
    base = pilot.snapshot(args.project,sha)
    pilot.profile.validate(base,base,False)
    pilot.prompt(task,base)
    job = dict(mode=args.mode,repo=args.repo,project=str(args.project),sha=sha,task=task,
               number=number,policy=pilot.policy_hash(),engine=engine,machine=args.machine)
    # The same approval is valid regardless of absolute clone path.
    portable = {k:v for k,v in job.items() if k!='project'}
    command = f"/pilot {args.machine} {engine} {digest(portable)[:24]}"
    return job,command


def commands(args,path):
    recent = github.api(path+'/issues/comments?sort=created&direction=desc&per_page=50')
    for item in recent:
        if item['user']['login'].lower()!=args.owner.lower() or item['user']['type']!='User':
            continue
        if item['created_at']!=item['updated_at']:
            continue
        body = item['body'].strip()
        match = re.fullmatch(r'/pilot '+re.escape(args.machine)+r' (claude|codex) [0-9a-f]{24}',body)
        if match and match[1] in args.engines:
            yield int(item['issue_url'].split('/')[-1]),match[1],body,item['id']


def validate_comment(path,number,body,cid,owner):
    obj = github.api(path+f'/issues/{number}')
    if obj['state']!='open' or 'pull_request' in obj or not 1<=obj['comments']<=100:
        return False
    comments = github.api(path+f'/issues/{number}/comments?per_page=100')
    if not comments or len(comments)!=obj['comments']:
        return False
    last = comments[-1]
    return (last['id']==cid and last['body'].strip()==body and
            last['created_at']==last['updated_at'] and last['user']['type']=='User' and
            last['user']['login'].lower()==owner.lower())


def cycle(args):
    path = github.project(args.repo)
    github.disabled(path)
    for n,engine,body,cid in commands(args,path):
        marker = pilot.STATE/f'comment-{int(cid)}'
        if marker.exists() or not validate_comment(path,n,body,cid,args.owner):
            continue
        job,expected = inspect_job(args,n,engine)
        if expected!=body:
            print('Ignored stale approval',n,flush=True)
            continue
        token = digest(job)[:16]
        folder = pilot.STATE/token
        if folder.exists():
            continue
        bridge.ready(args.exchange,engine)
        sandbox.image_id(pilot.TAG)
        pilot.STATE.mkdir(mode=0o700,parents=True,exist_ok=True)
        folder.mkdir(mode=0o700)
        pilot.save(marker,token)
        pilot.save(folder/'job.json',pilot.dump(job))

        def guard():
            if not validate_comment(path,n,body,cid,args.owner):
                raise ValueError('Approval withdrawn or superseded')
            if inspect_job(args,n,engine)!=(job,body):
                raise ValueError('Approval changed')
        guard()
        print('Starting',n,engine,token,flush=True)
        options = SimpleNamespace(mode=args.mode,answer=None,exchange=args.exchange,
                                  engine=engine,publish=True,guard=guard)
        pilot.execute(token,options)
        if (folder/'question.json').exists():
            guard()
            # Do not publish untrusted model text or mentions.
            github.write(path,f'/issues/{n}/comments',dict(body=f'Local pilot needs input. See local job {token} / question.json.'))
        return True
    return False


def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    sub=parser.add_subparsers(dest='action',required=True)
    init=sub.add_parser('exchange')
    init.add_argument('folder',type=Path)
    smoke=sub.add_parser('smoke')
    smoke.add_argument('exchange',type=Path)
    smoke.add_argument('engine',choices=['claude','codex'])
    for action in ('plan','watch'):
        p=sub.add_parser(action)
        p.add_argument('project',type=Path)
        p.add_argument('repo')
        p.add_argument('machine')
        p.add_argument('--mode',choices=['new','contract','adopt'],default='new')
        if action=='plan':
            p.add_argument('number',type=int)
            p.add_argument('engine',choices=['claude','codex'])
        else:
            p.add_argument('exchange',type=Path)
            p.add_argument('--owner',required=True)
            p.add_argument('--engines',nargs='+',choices=['claude','codex'],required=True)
            p.add_argument('--limit',type=int,choices=range(1,6),default=1)
            p.add_argument('--once',action='store_true')
    args=parser.parse_args()
    if args.action=='exchange':
        args.folder.mkdir(mode=0o700,exist_ok=False)
        shutil.copyfile(Path(__file__).with_name('guest.py'),args.folder/'guest.py')
        print('Share ONLY this new folder:',args.folder.resolve())
        return
    if args.action=='smoke':
        raw=bridge.request(args.exchange,args.engine,'Output only this exact JSON, no markdown: {"question":"ok"}')
        if pilot.parse(raw)!={'question':'ok'}:
            raise ValueError('Unexpected CLI answer')
        print('Round trip OK')
        return
    args.project=args.project.resolve()
    if not re.fullmatch('[a-z0-9-]{1,24}',args.machine):
        parser.error('Use a unique lowercase machine name')
    if args.mode=='adopt':
        pilot.profile.under('engineering-pilot')
    if args.mode=='contract':
        import contract
        pilot.profile=contract
    if args.action=='plan':
        job,command=inspect_job(args,args.number,args.engine)
        print('Base',job['sha'],'Shared',pilot.profile.READ,'Task',ascii(job['task']))
        print('After review, post this exact comment on issue',args.number)
        print(command)
        return
    if not re.fullmatch(r'[A-Za-z0-9-]{1,39}',args.owner):
        parser.error('Use your GitHub login')
    for engine in args.engines:
        bridge.ready(args.exchange,engine)
    remaining=args.limit
    while remaining>0:
        if cycle(args):
            remaining-=1
        if args.once or remaining==0:
            return
        time.sleep(120)


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        sys.exit(ascii(str(exc))[:1400])
