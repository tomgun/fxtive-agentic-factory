"""Only run trusted bundled fixtures locally. Production path always requires Docker."""
import json
import os
from pathlib import Path
import subprocess as sp
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'control'))
import contract
import github
import pilot
import rooms
import sandbox


def base(module=rooms):
    folder = 'starter' if module is rooms else 'example-existing'
    return {p:(ROOT/folder/p).read_text() for p in module.READ}


def solution():
    data = base()
    data[rooms.CODE] = data[rooms.CODE].replace("return 'duplicate'", "return 'resume'")
    data[rooms.SPEC] = data[rooms.SPEC].replace('`duplicate`','`resume`')
    cases = json.loads(data[rooms.CASES])
    for cap,lock in ((1,False),(2,False),(1,True)):
        cases.append(dict(capacity=cap,players=['a'],locked=lock,player='a',expected='resume'))
    data[rooms.CASES] = json.dumps(cases,indent=2)+'\n'
    return {k:data[k] for k in rooms.WRITE}


def fixture_only(image, files, args, data=b''):
    if args[0]=='tsc' or args[1]=='/opt/lint.cjs':
        return b''  # tested separately on a Docker host
    with tempfile.TemporaryDirectory() as folder:
        Path(folder,'subject.ts').write_text(files['subject.ts'])
        return sp.check_output(args,cwd=folder,input=data,timeout=10)


class TestPilot(unittest.TestCase):
    def test_baseline_and_fix(self):
        with patch.object(sandbox,'run',fixture_only):
            sandbox.verify(rooms,base(),base(),False,'fixture')
            report = sandbox.verify(rooms,base(),solution(),True,'fixture')
            self.assertGreater(report['external'],2000)

    def test_wrong_boundary_and_order(self):
        for src in ("return 'resume'", "if (room.locked) return 'locked'"):
            data = solution()
            data[rooms.CODE] = data[rooms.CODE].replace(src, "return 'join'" if 'resume' in src else '')
            with self.assertRaises(ValueError), patch.object(sandbox,'run',fixture_only):
                sandbox.verify(rooms,base(),data,True,'fixture')

    def test_existing(self):
        before = base(contract)
        after = {contract.CODE:before[contract.CODE].replace(': 1',': 0'),
                 contract.CASES:json.dumps(json.loads(before[contract.CASES])+
                                [dict(args=a,expected=0) for a in [[2,2],[1,2]]]),
                 contract.SPEC:contract.CFG['specAfter']+'\n'}
        with patch.object(sandbox,'run',fixture_only):
            sandbox.verify(contract,before,before,False,'fixture')
            sandbox.verify(contract,before,after,True,'fixture')

    def test_test_tampering(self):
        rows = json.loads(solution()[rooms.CASES])
        for bad in (rows[:-1],rows[1:],rows+[rows[0]],rows+[{'expected':True}],
                    rows[:3],rows[:4]+[dict(rows[4],expected='join')]+rows[5:]):
            with self.assertRaises(ValueError):
                rooms.validate(base(),solution()|{rooms.CASES:json.dumps(bad)},True)

    def test_suppression(self):
        with self.assertRaises(ValueError):
            rooms.validate(base(),solution()|{rooms.CODE:solution()[rooms.CODE]+'// @ts-ignore'},True)

    def test_no_paths_from_agent(self):
        for key in ('../.env','.git/config','.github/workflows/test.yml','tests/rooms.test.mjs'):
            with self.assertRaises(ValueError):
                pilot.parse(json.dumps({'files':solution()|{key:'a'}}))

    def test_json(self):
        self.assertIn('question',pilot.parse('{"question":"Which port?"}'))
        for s in ('{"question":"a","question":"b"}','{"files":{}}','x'*33000):
            with self.assertRaises(ValueError):
                pilot.parse(s)

    def test_symlink(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/'answer'
            f.symlink_to(__file__)
            with self.assertRaises(OSError):
                pilot.read_answer(f)

    def test_container(self):
        args=sandbox.command('sha256:example','/tmp/example','verify')
        for flag in ('--read-only','--network=none','--cap-drop=ALL','--user=10001:10001'):
            self.assertIn(flag,args)
        self.assertNotIn('docker.sock',' '.join(args))

    def test_stale_branch(self):
        job=dict(repo='test/pilot',number=2,sha='old',task='test')
        with patch.object(github,'project',return_value='repo'),patch.object(github,'issue',return_value='test'),patch.object(github,'api',return_value={'object':{'sha':'new'}}) as api:
            with self.assertRaises(ValueError):
                github.publish(job,{}, {})
            self.assertEqual(api.call_count,1)

    def test_draft_only(self):
        job=dict(repo='test/pilot',number=2,sha='main',task='test')
        off={'enabled':False}
        results=[{'object':{'sha':'main'}},{'tree':{'sha':'x'}},off,{'sha':'y'},off,{'sha':'z'},
                 {'object':{'sha':'main'}},off,{},off,{'html_url':'ok'}]
        with patch.object(github,'project',return_value='repo'),patch.object(github,'issue',return_value='test'),patch.object(github,'api',side_effect=results) as api:
            self.assertEqual(github.publish(job,solution(), {}),'ok')
            self.assertTrue(api.call_args.args[1]['draft'])

    def test_installer(self):
        with tempfile.TemporaryDirectory() as d:
            cmd = [sys.executable,str(ROOT/'control/pilot.py')]
            target = Path(d)/'repo'
            sp.check_call(cmd+['new',target])
            sp.check_call(['git','init','-q',target])
            sp.check_call(['git','-C',target,'add','.'])
            sp.check_call(['git','-C',target,'-c','user.name=Test','-c','user.email=test@example.org','commit','-qm','initial'])
            self.assertEqual(pilot.snapshot(target,'HEAD'),base())
            sp.check_call(cmd+['adopt',target],stdout=sp.DEVNULL)
            self.assertFalse((target/'engineering-pilot').exists())
            sp.check_call(cmd+['adopt',target,'--apply'],stdout=sp.DEVNULL)
            self.assertFalse((target/'engineering-pilot/.github').exists())
            self.assertNotEqual(sp.run(cmd+['adopt',target,'--apply'],capture_output=True).returncode,0)


if __name__ == '__main__':
    unittest.main()
