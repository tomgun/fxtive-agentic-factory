"""One-off verification of a Git snapshot. No agent, network or GitHub required."""
import argparse
import os
from pathlib import Path
import re
import sys
import consistency as c
import pilot
import sandbox


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('project',type=Path)
    parser.add_argument('--profile',choices=['new','adopt','contract'],default='new')
    parser.add_argument('--before',help='Approved pre-change commit (full SHA)')
    parser.add_argument('--export',type=Path,help='Generate into a new directory only')
    parser.add_argument('--static',action='store_true',help='Check the documents without executing code')
    args=parser.parse_args()
    if args.profile=='adopt':
        pilot.profile.under('engineering-pilot')
    if args.profile=='contract':
        import contract
        pilot.profile=contract
    profile=pilot.profile
    repo=args.project.resolve()
    sha=pilot.git(repo,'rev-parse','--verify','HEAD').strip()
    before=args.before or sha
    if not re.fullmatch('[a-f0-9]{40,64}',before):
        parser.error('Invalid base SHA')
    cfg=c.load(profile,repo,before)
    if args.before and c.read(repo,sha,c.paths(profile)[0])!=c.read(repo,before,c.paths(profile)[0]):
        raise ValueError('Policy changes require a separate reviewed commit')
    if not cfg:
        print('Consistency off. No checks performed.')
        return
    base=pilot.snapshot(repo,before)
    files=pilot.snapshot(repo,sha)
    target=bool(args.before)
    profile.validate(base,files,target)
    if args.export:
        stats,rows,out=c.assess(profile,files,cfg,target)
        if not out:
            raise ValueError('Cannot generate invalid requirements')
        args.export.mkdir(mode=0o700,parents=True,exist_ok=False)
        for key,text in out.items():
            dest=args.export/key
            dest.parent.mkdir(parents=True,exist_ok=True)
            pilot.save(dest,text)
        print('Generated only. No code executed.',*out)
    elif args.static:
        stats,_,_=c.assess(profile,files,cfg,target,c.committed(profile,repo,sha))
        print('Static only. No code executed.')
    else:
        stats,_=c.verify(profile,repo,before,base,files,target,sandbox.image_id(pilot.TAG),sha)
    print(pilot.dump(dict(commit=sha,result=stats)))


if __name__=='__main__':
    os.umask(0o077)
    try:
        main()
    except Exception as exc:
        sys.exit(ascii(str(exc))[:1800])
