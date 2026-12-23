"""Cross-compile the same eng executable for Linux VPS use."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
dest = Path(sys.argv[1]).absolute()
dest.mkdir(parents=True, exist_ok=True)
archive = dest / 'Fxtive-0.12.0-linux.zip'
with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED) as z:
    sums = []
    for arch in ['amd64','arm64']:
        for name,target in [('fxtive','.'),('fxtive-check','./cmd/eng-check')]:
            output = Path(tmp)/(name+'-'+arch)
            subprocess.run(['go','build','-trimpath','-buildvcs=false','-ldflags=-s -w','-o',output,target],
                           cwd=root, env=dict(os.environ,GOOS='linux',GOARCH=arch,CGO_ENABLED='0'), check=True)
            z.write(output,'fxtive-linux/'+output.name)
            sums.append(hashlib.sha256(output.read_bytes()).hexdigest()+'  '+output.name)
    z.writestr('fxtive-linux/SHA256SUMS','\n'.join(sums)+'\n')
    z.write(root/'release/GO-LICENSE.txt','fxtive-linux/GO-LICENSE.txt')
    z.write(root/'PIKAKEHITYS.md','fxtive-linux/PIKAKEHITYS.md')
    z.write(root/'LAATU-0.6.md','fxtive-linux/LAATU-0.6.md')
    for n in ['ALOITA-0.12.md','ALOITA-0.11.md','examples/command_client.py','ALOITA-0.10.md','ALOITA-0.9.md','capture/factory.mjs','YDIN-0.8.md','STUDIO-0.7.md', 'capture/package.json', 'capture/package-lock.json', 'capture/capture.mjs', 'capture/all.mjs', 'capture/check.mjs']:
        z.write(root/n,'fxtive-linux/'+n)
    for n in ('LICENSE.txt','ThirdPartyNoticeText.txt'):
        z.write(root/'internal/audit/ts'/n,'fxtive-linux/TS-'+n)
print(archive)
