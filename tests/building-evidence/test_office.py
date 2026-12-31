"""Check the reproducible pose manifest without requiring the large tile cache."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]


class OfficeReview(unittest.TestCase):
    def test_pose_manifest(self):
        script = """
import sys, json
sys.path.insert(0,'scripts/building-evidence/office')
import gallery
print(json.dumps([gallery.POSES,gallery.TITLES]))
"""
        poses,titles = json.loads(subprocess.check_output([sys.executable,'-c',script],cwd=ROOT))
        self.assertEqual(len(set(titles)),14)
        self.assertEqual(len(poses),14)
        self.assertEqual(len(set(tuple(p) for p in poses.values())),14)
        self.assertEqual({int((a+22.5)%360//45) for a,*_ in list(poses.values())[:8]},set(range(8)))
        self.assertGreater(poses['09-plan'][1],85)
        self.assertGreater(poses['14-city'][2],400)

    def test_review_locked_to_code_and_images(self):
        from hashlib import sha256
        progress = json.loads((ROOT/'docs/building-evidence/office-progress.json').read_text())
        for file,fingerprint in progress['version']['office'].items():
            data = (ROOT/'scripts/building-evidence/office'/file).read_bytes()
            self.assertEqual(sha256(data).hexdigest(),fingerprint)
        self.assertEqual(len(progress['shots']),14)
        for key,shot in progress['shots'].items():
            self.assertTrue(shot['note'])
            self.assertEqual(set(shot['files']),{key+'-before.png',key+'-after.png'})
            self.assertEqual(len(set(shot['files'].values())),2)
            self.assertEqual(shot['roofSkinExcluded'],4)
            self.assertEqual(shot['images'][0]['calls'],shot['images'][1]['calls'])
        for part in [progress['office'],*progress['office']['sections']]:
            self.assertGreater(part['afterIoU'],.99999)
