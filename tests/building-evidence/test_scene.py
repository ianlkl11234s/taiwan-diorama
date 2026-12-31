"""Check that a visually unchanged or incomplete frame cannot approve itself."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

BASE=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(BASE/'scripts/building-evidence/scene'))
from inspect_scene import verify, digest, observe


class SceneReview(unittest.TestCase):
    def test_pairs_and_supplementary_shots(self):
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory)
            images={}
            shots={}
            for label in ['42','42-detail','angle','reverse','far']:
                for mode in ['before','after']:
                    path=folder/f'{label}-{mode}.png'
                    path.write_bytes(b'image')
                    images[path.name]=digest(path)
                shots[label]=dict(camera=[0]*6,changed=0,images=[dict(calls=1,triangles=30)]*2)
            cp=dict(site=dict(name='f001'),active=[dict(original=42,id=87)],images=images,shots=shots,tag='a')
            args=dict(row=dict(bundle=dict(edits=[dict(index=42,id=87)])),probe=None)
            job=cp['site'],args,'a'
            old=verify(cp,folder,job)
            shots['42']['camera'][1]=1
            self.assertNotEqual(old,verify(cp,folder,job))
            with self.assertRaises(ValueError):
                verify(cp,folder,(*job[:-1],'b'))
            shots.pop('reverse')
            with self.assertRaises(ValueError):
                verify(cp,folder,job)

    def test_explicit_observation_required(self):
        with self.assertRaises(ValueError):
            observe(['f999'],[],[],{},{})

    def test_ledger(self):
        docs=BASE/'docs/building-evidence'
        frames=set(json.loads((docs/'scene-inputs.json').read_text()))
        cohort=[json.loads(line) for line in (docs/'cohort-progress.jsonl').read_text().splitlines()]
        self.assertEqual(frames,{r['frame'] for r in cohort})
        self.assertEqual(len(cohort),len(frames))

    def test_full_scene_coverage_and_release_totals(self):
        docs=BASE/'docs/building-evidence'
        summary=json.loads((docs/'scene-results.json').read_text())
        conflicts=json.loads((docs/'scene-conflicts.json').read_text())
        tips=json.loads((docs/'scene-bevel.json').read_text())
        progress=[json.loads(s) for s in (docs/'scene-progress.jsonl').read_text().splitlines()]
        rows={r['frame']:r for r in progress}
        self.assertEqual(set(rows),set(json.loads((docs/'scene-inputs.json').read_text())))
        self.assertEqual(len(rows),summary['framesCaptured'])
        self.assertEqual(sum(bool(r['roofs']) for r in progress),summary['counts']['frames'])
        approved={r['frame']+'-'+str(e[0]):e[1] for r in progress for e in r['roofs']}
        prior=json.loads((docs/'support-review.json').read_text())
        expected={k:r['id'] for k,r in prior.items()}
        for line in (docs/'cohort-progress.jsonl').read_text().splitlines():
            row=json.loads(line)
            expected.update({row['frame']+'-'+str(r['original']):r['id']
                             for r in row['results'] if r['status']=='reviewed'})
        self.assertEqual(approved,expected)
        self.assertEqual(len(set(approved.values())),summary['counts']['attachments'])
        self.assertFalse(approved.keys() & conflicts.keys())
        self.assertEqual(set(conflicts),set(json.loads((docs/'cohort-diagnostics.json').read_text())['isolated']))
        for c in conflicts.values():
            if c['status']=='isolated':
                self.assertLessEqual(c['remaining'],1e-7)
                self.assertGreater(c['vertical'],0)
                self.assertGreater(c['pixels']['section'],0)
        for k,v in tips.items():
            for proposal in v['proposed']:
                self.assertEqual(approved[k+'-'+str(proposal['original'])],proposal['id'])
        self.assertEqual(sum(r['images'] for r in progress),summary['counts']['images'])
        self.assertEqual(sum(v['images'] for v in tips.values()),summary['counts']['bevelImages'])
        self.assertEqual(summary['totalImages'],sum(v for k,v in summary['counts'].items() if k.lower().endswith('images')))
