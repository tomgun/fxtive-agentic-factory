from test_pilot import ROOT, pilot, sandbox, fixture_only, solution, rooms
from unittest.mock import patch
from pathlib import Path
import tempfile
import subprocess as sp
import sys
import json
import unittest


class TestFlow(unittest.TestCase):
    def test_end_to_end_and_changed_head(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp)/'repo'
            def call(*args):
                with patch.object(sys,'argv',['pilot.py',*map(str,args)]):
                    pilot.main()
            def git(*args):
                return sp.check_output(['git','-C',repo,'-c','user.name=Test',
                    '-c','user.email=test@example.org',*args],text=True).strip()
            call('new',repo)
            git('init','-q')
            git('add','.')
            git('commit','-qm','base')
            with patch.object(pilot,'STATE',Path(tmp)/'state'), patch('builtins.print') as log:
                call('prepare',repo)
                token = log.call_args_list[0].args[-1]
                call('prepare',repo,'--approve',token,'--export')
                answer = Path(tmp)/'answer.json'
                answer.write_text(json.dumps({'files':solution()}))
                with patch.object(sandbox,'image_id',return_value='fixture'),patch.object(sandbox,'run',fixture_only):
                    call('run',token,'--answer',answer)
                    self.assertEqual(git('status','--porcelain'),'')
                    with self.assertRaises(ValueError):
                        call('run',token,'--answer',answer)
                    for key,text in solution().items():
                        (repo/key).write_text(text)
                    git('commit','-qam','candidate')
                    call('review',token,git('rev-parse','HEAD'))
                    (repo/'README.md').write_text('unauthorized')
                    git('commit','--amend','-qam','extra file')
                    with self.assertRaises(ValueError):
                        call('review',token,git('rev-parse','HEAD'))
