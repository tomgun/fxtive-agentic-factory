"""Run ONLY in a disposable Linux guest. No repository or GitHub access."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile
import time

KEYS = ('OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL','ANTHROPIC_API_KEY',
        'ANTHROPIC_AUTH_TOKEN','ANTHROPIC_BASE_URL',
        'CLAUDE_CODE_USE_BEDROCK','CLAUDE_CODE_USE_VERTEX','CLAUDE_CODE_USE_FOUNDRY',
        'GH_TOKEN','GITHUB_TOKEN')
ALLOWED = ('HOME','PATH','USER','LANG','TERM','SSL_CERT_FILE','NODE_EXTRA_CA_CERTS',
           'HTTPS_PROXY','HTTP_PROXY','NO_PROXY','https_proxy','http_proxy','no_proxy',
           'CLAUDE_CONFIG_DIR','CODEX_HOME','CLAUDE_CODE_OAUTH_TOKEN')
# The sandbox gives the guest a placeholder in place of the subscription token and adds the real
# one on the host, on the way to the model service. A real token in the guest is refused.
PLACEHOLDER = 'isolagent-'


def environment():
    token = os.getenv('CLAUDE_CODE_OAUTH_TOKEN')
    if any(os.getenv(k) for k in KEYS) or (token and not token.startswith(PLACEHOLDER)):
        raise ValueError('Refusing credentials, gateway or third-party configuration')
    env = {k:os.environ[k] for k in ALLOWED if k in os.environ}
    env.update(CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='1',NO_COLOR='1')
    return env


def authenticate(engine, env, cwd):
    args = ['claude','auth','status'] if engine=='claude' else ['codex','login','status']
    result = sp.run(args,env=env,cwd=cwd,stdin=sp.DEVNULL,capture_output=True,timeout=30,check=True)
    if engine=='claude':
        info = json.loads(result.stdout)
        if info.get('authMethod')=='claude.ai' and info.get('loggedIn') is True:
            return
        # The token the host adds: only ever seen here as the sandbox's placeholder.
        if (info.get('authMethod')=='oauth_token' and info.get('loggedIn') is True
                and str(env.get('CLAUDE_CODE_OAUTH_TOKEN','')).startswith(PLACEHOLDER)):
            return
    else:
        status = (result.stdout + result.stderr).decode().lower()
        if any(line.strip()=='logged in using chatgpt' for line in status.splitlines()) and 'api key' not in status:
            return
    raise ValueError('Expected subscription login')


def invoke(engine, text, fable=False):
    if fable and engine != "claude":
        raise ValueError("Fable requires Claude Code")
    env = environment()
    with tempfile.TemporaryDirectory() as work:
        authenticate(engine,env,work)
        result = Path(work)/'last.txt'
        if engine=='claude':
            cmd = ['claude','-p','--tools','','--strict-mcp-config','--setting-sources','',
                   '--no-session-persistence','--max-turns','1','--output-format','text']
            if fable:
                cmd.extend(['--model', 'fable'])
        else:
            cmd = ['codex','exec','--ephemeral','--ignore-user-config','--skip-git-repo-check',
                   '--sandbox','read-only','--disable','shell_tool','--disable','unified_exec',
                   '--disable','apps','-c','web_search="disabled"','-c','model_provider="openai"',
                   '-c','forced_login_method="chatgpt"','-o',str(result),'-']
        proc = sp.run(cmd,input=text.encode(),env=env,cwd=work,timeout=600,check=True,
                      stdout=sp.PIPE if engine=='claude' else sp.DEVNULL,stderr=sp.DEVNULL)
        answer = proc.stdout if engine=='claude' else result.read_bytes()
        if not 1<=len(answer)<=32000:
            raise ValueError('Unexpected response size')
        return answer.decode()


TURNS, MINUTES = 40, 30


def work(engine, text, folder, turns=20, minutes=15, fable=False):
    """Multi-step work in the shared copy. The VM is the boundary: the copy holds no Git data,
    credentials or host paths, and the host treats whatever comes back as untrusted."""
    if engine != 'claude':
        raise ValueError('Work mode supports Claude Code only')
    if not all(type(n) is int for n in (turns, minutes)) or not (1<=turns<=TURNS and 1<=minutes<=MINUTES):
        raise ValueError('Limits')
    folder = Path(folder)
    if folder.is_symlink() or not folder.is_dir() or (folder/'.git').exists():
        raise ValueError('Expected a plain work copy')
    env = environment()
    authenticate(engine,env,folder)
    cmd = ['claude','-p','--tools','Read,Edit,Write,Glob,Grep,Bash','--dangerously-skip-permissions',
           '--strict-mcp-config','--setting-sources','','--no-session-persistence',
           '--max-turns',str(turns),'--output-format','text']
    if fable:
        cmd.extend(['--model','fable'])
    try:
        proc = sp.run(cmd,input=text.encode(),env=env,cwd=folder,timeout=minutes*60,
                      stdout=sp.PIPE,stderr=sp.DEVNULL)
    except sp.TimeoutExpired:
        return {'ok':False,'stopped':'time','summary':''}
    # A turn limit or an error still leaves work in the copy. The host decides what to do with it.
    return {'ok':proc.returncode==0,'stopped':'' if proc.returncode==0 else 'exit',
            'summary':proc.stdout.decode(errors='replace')[:8000]}


def emit(path, text):
    tmp = path.with_suffix('.tmp')
    with tmp.open('x') as out:
        out.write(text)
    tmp.replace(path)


def process(root, path, engines):
    if not re.fullmatch('[0-9a-f]{32}\\.request',path.name) or path.is_symlink():
        raise ValueError('Bad request name')
    active = path.with_suffix('.active')
    path.rename(active)
    try:
        job = json.loads(active.read_text())
        if job['engine'] not in engines or len(job['prompt'].encode()) > 36000:
            raise ValueError('Wrong engine or prompt')
        answer = invoke(job['engine'],job['prompt'])
    except Exception as exc:
        # Never forward logs or authentication output to the host.
        emit(active.with_suffix('.error'),type(exc).__name__)
        raise
    else:
        emit(active.with_suffix('.answer'),answer)
    finally:
        active.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('engines',nargs='+',choices=['claude','codex'])
    parser.add_argument('--check',action='store_true')
    args = parser.parse_args()
    if sys.platform!='linux' or os.geteuid()==0 or Path.cwd() != Path(__file__).resolve().parent:
        sys.exit('Use a non-root Linux VM shell in the dedicated exchange folder')
    with tempfile.TemporaryDirectory() as cwd:
        for engine in args.engines:
            authenticate(engine,environment(),cwd)
            print(engine,'login OK',flush=True)
    if args.check:
        return
    root = Path.cwd()
    print('Waiting for local jobs. Ctrl-C stops this worker.',flush=True)
    while True:
        emit(root/'alive.json',json.dumps({'engines':args.engines,'at':time.time()}))
        for path in sorted(root.glob('*.request')):
            process(root,path,args.engines)
        time.sleep(2)


if __name__=='__main__':
    main()
