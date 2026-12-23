"""Read-only preflight on the host. No provider request, GitHub write or config change."""
import argparse
from pathlib import Path
import platform
import shutil
import sys
import bridge
import consistency
import github
import pilot
import sandbox


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('project',type=Path)
    parser.add_argument('repo')
    parser.add_argument('--exchange',type=Path)
    parser.add_argument('--engine',choices=['claude','codex'],default='claude')
    parser.add_argument('--mode',choices=['new','adopt','contract'],default='new')
    args=parser.parse_args()
    print(platform.system(),platform.machine())
    for name in ('gh','git','docker','isolagent'):
        if not shutil.which(name):
            raise ValueError('Missing on host: '+name)
    path=github.project(args.repo)
    github.disabled(path)
    print('Private repository. Actions disabled.')
    owner=github.api('user')['login']
    print('GitHub login:',owner)
    sha=pilot.git(args.project,'rev-parse','HEAD').strip()
    if sha!=github.api(path+'/git/ref/heads/main')['object']['sha']:
        raise ValueError('Review local HEAD vs remote main')
    if args.mode=='adopt':
        pilot.profile.under('engineering-pilot')
    if args.mode=='contract':
        import contract
        pilot.profile=contract
    base=pilot.snapshot(args.project,sha)
    print('Approved file scope to inspect:',list(base))
    print('Local baseline:',consistency.verify(pilot.profile,args.project,sha,base,base,False,sandbox.image_id(pilot.TAG),sha)[0])
    if args.exchange:
        bridge.ready(args.exchange,args.engine)
        print('Guest heartbeat OK:',args.engine)
    print('Preflight OK. No AI request. Check plan and billing settings manually.')


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        sys.exit(ascii(str(exc))[:1400])
