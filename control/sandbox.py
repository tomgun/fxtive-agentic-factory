"""Fresh read-only Docker jobs. No host execution fallback."""
import json
import os
import re
import subprocess as sp
import tempfile
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent


def image_id(tag):
    endpoint = os.environ.get('DOCKER_HOST') or sp.check_output(
        ['docker','context','inspect','--format','{{.Endpoints.docker.Host}}'],
        text=True, timeout=15).strip()
    if not endpoint.startswith('unix:///') or os.environ.get('DOCKER_HOST') and os.environ.get('DOCKER_CONTEXT'):
        raise ValueError('Use a local Docker Unix socket and unambiguous context')
    config = Path(os.environ.get('DOCKER_CONFIG',Path.home()/'.docker'))/'config.json'
    if config.exists() and json.loads(config.read_text()).get('proxies'):
        raise ValueError('Docker proxy environment injection is not allowed')
    result = sp.check_output(['docker','image','inspect','--format','{{.Id}}',tag],
                             text=True, timeout=15).strip()
    if not re.fullmatch('sha256:[a-f0-9]{64}', result):
        raise ValueError('Missing local image')
    return result


def command(image, root, name):
    return ['docker','run','--rm','--pull=never','--name',name,'--network=none',
            '--read-only','--cap-drop=ALL','--security-opt=no-new-privileges:true',
            '--pids-limit=64','--memory=768m','--memory-swap=768m','--cpus=1',
            '--ulimit','fsize=8388608:8388608','--user=10001:10001','--log-driver=none',
            '--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=32m',
            '--mount',f'type=bind,src={root},dst=/work,readonly',
            '--workdir','/work','-i',image]


def run(image, files, args, data=b'', limit=131072):
    # Folder contains only preselected text files. Nothing is copied back from a container.
    with tempfile.TemporaryDirectory() as folder:
        root = Path(folder).resolve()
        for key, text in files.items():
            dest = root / key
            if not re.fullmatch(r'[A-Za-z0-9_.\-/]+',key) or '..' in key or key.startswith('/'):
                raise ValueError('Unsafe path')
            dest.parent.mkdir(parents=True, exist_ok=True)
            for parent in dest.parents:
                if parent == root:
                    break
                parent.chmod(0o755)
            dest.write_text(text, encoding='utf8')
            dest.chmod(0o444)
        root.chmod(0o755)
        name = 'verify-' + uuid.uuid4().hex
        with tempfile.TemporaryFile() as inp:
            inp.write(data)
            inp.seek(0)
            proc = sp.Popen(command(image,root,name)+args, stdin=inp, stdout=sp.PIPE, stderr=sp.STDOUT)
            import threading
            timed_out = threading.Event()
            def stop():
                timed_out.set()
                proc.kill()
            timer = threading.Timer(45, stop)
            timer.start()
            try:
                output = proc.stdout.read(limit+1)
                if len(output) > limit:
                    raise ValueError('Output budget exceeded')
                if proc.wait(timeout=5) or timed_out.is_set():
                    raise ValueError('Sandbox error: '+repr(output[:1200]))
                return output
            finally:
                timer.cancel()
                if proc.poll() is None or timed_out.is_set():
                    proc.kill()
                    sp.run(['docker','rm','-f',name],capture_output=True,timeout=10)
                proc.wait()
                proc.stdout.close()


def verify(profile, base, candidate, target, image, examples=(), advisory=False):
    inputs, n_old = profile.validate(base, candidate, target)
    files = {'subject.ts':candidate[profile.CODE],
             'tsconfig.json':(HERE/'strict.json').read_text()}
    run(image,files,['tsc','-p','tsconfig.json'])
    run(image,files,['node','/opt/lint.cjs','subject.ts',*profile.ALLOWED_CALLS])
    rows = inputs + profile.corpus()
    count = len(rows) - len(inputs)
    args = ['node','--disable-proto=throw','--input-type=module','-e',profile.DRIVER]

    def evaluate(source, batch):
        raw = run(image,{'subject.ts':source},args,json.dumps(batch).encode())
        results = json.loads(raw)
        if type(results) is not list or len(results) != len(batch):
            raise ValueError('Missing results')
        return results

    results = evaluate(candidate[profile.CODE], rows)
    for i, (row, value) in enumerate(zip(rows, results)):
        if json.dumps(value,sort_keys=True) != json.dumps(profile.oracle(row, target),sort_keys=True):
            raise ValueError(f'Contract failed at {i}: {row!r}, got {repr(value)[:100]}')
    stats=dict(cases=len(inputs), external=count, red_green=target, image=image)
    if examples:
        try:
            values=evaluate(candidate[profile.CODE],[e['input'] for e in examples])
            for example,actual in zip(examples,values):
                if json.dumps(example['expected'],sort_keys=True)!=json.dumps(actual,sort_keys=True):
                    raise ValueError('Requirement failed: '+example['id'])
        except ValueError as exc:
            if not advisory:
                raise
            stats['requirement_warning']='Failed extra requirement checks'
    if target:
        before = evaluate(base[profile.CODE],inputs[n_old:])
        if not any(json.dumps(v,sort_keys=True) != json.dumps(profile.oracle(row),sort_keys=True) for v,row in zip(before,inputs[n_old:])):
            raise ValueError('No real regression demonstrated')
    return stats
