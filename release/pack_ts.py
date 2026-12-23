"""Repack the pinned npm TypeScript distribution for offline, in-memory checks."""
import gzip, json, pathlib, sys
p=pathlib.Path(sys.argv[1])
assert json.loads((p/'package.json').read_text())['version']=='5.9.3'
dest=pathlib.Path(__file__).parents[1]/'internal'/'audit'/'ts'
dest.mkdir(exist_ok=True)
for f in ['LICENSE.txt','ThirdPartyNoticeText.txt']:
    (dest/f).write_text('\n'.join(line.rstrip() for line in (p/f).read_text().splitlines()).rstrip()+'\n')
lib=p/'lib'
(dest/'typescript.js.gz').write_bytes(gzip.compress((lib/'typescript.js').read_bytes(),mtime=0))
libs={f.name:f.read_text() for f in sorted(lib.glob('lib.*.d.ts')) if f.name.startswith(('lib.es','lib.decorators'))}
(dest/'libs.json.gz').write_bytes(gzip.compress(json.dumps(libs).encode(),mtime=0))
