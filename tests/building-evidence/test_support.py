"""Check the independent second-pass ledger and the safety of the screening join."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts/building-evidence/support'))
import report_review


class Support(unittest.TestCase):
    def test_join_requires_same_key_and_removes_all_conflicts(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(report_review,'OUT',Path(temp)):
            def save(name,data):
                (Path(temp)/name).write_text(json.dumps(data)+'\n')
            row=dict(id=1000,index=12,frame='f002')
            save('verified.json',dict(extra=1))
            save('campus.jsonl',dict(**row,status='host-tint-only'))
            save('campus.json',dict(counts={'host-tint-only':1}))
            save('overlays.jsonl',dict(frame='f002',edits=[row]))
            for reason in ('unchanged','base','addition','replaced','settlement-review'):
                save('streets.jsonl',dict(**row,reason=reason))
                save('streets.json',dict(counts={reason:1}))
                result=report_review.screening()
                self.assertEqual(result['edits'],int(reason=='unchanged'))
            save('streets.jsonl',dict(row,frame='f003',reason='settlement-review'))
            with self.assertRaises(ValueError):
                report_review.screening()

    def test_second_pass_inventory(self):
        docs=ROOT/'docs/building-evidence'
        status=json.loads((docs/'support-results.json').read_text())
        first=json.loads((docs/'summary.json').read_text())
        rows=[json.loads(line) for line in (docs/'support-progress.jsonl').read_text().splitlines()]
        qa,verified=status['qa'],status['replay']
        self.assertEqual(len({r['frame'] for r in rows}),qa['frames'])
        self.assertEqual(sum(r['reviewed'] for r in rows),qa['reviewed'])
        for r in rows:
            self.assertEqual(r['fit']+sum(r['held'].values()),r['reviewed'])
        self.assertEqual(sum(r['fit'] for r in rows),verified['extra'])
        self.assertEqual(verified['baseline'],first['qa']['overlays'])
        self.assertEqual(verified['extra']+verified['remainingRoofs'],qa['reviewed'])
        self.assertEqual(sum(qa['topology'].values()),qa['reasons']['topology'])
        self.assertEqual(qa['reasons']['fit'],sum(qa['equipment'].values()))
        self.assertEqual(verified['remainingEdits'],0)
        for stage in ('campus','streets'):
            self.assertEqual(sum(status[stage]['counts'].values()),verified['extra'])
        self.assertLessEqual(status['screened']['edits'],status['streets']['counts']['unchanged'])
        checks=[json.loads(r) for r in (docs/'screened-progress.jsonl').read_text().splitlines()]
        self.assertEqual(sum(r['screened'] for r in checks),status['screened']['edits'])
        for old,new in zip(rows,checks,strict=True):
            self.assertEqual(old['frame'],new['frame'])
            self.assertEqual(old['fit'],sum(new['campus'].values()))
            self.assertEqual(old['fit'],sum(new['streets'].values()))
            self.assertLessEqual(new['screened'],new['streets'].get('unchanged',0))
        reviews=json.loads((docs/'support-review.json').read_text())
        cases=status['visual']['cases']
        self.assertEqual(set(cases),set(reviews))
        for key,r in reviews.items():
            for k in ('id','capture','checkpoint'):
                self.assertEqual(r[k],cases[key][k])
            self.assertEqual(cases[key]['viewerIndex'],r['viewer'])
            self.assertTrue(all(r[v] for v in ['top','angle','far']))
            self.assertGreater(cases[key]['pixels']['top'],0)
