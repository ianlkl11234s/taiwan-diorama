import json
from pathlib import Path
import subprocess
import sys
import unittest
from PIL import Image, ImageChops

ROOT=Path(__file__).resolve().parents[2]


class Review(unittest.TestCase):
    def test_queue_excludes_source_checks_and_previous_frames(self):
        queue=subprocess.check_output([sys.executable,'scripts/building-evidence/release/batch.py',
                                       '--limit','400'],cwd=ROOT,text=True).strip()
        ids=set(queue.split(',')) if queue else set()
        reviewed=set()
        for file in (ROOT/'docs/building-evidence').glob('hills-*.jsonl'):
            if file.stem.removeprefix('hills-').isdigit():
                reviewed.update(json.loads(line)['site']['name'] for line in file.read_text().splitlines())
        self.assertFalse(ids&reviewed)
        self.assertEqual(len(ids|reviewed),219)

    def test_release_records(self):
        subprocess.run([sys.executable,'scripts/building-evidence/release/verify.py'],
                       cwd=ROOT,check=True,capture_output=True)

    def test_comparison_pairs(self):
        folder=ROOT/'public/building-review'
        for key in ['f008','f335','f175','f105','f124','f158']:
            for n in range(3):
                a,b=[Image.open(folder/f'{key}-{n}-{side}.webp').convert('RGB')
                     for side in ['before','after']]
                self.assertEqual(a.size,(960,720))
                self.assertEqual(b.size,a.size)
                self.assertIsNotNone(ImageChops.difference(a,b).getbbox())
