"""Full Docker smoke test. No network after build, no external repository or provider."""
import os
from pathlib import Path
import subprocess as sp
import sys
import tempfile
from test_pilot import ROOT, solution, pilot, sandbox, rooms
import json


def main():
    image = sandbox.image_id('room-check:1')
    with tempfile.TemporaryDirectory() as d:
        target = Path(d)/'app'
        env = dict(os.environ, HOME=d, DOCKER_CONFIG=os.environ.get('DOCKER_CONFIG',str(Path.home()/'.docker')))
        def cli(*args):
            return sp.check_output([sys.executable,ROOT/'control/pilot.py',*args],env=env,text=True)
        cli('new',target)
        sp.check_call(['git','init','-q',target])
        sp.check_call(['git','-C',target,'add','.'])
        sp.check_call(['git','-C',target,'-c','user.name=Test','-c','user.email=test@example.org','commit','-qm','initial'])
        token = cli('prepare',target).split('--approve ')[1].split()[0]
        cli('prepare',target,'--approve',token)
        answer = Path(d)/'answer.json'
        answer.write_text(json.dumps({'files':solution()}))
        print(cli('run',token,'--answer',answer))
        job = Path(d)/'.engineering-pilot'/token
        report = json.loads((job/'verified.json').read_text())
        if not report['red_green'] or report['image']!=image:
            raise RuntimeError('Smoke test mismatch')
        if sp.check_output(['git','-C',target,'status','--porcelain']):
            raise RuntimeError('Worktree changed')
        for cmd,src in [(['tsc','-p','tsconfig.json'],'export const x: number = "broken"'),
                        (['node','/opt/lint.cjs','subject.ts'],'export function f(){return Date.now()}')]:
            try:
                sandbox.run(image,{'subject.ts':src,'tsconfig.json':(ROOT/'control/strict.json').read_text()},cmd)
            except ValueError as exc:
                if 'Sandbox error' not in str(exc):
                    raise
            else:
                raise RuntimeError('Negative test accepted')
        print('Docker smoke test passed')


if __name__ == '__main__':
    main()
