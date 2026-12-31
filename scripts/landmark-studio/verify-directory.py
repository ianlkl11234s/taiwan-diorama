"""Verify cited public dataset metadata against data.gov.tw's CSV export."""
import argparse
import csv
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('directory', type=Path, help='CSV export, see docs/landmark-studio/SOURCES.md')
args = parser.parse_args()
rows = json.loads(Path('docs/landmark-studio/catalog.json').read_text())
references = {}
for site in rows:
    if site.get('governmentRecord'):
        record = site['governmentRecord']
        assert site['name'] in record['title']
        references[record['url']] = record
    for lead in site.get('followUpDatasets', []):
        if lead['url'] in references:
            assert references[lead['url']]['title'] == lead['title']
        references[lead['url']] = lead
    assert 'https://data.gov.tw/dataset/6091' not in site.get('research', {}).get('evidence', [])

remaining = set(references)
with args.directory.open(encoding='utf-8-sig', newline='') as source:
    for item in csv.DictReader(source):
        url = 'https://data.gov.tw/dataset/' + item['資料集識別碼']
        if url not in remaining:
            continue
        expected = references[url]
        for key, column in [('title','資料集名稱'), ('agency','提供機關'), ('license','授權方式')]:
            if key in expected:
                assert expected[key] == item[column], (url, key, item[column])
        remaining.remove(url)
assert not remaining, remaining
print(len(references), 'dataset titles match, no claim of record-level verification')
