"""Only trusted operator invokes gh. No checkouts or agent-generated PR prose."""
import json
import re
import subprocess as sp


def api(path, body=None):
    cmd = ['gh','api','--hostname','github.com',path]
    if body is not None:
        cmd += ['--method','POST','--input','-']
    return json.loads(sp.check_output(cmd,input=None if body is None else json.dumps(body).encode(),
                                      timeout=45))


def project(name):
    if not re.fullmatch(r'[\w-]+/[\w.-]+',name,re.ASCII) or '..' in name:
        raise ValueError('Bad repo name')
    path = 'repos/'+name
    info = api(path)
    if not info['private'] or info['default_branch'] != 'main':
        raise ValueError('Pilot requires private repo, main')
    return path


def issue(name, number):
    obj = api(project(name)+f'/issues/{int(number)}')
    if 'pull_request' in obj or obj['state'] != 'open':
        raise ValueError('Expected open issue')
    return obj['title']+'\n'+(obj['body'] or '')


def disabled(path):
    if api(path+'/actions/permissions').get('enabled') is not False:
        raise ValueError('GitHub Actions must be disabled before any write')


def write(path, suffix, body):
    disabled(path)
    return api(path+suffix,body)


def publish(job, changed, report):
    path = project(job['repo'])
    sha, number = job['sha'], job['number']
    if issue(job['repo'],number) != job['task']:
        raise ValueError('Issue changed')
    if api(path+'/git/ref/heads/main')['object']['sha'] != sha:
        raise ValueError('Stale main')
    tree = api(path+'/git/commits/'+sha)['tree']['sha']
    entries = [dict(path=p,mode='100644',type='blob',content=v) for p,v in changed.items()]
    new = write(path,'/git/trees',dict(base_tree=tree,tree=entries))
    title = f'Local pilot · #{number}'
    commit = write(path,'/git/commits',dict(message=title,tree=new['sha'],parents=[sha]))
    branch = f'pilot/issue-{number}-'+commit['sha'][:10]
    if issue(job['repo'],number)!=job['task'] or api(path+'/git/ref/heads/main')['object']['sha']!=sha:
        raise ValueError('Issue or base changed while publishing')
    write(path,'/git/refs',dict(ref='refs/heads/'+branch,sha=commit['sha']))
    body = f"Refs #{number}\nBase `{sha}`\n\nLocal checks\n```json\n{json.dumps(report)}\n```\nReview required."
    return write(path,'/pulls',dict(title=title,head=branch,base='main',body=body,draft=True))['html_url']
