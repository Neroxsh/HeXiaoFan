"""Build and verify the local campus artifact. Includes locked production dependencies. No deployment."""
import subprocess, tempfile, shutil, os
import hashlib
import json
import zipfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'cloudfunctions' / 'campus'
DEST = ROOT / 'deploy' / 'campus.zip'
FILES = ('access.js','registry.js','identity.js','browse.js','changes.js','cloud-config.js','config.json','domain.js','desktop.js','directory.js','universities.js','index.js','media.js',
         'package-lock.json','package.json','plans.js','table.js','ratings.js','seed.json','settings.js','venue-types.js')
def main():
    assert json.loads((SRC/'package.json').read_text('utf8'))['main']=='index.js'
    assert {p.name for p in SRC.glob('*.js')} == {p for p in FILES if p.endswith('.js')}
    for f in FILES:
        if f.endswith('.js'):
            assert not any(x in (SRC/f).read_text('utf8') for x in ['recognizeMeal','HXF_MEAL_', 'experiments/']), f
    temp=DEST.with_suffix('.zip.tmp')
    node = ROOT/'node_modules/node-win-x64/bin/node.exe'
    npm = shutil.which('npm.cmd' if os.name=='nt' else 'npm')
    with tempfile.TemporaryDirectory(prefix='campus-') as tmp:
        stage=Path(tmp)
        for name in ('package.json','package-lock.json'):
            shutil.copyfile(SRC/name,stage/name)
        subprocess.run([npm,'ci','--prefer-offline','--ignore-scripts','--omit=dev','--no-fund','--no-audit','--fetch-retries=1','--os=linux','--cpu=x64'],cwd=stage,check=True)
        entries={f:SRC/f for f in FILES}
        for path in sorted((stage/'node_modules').rglob('*')):
            if not path.is_file() or '.bin' in path.parts or path.name=='.package-lock.json':
                continue
            if path.is_symlink() or path.suffix.lower() in ('.node','.exe','.dll','.so','.pem','.key') or path.name in ('.env','.npmrc'):
                raise ValueError(path)
            entries[path.relative_to(stage).as_posix()]=path
        with zipfile.ZipFile(temp,'w') as z:
            for f,path in entries.items():
                info=zipfile.ZipInfo(f,(2026,12,15,0,0,0))
                info.create_system=3
                info.external_attr=0o100644 << 16
                z.writestr(info,path.read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
        assert temp.stat().st_size < 50000000
        unpacked=stage/'verify'
        with zipfile.ZipFile(temp) as z:
            assert z.testzip() is None and tuple(z.namelist())==tuple(entries)
            for f in FILES:
                assert z.read(f)==(SRC/f).read_bytes()
            z.extractall(unpacked)
        # Require the archived dependencies only, with no parent node_modules fallback.
        shutil.rmtree(stage/'node_modules')
        smoke="""const assert=require('node:assert/strict');
const cloud=require('wx-server-sdk');
assert(require.resolve('wx-server-sdk').startsWith(process.cwd()));
assert.equal(typeof require('./index.js').main,'function');
assert.equal(require('./node_modules/@cloudbase/node-sdk/package.json').version,'4.2.2');
const client=cloud.createNewInstance({env:require('./cloud-config').ENV_ID,user:{event:{},context:{}}});

console.log(process.version,'campus.main and SDK OK'); process.exit(0);"""
        subprocess.run([str(node) if node.exists() else 'node','-e',smoke],cwd=unpacked,env={**os.environ,'NODE_PATH':''},timeout=40,check=True)
    temp.replace(DEST)
    print('Verified',len(entries),'files,',DEST.stat().st_size,'bytes SHA256',hashlib.sha256(DEST.read_bytes()).hexdigest())
if __name__=='__main__':
    main()
