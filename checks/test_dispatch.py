"""Offline flow using simulated GitHub, authentication and VM boundaries."""
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import tempfile
import threading
import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from test_pilot import ROOT, pilot, sandbox, github, fixture_only, solution
import bridge
import dispatch
import guest


def comment():
    return dict(id=45,body='/pilot mini claude '+'a'*24,user=dict(login='operator',type='User'),
                issue_url='https://api.github.com/repos/a/b/issues/12',created_at='now',updated_at='now')


class Limits(unittest.TestCase):
    def test_api_keys_blocked(self):
        for key in guest.KEYS:
            with patch.dict(os.environ,{key:'test'},clear=True),self.assertRaises(ValueError):
                guest.environment()
        # A real subscription token never belongs in the guest. Only the sandbox's placeholder passes.
        with patch.dict(os.environ,{'CLAUDE_CODE_OAUTH_TOKEN':'sk-ant-oat01-test'},clear=True),self.assertRaises(ValueError):
            guest.environment()
        with patch.dict(os.environ,{'CLAUDE_CODE_OAUTH_TOKEN':'isolagent-claude-placeholder'},clear=True):
            self.assertEqual(guest.environment()['CLAUDE_CODE_OAUTH_TOKEN'],'isolagent-claude-placeholder')

    def test_reject_api_login(self):
        token = SimpleNamespace(stdout=b'{"authMethod":"oauth_token","loggedIn":true}',stderr=b'')
        with patch('subprocess.run',return_value=token):
            guest.authenticate('claude',{'CLAUDE_CODE_OAUTH_TOKEN':'isolagent-claude-placeholder'},'.')
            for env in [{},{'CLAUDE_CODE_OAUTH_TOKEN':'sk-ant-oat01-test'}]:
                with self.assertRaises(ValueError):
                    guest.authenticate('claude',env,'.')
        for engine,msg in [('claude','{"authMethod":"api_key","loggedIn":true}'),
                           ('codex','Logged in using an API key'),('codex','not logged in using ChatGPT')]:
            with patch('subprocess.run',return_value=SimpleNamespace(stdout=msg.encode(),stderr=b'')),self.assertRaises(ValueError):
                guest.authenticate(engine,{},'.')

    def test_cli_flags(self):
        def fake(cmd,**kw):
            if '-o' in cmd:
                Path(cmd[cmd.index('-o')+1]).write_text('ok')
            return SimpleNamespace(stdout=b'ok')
        for engine in ('claude','codex'):
            with patch.dict(os.environ,{},clear=True),patch.object(guest,'authenticate'),patch('subprocess.run',side_effect=fake) as run:
                self.assertEqual(guest.invoke(engine,'prompt sent over stdin'),'ok')
                cmd=run.call_args.args[0]
                self.assertIn('--strict-mcp-config' if engine=='claude' else 'read-only',cmd)
                self.assertNotIn('prompt sent over stdin',cmd)

    def test_work_mode_limits_and_flags(self):
        with tempfile.TemporaryDirectory() as d:
            calls=[]
            def fake(cmd,**kw):
                calls.append((cmd,kw))
                return SimpleNamespace(stdout=b'changed two files',returncode=0)
            with patch.dict(os.environ,{},clear=True),patch.object(guest,'authenticate'),patch('subprocess.run',side_effect=fake):
                self.assertEqual(guest.work('claude','task over stdin',d,turns=7,minutes=3,fable=True),
                                 {'ok':True,'stopped':'','summary':'changed two files'})
                cmd,kw=calls[0]
                self.assertEqual(cmd[cmd.index('--max-turns')+1],'7')
                self.assertEqual(cmd[cmd.index('--model')+1],'fable')
                self.assertEqual((kw['timeout'],Path(kw['cwd'])),(180,Path(d)))
                self.assertNotIn('task over stdin',cmd)
                for flag in ('--strict-mcp-config','--no-session-persistence'):
                    self.assertIn(flag,cmd)
                for bad in ({'turns':0},{'turns':41},{'minutes':31},{'minutes':True},{'turns':'5'}):
                    with self.assertRaises(ValueError):
                        guest.work('claude','x',d,**bad)
                with self.assertRaises(ValueError):
                    guest.work('codex','x',d)
                (Path(d)/'.git').write_text('gitdir: /host/repo')
                with self.assertRaises(ValueError):
                    guest.work('claude','x',d)
                self.assertEqual(len(calls),1)
            (Path(d)/'.git').unlink()
            late=sp.TimeoutExpired('claude',1)
            with patch.dict(os.environ,{},clear=True),patch.object(guest,'authenticate'),patch('subprocess.run',side_effect=late):
                self.assertEqual(guest.work('claude','x',d)['stopped'],'time')

    def test_no_actions_no_writes(self):
        for response in ({},{'enabled':True},{'enabled':0},{'enabled':None}):
            with patch.object(github,'api',return_value=response) as call,self.assertRaises(ValueError):
                try:
                    github.write('repos/a/b','/pulls',{})
                finally:
                    self.assertEqual(call.call_count,1)
                    self.assertTrue(call.call_args.args[0].endswith('/actions/permissions'))

    def test_unavailable_permissions(self):
        with patch.object(github,'api',side_effect=PermissionError),self.assertRaises(PermissionError):
            github.write('repos/a/b','/pulls',{})

    def test_foreign_machine_edits_owner(self):
        c=comment()
        args=SimpleNamespace(machine='mini',engines=['claude'],owner='operator')
        with patch.object(github,'api',return_value=[c,c|{'user':dict(type='Bot',login='operator')},
                c|{'body':c['body'].replace('mini','book')},c|{'updated_at':'later'},
                c|{'user':dict(type='User',login='unknown')},c|{'body':c['body'].replace('claude','codex')}] ):
            self.assertEqual(list(dispatch.commands(args,'repo')),[(12,'claude',c['body'],45)])

    def test_revocation(self):
        c=comment()
        with patch.object(github,'api',side_effect=[dict(state='open',comments=2),[c,c|{'id':46,'body':'stop'}]]):
            self.assertFalse(dispatch.validate_comment('repo',12,c['body'],45,'operator'))

    def test_no_guest(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            shutil.copyfile(guest.__file__,root/'guest.py')
            (root/'alive.json').write_text('{"at":0,"engines":["claude"]}')
            with self.assertRaises(ValueError):
                bridge.ready(root,'claude')

    def test_roundtrip(self):
        with tempfile.TemporaryDirectory() as d,patch.object(guest,'invoke',return_value='OK'):
            root=Path(d)
            shutil.copyfile(guest.__file__,root/'guest.py')
            (root/'alive.json').write_text(json.dumps(dict(at=time.time(),engines=['codex'])))
            def worker():
                for _ in range(100):
                    for path in root.glob('*.request'):
                        guest.process(root,path,['codex'])
                        return
                    time.sleep(.02)
            t=threading.Thread(target=worker)
            t.start()
            self.assertEqual(bridge.request(root,'codex','test',4),'OK')
            t.join()
            self.assertEqual(sorted(p.name for p in root.iterdir()),['alive.json','guest.py'])


class Queue(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        repo=root/'app'
        shutil.copytree(ROOT/'starter',repo)
        def git(*args):
            return sp.check_output(['git','-C',repo,'-c','user.name=Test',
                '-c','user.email=test@example.org',*args],text=True).strip()
        git('init','-q')
        git('add','.')
        git('commit','-qm','example')
        self.sha=git('rev-parse','HEAD')
        self.args=SimpleNamespace(project=repo,mode='new',machine='mini',repo='a/b',
                                  owner='operator',engines=['claude'],exchange=root/'share')
        self.issue=dict(state='open',title='Task',body='Resume',comments=1)
        self.comment=comment()
        self.writes=[]
        self.hits=[]
        for mock in [patch.object(pilot,'STATE',root/'state'),patch.object(github,'api',side_effect=self.api),
                     patch.object(bridge,'ready'),patch.object(sandbox,'image_id',return_value='fixture'),
                     patch.object(sandbox,'run',fixture_only),patch.object(bridge,'request',side_effect=self.request)]:
            mock.start()
            self.addCleanup(mock.stop)
        self.comment['body']=dispatch.inspect_job(self.args,12,'claude')[1]

    def request(self,*args):
        self.hits.append(args[1])
        return json.dumps({'files':solution()})

    def api(self,path,body=None):
        suffix=path[len('repos/a/b'):].split('?')[0]
        if body is not None:
            self.writes.append(suffix)
            if suffix=='/pulls':
                assert body['draft']
                return dict(html_url='https://example.invalid/pr')
            return dict(sha='a'*40)
        return {'':dict(private=True,default_branch='main'),'/actions/permissions':dict(enabled=False),
                '/git/ref/heads/main':{'object':dict(sha=self.sha)},'/issues/12':self.issue,
                '/issues/comments':[self.comment],'/issues/12/comments':[self.comment],
                '/git/commits/'+self.sha:dict(tree=dict(sha='tree'))}[suffix]

    def test_queue_to_draft_once(self):
        self.assertTrue(dispatch.cycle(self.args))
        self.assertFalse(dispatch.cycle(self.args))
        self.assertEqual(self.hits,['claude'])
        self.assertEqual(self.writes,['/git/trees','/git/commits','/git/refs','/pulls'])

    def test_issue_changed(self):
        self.issue['body']='new instructions'
        self.assertFalse(dispatch.cycle(self.args))
        self.assertFalse(self.writes or self.hits)

    def test_question_no_model_text_published(self):
        with patch.object(bridge,'request',return_value='{"question":"@hidden"}'):
            self.assertTrue(dispatch.cycle(self.args))
            self.assertEqual(self.writes,['/issues/12/comments'])
            self.assertNotIn('@hidden',str(github.api.call_args))

    def test_withdrawn_during_generation(self):
        def change(*args):
            self.comment['body']='cancel'
            return self.request(*args)
        with patch.object(bridge,'request',side_effect=change),self.assertRaises(ValueError):
            dispatch.cycle(self.args)
        self.assertFalse(self.writes)
