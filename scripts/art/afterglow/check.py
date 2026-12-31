"""Topology smoke tests, using tracked packs and no external requests."""
from pathlib import Path
import json,sys,subprocess,tempfile
for pack in sorted(Path('data/packs').iterdir()):
    if not pack.is_dir():continue
    with tempfile.TemporaryDirectory() as folder:
        payload={key:json.loads((pack/(key+'.json')).read_text()) for key in ['meta','roads','buildings']}
        (Path(folder)/'local.json').write_text(json.dumps(payload))
        print(pack.name,flush=True)
        subprocess.run([sys.executable,str(Path(__file__).with_name('routes.py')),folder],check=True)
