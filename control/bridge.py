"""A single-use request on a dedicated, untrusted VM share."""
import json
import os
from pathlib import Path
import stat
import time
import uuid


def small(path, size=32000):
    fd = os.open(path,os.O_NOFOLLOW|os.O_NONBLOCK|os.O_RDONLY)
    with os.fdopen(fd,'rb') as f:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink!=1:
            raise ValueError('Expected a regular file')
        data=f.read(size+1)
        if len(data)>size:
            raise ValueError('Oversized VM response')
        return data.decode()


def ready(root,engine):
    if root.is_symlink() or small(root/'guest.py',16000)!=Path(__file__).with_name('guest.py').read_text():
        raise ValueError('Unexpected guest code. Create a fresh exchange.')
    beat=json.loads(small(root/'alive.json',1024))
    if abs(time.time()-beat['at'])>15 or engine not in beat['engines']:
        raise ValueError('No fresh heartbeat for selected CLI')


def request(root,engine,prompt,timeout=690):
    ready(root,engine)
    name = root/uuid.uuid4().hex
    target = name.with_suffix('.request')
    tmp = name.with_suffix('.pending')
    with tmp.open('x') as f:
        json.dump({'engine':engine,'prompt':prompt},f)
    tmp.replace(target)
    try:
        end=time.monotonic()+timeout
        while time.monotonic()<end:
            if name.with_suffix('.error').exists():
                raise RuntimeError('Guest stopped. Check login, CLI version and limits in VM.')
            answer = name.with_suffix('.answer')
            try:
                raw=small(answer)
            except FileNotFoundError:
                time.sleep(1)
                continue
            answer.unlink()
            return raw
        raise TimeoutError('VM deadline reached. Check the VM before retrying.')
    finally:
        target.unlink(missing_ok=True)
