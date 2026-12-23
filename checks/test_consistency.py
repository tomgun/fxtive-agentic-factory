import json
from pathlib import Path
import shutil
import subprocess as sp
import sys
import tempfile
import unittest
from unittest.mock import patch
from test_pilot import ROOT,base,solution,rooms,contract,pilot,sandbox,fixture_only
import consistency as c


def config(name='rooms'):
    return json.loads((ROOT/'examples'/(name+'.consistency.json')).read_text())


def put(root,mapping):
    for path,text in mapping.items():
        dest=root/path
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_text(text)


class Proof(unittest.TestCase):
    def test_inactive(self):
        self.assertEqual(c.assess(rooms,{},None,False),({},[],{}))

    def test_repeatable(self):
        a=c.assess(rooms,base(),config(),False)
        b=c.assess(rooms,base(),config(),False,a[2])
        self.assertEqual(a,b)
        self.assertEqual(len(a[1]),6)
        self.assertEqual(a[0]['requirements'],4)
        after=c.assess(rooms,solution(),config(),True)
        self.assertNotEqual(a[0]['digest'],after[0]['digest'])

    def test_rule_mismatch(self):
        files=base()
        files[rooms.SPEC]=files[rooms.SPEC].replace('duplicate','resume')
        with self.assertRaisesRegex(ValueError,'ROOM-RETURN'):
            c.assess(rooms,files,config(),False)

    def test_duplicate_anchor(self):
        files=base()
        files[rooms.SPEC]+=files[rooms.SPEC]
        with self.assertRaisesRegex(ValueError,'ambiguous'):
            c.assess(rooms,files,config(),False)

    def test_incomplete_mapping(self):
        for change in (dict(inputs=[]),dict(id='ROOM-LOCK'),dict(resultIndex=9),
                       dict(inputs=[{}]),dict(inputs=config()['requirements'][1]['inputs'])):
            cfg=config()
            cfg['requirements'][0].update(change)
            with self.assertRaises(ValueError):
                c.assess(rooms,base(),cfg,False)

    def test_document_and_test_drift(self):
        _,_,outputs=c.assess(rooms,base(),config(),False)
        for path in outputs:
            with self.assertRaisesRegex(ValueError,'Stale'):
                c.assess(rooms,base(),config(),False,outputs|{path:'edited'})
            with self.assertRaisesRegex(ValueError,'Stale'):
                c.assess(rooms,base(),config(),False,{})
            stats,_,_=c.assess(rooms,base(),config()|{'mode':'warn'},False,{})
            self.assertIn('warning',stats)

    def test_refactor(self):
        files=base()
        files[rooms.CODE]=files[rooms.CODE].replace('if (room.locked)','if (room.locked === true)')
        outputs=c.assess(rooms,base(),config(),False)[2]
        _,rows,_=c.assess(rooms,files,config(),False,outputs)
        with patch.object(sandbox,'run',fixture_only):
            sandbox.verify(rooms,base(),files,False,'fixture',rows)

    def test_real_node_suites(self):
        for profile,name,files,target in [(rooms,'rooms',base(),False),(rooms,'rooms',solution(),True),
                                           (contract,'seat',base(contract),False)]:
            _,rows,outputs=c.assess(profile,files,config(name),target)
            with tempfile.TemporaryDirectory() as tmp:
                put(Path(tmp),files|outputs)
                js=c.paths(profile)[1]
                result=sp.check_output(['node','--test',js],cwd=tmp,text=True)
                self.assertIn('pass '+str(len(rows)),result)
                if profile==rooms and target:
                    put(Path(tmp),{rooms.CODE:base()[rooms.CODE]})
                    self.assertNotEqual(sp.run(['node','--test',js],cwd=tmp,capture_output=True).returncode,0)

    def test_runtime_warning_and_enforcement(self):
        _,rows,_=c.assess(rooms,base(),config(),False)
        rows[0]['expected']='invalid'
        with patch.object(sandbox,'run',fixture_only):
            with self.assertRaisesRegex(ValueError,'ROOM-RETURN'):
                sandbox.verify(rooms,base(),base(),False,'fixture',rows)
            stats=sandbox.verify(rooms,base(),base(),False,'fixture',rows,True)
            self.assertIn('requirement_warning',stats)
            with self.assertRaises(ValueError):
                sandbox.verify(rooms,base(),base()|{rooms.CASES:'[]'},False,'fixture',rows,True)


class GitPolicy(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.repo=self.root/'app'
        shutil.copytree(ROOT/'starter',self.repo)
        self.git('init','-q')
        self.key=c.paths(rooms)[0]

    def git(self,*args):
        return sp.check_output(['git','-C',self.repo,'-c','user.name=Test',
             '-c','user.email=test@example.org',*args],text=True).strip()

    def commit(self):
        self.git('add','.')
        self.git('commit','-qm','example')
        return self.git('rev-parse','HEAD')

    def test_config(self):
        self.assertIsNone(c.load(rooms,self.repo,self.commit()))
        put(self.repo,{self.key:'{"mode":"off","version":1}'})
        self.assertIsNone(c.load(rooms,self.repo,self.commit()))
        for invalid in ['{"version":1,"mode":"off","mode":"warn"}','{"mode":"skip","version":1}']:
            put(self.repo,{self.key:invalid})
            with self.assertRaises(ValueError):
                c.load(rooms,self.repo,self.commit())

    def test_static_cli(self):
        put(self.repo,{self.key:json.dumps(config())})
        self.commit()
        cmd=[sys.executable,ROOT/'control/trace.py',self.repo]
        self.assertNotEqual(sp.run(cmd+['--static'],capture_output=True).returncode,0)
        out=self.root/'generated'
        sp.check_output(cmd+['--export',out])
        shutil.copytree(out,self.repo,dirs_exist_ok=True)
        before=self.commit()
        sp.check_output(cmd+['--static'])
        put(self.repo,{self.key:'{"version":1,"mode":"off"}'})
        self.commit()
        self.assertNotEqual(sp.run(cmd+['--static','--before',before],capture_output=True).returncode,0)

    def test_auto_and_review(self):
        _,_,outputs=c.assess(rooms,base(),config(),False)
        put(self.repo,outputs|{self.key:json.dumps(config())})
        self.commit()
        def cli(*args):
            with patch.object(sys,'argv',['pilot.py',*map(str,args)]):
                pilot.main()
        state=self.root/'state'
        with patch.object(pilot,'STATE',state),patch('builtins.print') as log,patch.object(
                sandbox,'image_id',return_value='fixture'),patch.object(sandbox,'run',fixture_only):
            cli('prepare',self.repo)
            token=log.call_args_list[0].args[-1]
            cli('prepare',self.repo,'--approve',token)
            answer=self.root/'answer'
            answer.write_text(json.dumps({'files':solution()}))
            cli('run',token,'--answer',answer)
            shutil.copytree(state/token/'candidate',self.repo,dirs_exist_ok=True)
            cli('review',token,self.commit())
            for key in [self.key,*outputs]:
                self.git('reset','--hard','HEAD')
                put(self.repo,{key:'altered'})
                self.git('commit','--amend','-qam','tampered')
                with self.assertRaises(ValueError):
                    cli('review',token,self.git('rev-parse','HEAD'))
                self.git('reset','--hard','HEAD@{1}')

    def test_scaffold(self):
        for mode in ('warn','enforce','off'):
            dest=self.root/mode
            sp.check_call([sys.executable,ROOT/'control/pilot.py','new',dest,'--consistency',mode])
            self.assertEqual((dest/self.key).exists(),mode!='off')
            if mode!='off':
                self.assertEqual(json.loads((dest/self.key).read_text())['mode'],mode)
                sp.check_output(['node','--test','tests/requirements.generated.test.mjs'],cwd=dest)

    def test_unmapped_rule(self):
        files=base()
        files[rooms.SPEC]+='4. Extra rule.\n'
        with self.assertRaisesRegex(ValueError,'Unmapped'):
            c.assess(rooms,files,config(),False)
