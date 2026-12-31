import contextlib
import io
import json
from pathlib import Path
import re
import sys
import tempfile
from types import SimpleNamespace
from unittest import TestCase, mock

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts/building-evidence'))
import run

def args(**kwargs):
    default=dict(point=None,region=None,batch=None,place=None,frames=None,holdout=False,all=False,
                 research=False,visual=False,visual_only=False,type=None,resume=True,serve=False,running=False)
    return SimpleNamespace(**{**default,**kwargs})

class Workflow(TestCase):
    def test_selectors(self):
        cases=run.select(args())
        reserve=run.select(args(holdout=True))
        queue=run.select(args(all=True))
        self.assertEqual((len(cases),len(reserve),len(queue)),(12,3,400))
        self.assertEqual(len({s['name'] for s in cases+reserve+queue}),415)
        self.assertEqual(run.select(args(place='竹山'))[0]['name'],'zhushan')
        self.assertEqual(run.select(args(region='台北市')),run.select(args(region='臺北市')))
        self.assertEqual(run.select(args(point=(120.2,23.1,500)))[0]['size_m'],1000)
        with self.assertRaises(ValueError): run.select(args(point=(120,24,0)))
        with self.assertRaises(KeyError): run.select(args(frames='../not-found'))
        self.assertEqual([s['name'] for s in run.select(args(frames='f105,f108,f105'))],['f105','f108'])

    def test_resume_and_invalidation(self):
        a=args(frames='f105',type='row')
        with tempfile.TemporaryDirectory() as work, mock.patch.object(run,'WORK',Path(work)), \
                mock.patch.object(run,'prepare',return_value='test'), \
                mock.patch.object(run,'generator_version',return_value='v1'), \
                mock.patch.object(run,'start',side_effect=RuntimeError('rebuild')) as start, \
                contextlib.redirect_stdout(io.StringIO()):
            folder=Path(work)/'runs/row/f105'
            stamp=folder/'checkpoint.json'
            meta=dict(site=run.select(a)[0],data='test',generator='v1',kind='row',views=run.VIEWS,
                      viewport=list(run.SIZE),quality=run.digest(run.HERE/'audit.js')[:16],audit=True,visual=False)
            for name in ('issues.json','overlay.json','audit.json'): run.write(folder/name,[])
            run.write(stamp,meta)
            run.run(a)
            start.assert_not_called()
            for changed in [dict(data='new'),dict(generator='new'),dict(quality='old'),dict(incomplete=True),
                            dict(kind=None),dict(site={}),dict(viewport=[32,32])]:
                run.write(stamp,{**meta,**changed})
                with self.assertRaisesRegex(RuntimeError,'rebuild'): run.run(a)
            run.write(stamp,meta)
            a.visual_only=True
            with self.assertRaisesRegex(RuntimeError,'rebuild'): run.run(a)
            a.visual_only=False
            (folder/'audit.json').unlink()
            with self.assertRaisesRegex(RuntimeError,'rebuild'): run.run(a)

    def test_skill_layout(self):
        skill=ROOT/'.agents/skills/taiwan-building-refinement'
        text=(skill/'SKILL.md').read_text()
        _,meta,body=text.split('---',2)
        self.assertIn('name: '+skill.name,meta)
        self.assertRegex(meta,'description: .+')
        self.assertIn('$'+skill.name,(skill/'agents/openai.yaml').read_text())
        self.assertEqual([int(n) for n in re.findall(r'^(\d+)\. ',body,re.M)],list(range(1,15)))
        for ref in re.findall(r'\]\((references/[^)]+)\)',body):
            self.assertTrue((skill/ref).is_file(),ref)
        self.assertGreaterEqual(len(list((skill/'references').glob('*.md'))),6)
        self.assertTrue((ROOT/'scripts/building-evidence/run.py').is_file())

    def test_published_ledger_consistency(self):
        docs=ROOT/'docs/building-evidence'
        summary=json.loads((docs/'summary.json').read_text())
        ledger=[json.loads(row) for row in (docs/'progress.jsonl').read_text().splitlines()]
        queue=[row for row in ledger if row['batch']]
        self.assertEqual(len(set(row['id'] for row in queue)),summary['frames'])
        self.assertEqual(sum(row['audit'] for row in queue),summary['qa']['frames'])
        for level in ['probable','unknown','confirmed']:
            self.assertEqual(sum(row[level] for row in queue),summary['confidence'][level])
        self.assertEqual(sum(row['verifiedInReplay'] for row in queue),summary['verifiedInReplay'])
        self.assertEqual(sum(row['overlay'] for row in queue),summary['qa']['overlays'])
        self.assertTrue(all(row['verifiedInReplay']<=row['overlay']<=row['confirmed'] for row in queue))
        official=json.loads((docs/'tc114.json').read_text())
        self.assertEqual(sum(len(b['edits']) for b in official['frames']),summary['patches']['void'])
        reviews=json.loads((docs/'visual-review.json').read_text())
        for r in ledger:
            if r['visual']!='reviewed': continue
            review=reviews[r['id']]
            self.assertEqual(review['data'],r['data'])
            self.assertEqual(review['generator'],r['generator'])
            self.assertEqual(review['site']['bbox'],r['bbox'])
            self.assertTrue(all(review[k] for k in ('top','angle','far','notes')))
            self.assertRegex(review['capture'],r'^[0-9a-f]{64}$')
