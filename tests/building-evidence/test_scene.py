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
