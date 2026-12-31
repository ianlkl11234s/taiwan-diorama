"""Save only the review material, with attribution. No source tiles or raw frames."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

base=Path('work/art-direction')
for file in ['index.html','manifest.js','videos/somewhere.mp4','reports/screening.json',
             'reports/clock.json','reports/regression.txt','reports/perf-before-tainan.json',
             'reports/perf-after-tainan.json']:
    assert (base/file).stat().st_size, file
with ZipFile('work/SOMEWHERE-review.zip','w',compression=ZIP_DEFLATED,compresslevel=4) as z:
    for item in ['index.html','manifest.js']:
        z.write(base/item,item)
    for folder in ['baseline','final','selected','blind','solar','colors','materials','weather',
                   'life','atmosphere','videos','proof','prior','craft','reports','comparisons']:
        for file in sorted((base/folder).glob('*')):
            if not file.is_file() or 'error' in file.name: continue
            if folder=='comparisons' and not file.name.startswith(('baseline-','final-','film-','before-after','blind','motion-','craft-pair','shapes','gallery-sm')): continue
            if file.name=='network.log':
                lines=[s for s in file.read_text().splitlines() if s.startswith(('https://','HTTP/','content-range:','date:'))]
                z.writestr('reports/network.log','\n'.join(lines)+'\n')
                continue
            z.write(file,file.relative_to(base))
    for doc in [*sorted(Path('docs').glob('ART-*.md')),Path('docs/HANDOFF-art-direction.md'), Path('data/SOURCE.md')]:
        z.write(doc)
with ZipFile('work/SOMEWHERE-review.zip') as z:
    assert z.testzip() is None
    print('Checked',len(z.namelist()),'entries')
