"""Export only committed files with an initializer manifest, no Git history."""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
dest = Path(sys.argv[1]).absolute()
dest.mkdir(parents=True, exist_ok=True)
bundle = dest / 'Fxtive-0.12.0-source.zip'
raw = subprocess.check_output(['git', 'archive', '--format=zip', '--prefix=Fxtive/', 'HEAD'], cwd=root)
with zipfile.ZipFile(io.BytesIO(raw)) as archive:
    manifest = {n.removeprefix('Fxtive/'): hashlib.sha256(archive.read(n)).hexdigest()
                for n in archive.namelist() if not n.endswith('/')}
    if not {'dev', 'AGENTS.md', 'NEXT.md', 'CLAUDE.md'} <= manifest.keys():
        raise SystemExit('Missing developer handoff')
bundle.write_bytes(raw)
with zipfile.ZipFile(bundle, 'a', compression=zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('Fxtive/SOURCE-MANIFEST.json', json.dumps(manifest, sort_keys=True, indent=2))
print(bundle)
