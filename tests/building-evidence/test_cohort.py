"""No network or browser needed for ledger and checkpoint regression checks."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts/building-evidence/cohort'))
import review


class TestCohort(unittest.TestCase):
    def test_partial_drift_and_missing_pair(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            bundle={'edits':[dict(index=1,id=20)]}
            job=(bundle,{}, {}, [1], 'a')
            views={v:dict(images=[{},{}],camera=[0]*6) for v in review.VIEWS}
            cp=dict(active=[dict(original=1,id=20)],held=[],pending=[1],shots={'1':views},
                    site={},tag='a',images={})
            for v in views:
                for mode in ('before','after'):
                    p=root/f'1-{v}-{mode}.png'
                    p.write_bytes(b'sample')
                    cp['images'][p.name]=hashlib.sha256(b'sample').hexdigest()
            path=root/'checkpoint.json'
            path.write_text(json.dumps(cp))
            review.verify(cp,job,root)
            with self.assertRaises(ValueError):
                review.verify(cp,job[:-1]+('b',),root)
            old=review.evidence(cp,'1')
            p.write_bytes(b'retake')
            with self.assertRaises(ValueError):
                review.verify(cp,job,root)
            cp['images'][p.name]=review.digest(p)
            self.assertNotEqual(old,review.evidence(cp,'1'))
            del cp['images'][p.name]
            path.write_text(json.dumps(cp))
            with self.assertRaises(ValueError):
                review.verify(cp,job,root)

    def test_notes_cannot_implicitly_approve_other_rows(self):
        with self.assertRaises(ValueError):
            review.observe(['f999-42'],[],{})

    def test_release_coverage_and_review_bindings(self):
        docs=ROOT/'docs/building-evidence'
        screened={row['frame']:row['screened'] for row in map(json.loads,(docs/'screened-progress.jsonl').read_text().splitlines()) if row['screened']}
        prior=json.loads((docs/'support-review.json').read_text())
        reviewed=set()
        examined=set()
        for stage in ['cohort','finish']:
            rows=list(map(json.loads,(docs/f'{stage}-progress.jsonl').read_text().splitlines()))
            summary=json.loads((docs/f'{stage}-results.json').read_text())
            observations=json.loads((docs/f'{stage}-review.json').read_text())
            self.assertEqual(len(set(r['frame'] for r in rows)),summary['frames'])
            self.assertEqual(sum(len(r['results']) for r in rows),summary['pending'])
            if stage=='cohort':
                self.assertEqual({r['frame']:len(r['prior'])+len(r['results']) for r in rows},screened)
                self.assertEqual({r['frame']+'-'+str(i) for r in rows for i in r['prior']},set(prior))
            expected=set()
            for row in rows:
                for item in row['results']:
                    key=row['frame']+'-'+str(item['original'])
                    if stage=='cohort':
                        self.assertNotIn(key,prior)
                        examined.add(key)
                    else:
                        self.assertIn(key,examined|set(prior))
                    if item['status']=='held':
                        self.assertIn('reason',item)
                        continue
                    expected.add(key)
                    record=observations[key]
                    self.assertRegex(record['capture'],r'^[0-9a-f]{64}$')
                    for name,table in zip(review.VIEWS,[review.TOP,review.ANGLE,review.FAR]):
                        self.assertIn(record[name],table.values())
                    if item['status']=='reviewed':
                        self.assertGreater(item['pixels']['top'],0)
                        self.assertNotEqual(record['top'],review.TOP['遮'])
                        if stage=='cohort':
                            reviewed.add(key)
            self.assertEqual(expected,set(observations))
            self.assertEqual(len(expected)*6+2*summary['counts']['detail'],summary['counts']['images'])

        assembly=json.loads((docs/'cohort-assembly.json').read_text())
        self.assertEqual(assembly['hosts'],len(reviewed)+len(prior))
        self.assertEqual(set(assembly['withheld']),expected-reviewed-set(prior))
        self.assertEqual(assembly['tips'],len(expected & (reviewed|set(prior))))
