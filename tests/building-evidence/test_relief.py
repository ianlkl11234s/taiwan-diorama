from pathlib import Path
import subprocess
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]


class ReliefReport(unittest.TestCase):
    # Earlier workflows also have modules named report and capture. Run
    # the isolated command in its actual import environment.
    def check_script(self, code):
        subprocess.run([sys.executable,'-c',"""
import sys
sys.path.insert(0,'scripts/building-evidence/relief')
import report
"""+code],cwd=ROOT,check=True)

    def test_catch_stale_height_and_images(self):
        self.check_script("""
import compare, tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    compare.WORK=root
    dem=root/'terrain'/'12-3000-1700.png'
    dem.parent.mkdir()
    dem.write_bytes(b'altitude')
    shot=root/'test.png'
    shot.write_bytes(b'capture')
    compare.write(root/'checkpoint.json',dict(tag='data',images={shot.name:compare.digest(shot)},
        elevation={dem.name:compare.digest(dem)}))
    assert compare.valid(root,'data')
    assert not compare.valid(root,'changed')
    dem.write_bytes(b'new')
    assert not compare.valid(root,'data')
    dem.write_bytes(b'altitude')
    shot.write_bytes(b'changed')
    assert not compare.valid(root,'data')
""")

    def test_reject_incomplete_review_and_centroid_regression(self):
        self.check_script("""
d=dict(shots={k:dict(images=[dict(calls=1)]*2) for k in report.LABELS},tag='x',
    elevation={'tile':'sha'},walls=[],hold=[],edits=[],metrics=[dict(terrainTriangles=10)]*2,
    images={f'{k}-{v}.png':'proof' for k in report.LABELS for v in ('before','after')})
proof=report.inspect(d)
d['images']['top-after.png']='other'
assert report.inspect(d)!=proof
for bad in [{**d,'shots':{}},{**d,'images':{}},{**d,'edits':[dict(samples=[[1,2]])]}]:
    try:
        report.inspect(bad)
    except ValueError:
        continue
    raise AssertionError('Invalid review accepted')
""")

    def test_scope_and_holdout(self):
        self.check_script("""
s=list(report.sites(report.HILLS+report.HOLDOUT+report.SPECIAL))
assert len(s)==17
assert len({r['name'] for r in s})==17
assert all(r['batch'] for r in s[:12])
assert all(not r['batch'] for r in s[12:])
""")
