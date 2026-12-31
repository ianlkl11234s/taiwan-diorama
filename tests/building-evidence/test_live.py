"""Offline integrity checks for the interactive roof exhibit and static fallback."""
import hashlib
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
RELEASE = ROOT / 'scripts/building-evidence/release'
PUBLIC = ROOT / 'public/building-review'


def load(path):
    return json.loads(path.read_text())


class Exhibit(unittest.TestCase):
    def test_approved_subset_and_photos(self):
        approved = {k: sorted(v[0] for v in rows)
                    for k, _, _, _, rows in load(RELEASE / 'approved.json')}
        sites = load(RELEASE / 'live/sites.json')
        docs = load(ROOT / 'docs/building-evidence/live-roofs.json')
        gallery = json.loads((PUBLIC / 'roofs/cases.js').read_text().strip()
                             .removeprefix('const roofCases=').removesuffix(';'))
        self.assertEqual(len({r['tag'] for r in docs.values()}), 1)
        self.assertEqual(list(docs), [s[0] for s in sites])
        self.assertEqual(list(docs), [s['id'] for s in gallery])
        for (key, city, name, host), item in zip(sites, gallery):
            record = docs[key]
            self.assertEqual((item['city'], item['name']), (city, name))
            self.assertEqual(record['notes'], item['notes'])
            self.assertGreater(record['packMs'], 0)
            self.assertGreater(record['readyMs'], record['packMs'])
            self.assertEqual(sorted(r['id'] for r in record['rows']), approved[key])
            focus = record['rows'][record['chosen']]
            self.assertEqual(focus['id'], host)
            self.assertTrue(all(r['removed'] > 0 for r in record['rows']))
            self.assertEqual(item['value'], format(focus['removed'], '.2f'))
            self.assertTrue((PUBLIC / 'thumbs' / (key + '.webp')).is_file())
            for i, label in enumerate(('block', 'roof', 'edge')):
                shot = record['shots'][label]
                a, b = shot['images']
                self.assertEqual(a['camera'], b['camera'])
                self.assertEqual([a['enabled'], b['enabled']], [False, True])
                self.assertTrue(item['notes'][i].strip())
                self.assertTrue(shot['bounds'])
                self.assertNotEqual(a['sha256'], b['sha256'])
                for state, row in zip(('before', 'after'), (a, b)):
                    data = (PUBLIC / 'roofs' / f'{key}-{i}-{state}.webp').read_bytes()
                    self.assertEqual(hashlib.sha256(data).hexdigest(), row['sha256'])
