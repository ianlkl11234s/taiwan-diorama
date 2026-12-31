"""Bundle local review products only. Excludes source archives, terrain and metadata responses."""
from zipfile import ZipFile, ZIP_DEFLATED
from sources import ROOT,WORK
from report import read, capture_id, DOC
from gallery import gallery

def package():
    frames=read(ROOT/'scripts/building-evidence/frames.json')
    summary=read(WORK/'report/summary.json')
    reviews=read(DOC/'visual-review.json')
    assert summary['qa']['frames']+len(summary['partial'])==summary['frames']
    assert len(summary['qaVersions'])==1
    assert summary['verifiedInReplay']==summary['qa']['overlays']
    data,gen,quality=summary['qaVersions'][0]
    expected={'all':[f[0] for f in frames],'factory':['guishan','hsinchu'],'arcade':['lukang']}
    with ZipFile(WORK/'webgl.zip','w',ZIP_DEFLATED,compresslevel=2) as z:
        for kind,ids in expected.items():
            gallery(kind)
            root=WORK/'runs'/kind
            z.write(root/'index.html',kind+'/index.html')
            for name in ids:
                assert (root/name/'checkpoint.json').is_file()
            for cp in sorted(root.glob('*/checkpoint.json')):
                d=read(cp)
                if not d['visual'] or d.get('incomplete'): continue
                folder=cp.parent
                assert [d[k] for k in ('data','generator','quality')]==[data,gen,quality],folder
                key=folder.name if kind=='all' else kind+'/'+folder.name
                if folder.name in ids or key in reviews:
                    assert capture_id(folder)==reviews[key]['capture'],key
                for path in [cp,*folder.glob('*.png'),folder/'sheet.jpg',folder/'perf.json',
                             folder/'pixels.json',folder/'after-changes.json',folder/'before-changes.json']:
                    z.write(path,path.relative_to(WORK/'runs'))
        for path in [DOC/'visual-review.json',DOC/'SOURCES.md',WORK/'tiles.json',WORK/'report/performance.csv',
                     WORK/'report/benchmark.json',ROOT/'data/SOURCE.md']:
            z.write(path,path.name)
    with ZipFile(WORK/'evidence.zip','w',ZIP_DEFLATED) as z:
        for name in ['candidates.jsonl','corrections.jsonl','tiles.json','research.json','references.json',
                     'known.json','seams.json','seams.jsonl','census.json','integration.json','roundtrip.json','heap.json']:
            z.write(WORK/name,name)
        for p in (WORK/'replay').glob('*.json'): z.write(p,p.relative_to(WORK))
        for p in (WORK/'report').glob('*'): z.write(p,p.relative_to(WORK))
        for p in (WORK/'runs').glob('*/*/*.json'):
            if p.name in ['checkpoint.json','issues.json','overlay.json','audit.json','raw.json']:
                z.write(p,p.relative_to(WORK))
        for p in [DOC/'SOURCES.md',DOC/'README.md',DOC/'HANDOFF.md',ROOT/'data/SOURCE.md']:
            z.write(p,p.name)
    for path in (WORK/'webgl.zip',WORK/'evidence.zip'):
        with ZipFile(path) as z:
            assert z.testzip() is None
            print(path,len(z.namelist()),sum(n.endswith('.png') for n in z.namelist()),'PNG')

if __name__=='__main__': package()
