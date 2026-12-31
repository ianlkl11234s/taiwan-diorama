import io
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
DOC = ROOT / 'docs/building-evidence'
sys.path.insert(0, str(ROOT / 'scripts/building-evidence/release'))
import road_queue


class RoadReview(unittest.TestCase):
    def test_queue_includes_every_hold_and_no_unreviewed_edits(self):
        raw = list(map(json.loads, (DOC / 'road-review.jsonl').read_text().splitlines()))
        out = io.StringIO()
        road_queue.write(out, raw)
        self.assertEqual(out.getvalue(), (DOC / 'road-queue.csv').read_text())
        actual = {(frame, int(ident)) for frame, *rest in road_queue.groups(raw)
                  for ident in rest[-3].split()}
        self.assertEqual(actual, {(v['frame'], v['id']) for v in raw if v['action'] == 'hold'})
        self.assertTrue(all(v['action'] in ('hold', 'review-only') for v in raw))

    def test_regression_examples(self):
        rows = {(r['frame'],r['bid']):r for r in map(json.loads,(DOC/'road-review.jsonl').read_text().splitlines())}
        for key in [('f192',939),('f192',1234),('f192',3012)]:
            self.assertEqual(rows[key]['match'],'pack-only')
            self.assertEqual(rows[key]['model'],'edge')
        self.assertEqual(rows['f115',1373]['match'],'different-class')
        self.assertEqual(rows['f073',320]['raw'],'edge')
        self.assertEqual(rows['f131',391]['raw'],'crossing')
        for key in [('f124',214),('f158',49)]:
            self.assertEqual(rows[key]['match'],'clear')

    def test_missing_source_ids_do_not_form_a_single_group(self):
        rows = [dict(frame='f001', bid=b, id=10+b, source=[], match='unknown',
                     action='hold', place='Test') for b in [1, 2]]
        self.assertEqual(len(list(road_queue.groups(rows))), 2)

    def test_generated_only_stages(self):
        rows = {(r['frame'], r['bid']): r for r in map(
            json.loads, (DOC / 'road-trace.jsonl').read_text().splitlines())}
        for key in [('f013', 353), ('f020', 104), ('f137', 715)]:
            self.assertEqual(rows[key]['action'], 'hold')
            self.assertEqual(rows[key]['candidates'], 1)
        self.assertEqual(rows['f013',353]['vertices'], [4, 2])
        self.assertEqual(rows['f013',353]['tileFootprint'], [None, 4.16, 4.58])
        self.assertEqual(rows['f013',353]['generatedFootprint'], [0.87, 4.64, 5.05])
        self.assertEqual(rows['f020',104]['generatedFootprint'], [None, None, 0.02])
        self.assertEqual(rows['f137',715]['tileFootprint'], [None] * 3)
        self.assertEqual(rows['f137',715]['generatedFootprint'], [0.07, 0.07, 0.02])

    def test_guard_record_refuses_overwrite(self):
        import subprocess
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'notes.json'
            path.write_text(json.dumps({'f198': 'do not overwrite'}))
            cmd = [sys.executable, ROOT/'scripts/building-evidence/release/guard_review.py', '--record', path]
            result = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('Use only unrecorded blocked frames', result.stderr)

    def test_uniform_wall_retry_keeps_the_target_and_records_both_poses(self):
        frames = {r['site']['name']: r for r in map(
            json.loads, (DOC / 'hills-7.jsonl').read_text().splitlines())}
        retry = frames['f228']['review']['retry']['wall-3096']
        self.assertEqual(retry['rejected'][0][3:5], retry['selected'][3:5])
        self.assertEqual(retry['selected'][1:3], [7, 2.2])

    def test_foot_diagnostic_is_not_a_visual_approval(self):
        record = json.loads((DOC / 'contact-review.json').read_text())['f327']
        self.assertAlmostEqual(record['probe']['clearance'], .156, places=3)
        self.assertEqual(record['probe']['samples'], 1101)
        for i in range(4):
            self.assertEqual(record['shots'][f'foot-{i}']['changed'], 0)
