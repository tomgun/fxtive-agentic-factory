"""Build both Mac executables using the Go toolchain; combine without changing either slice."""
from pathlib import Path
import hashlib, os, struct, subprocess as sp, tempfile, zipfile, stat, sys
dest=Path(sys.argv[1]).absolute()
dest.mkdir(parents=True,exist_ok=True)
root=Path(__file__).resolve().parents[1]
def universal(target):
    slices=[]
    def align(n):
        return (n+16383)&~16383
    with tempfile.TemporaryDirectory() as d:
        for arch in ['amd64','arm64']:
            output=Path(d)/'fxtive'
            sp.run(['go','build','-trimpath','-buildvcs=false','-ldflags=-s -w','-o',output,target],cwd=root,
                    env=dict(os.environ,GOOS='darwin',GOARCH=arch,CGO_ENABLED='0'),check=True)
            data=output.read_bytes()
            magic,cpu,sub=struct.unpack_from('<III',data)
            assert magic==0xfeedfacf and cpu=={'amd64':0x1000007,'arm64':0x100000c}[arch]
            slices.append((cpu,sub,data))
    fat=bytearray(struct.pack('>II',0xcafebabe,2))
    offset=align(48)
    for cpu,sub,data in slices:
        fat+=struct.pack('>IIIII',cpu,sub,offset,len(data),14)
        offset=align(offset+len(data))
    for i,(cpu,sub,data) in enumerate(slices):
        offset=struct.unpack_from('>I',fat,16+i*20)[0]
        fat+=b'\0'*(offset-len(fat))
        fat+=data
        assert fat[offset:offset+len(data)]==data
    return bytes(fat)
fat=universal('.')
checker=universal('./cmd/eng-check')
binary=dest/'fxtive'
binary.write_bytes(fat)
binary.chmod(0o755)
sha=hashlib.sha256(fat).hexdigest()
archive=dest/'Fxtive-0.12.0-mac-universal.zip'
with zipfile.ZipFile(archive,'w') as z:
    extra=[('Avaa.command',(root/'release/Avaa.command').read_bytes()),('fxtive-check',checker),('LAATU-0.6.md',(root/'LAATU-0.6.md').read_bytes())]
    extra += [(n,(root/n).read_bytes()) for n in ['ALOITA-0.12.md','ALOITA-0.11.md','examples/command_client.py','ALOITA-0.10.md','ALOITA-0.9.md','capture/factory.mjs','YDIN-0.8.md','STUDIO-0.7.md', 'capture/package.json', 'capture/package-lock.json', 'capture/capture.mjs', 'capture/all.mjs', 'capture/check.mjs']]
    extra += [('TS-'+n,(root/'internal/audit/ts'/n).read_bytes()) for n in ('LICENSE.txt','ThirdPartyNoticeText.txt')]
    for name,payload in extra+[('fxtive',fat),('PIKAKEHITYS.md',(root/'PIKAKEHITYS.md').read_bytes()),('ALOITA.md',(root/'ALOITA.md').read_bytes()),('GO-LICENSE.txt',(root/'release/GO-LICENSE.txt').read_bytes()),('SHA256SUMS',(sha+'  fxtive\n'+hashlib.sha256(checker).hexdigest()+'  fxtive-check\n').encode())]:
        entry=zipfile.ZipInfo('fxtive-mac/'+name,(2026,12,23,0,0,0))
        entry.create_system=3
        entry.external_attr=(stat.S_IFREG | (0o755 if name in ('fxtive','fxtive-check','Avaa.command') else 0o644))<<16
        z.writestr(entry,payload,compress_type=zipfile.ZIP_DEFLATED)
print(sha,'fxtive')
print(hashlib.sha256(archive.read_bytes()).hexdigest(),archive.name)
