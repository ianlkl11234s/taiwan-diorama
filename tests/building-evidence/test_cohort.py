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
