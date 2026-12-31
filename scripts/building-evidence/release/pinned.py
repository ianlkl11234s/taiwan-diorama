"""Reproduce the frozen Worker after dev has moved. Keep its output separate."""
from pathlib import Path
import runpy
import shutil
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[3]
BASE='769d89c79465b798083edcf4023ff4bc09db5ca9'
ENTRY={'rescue':'release/rescue.py','contact':'release/contact.py','guarded':'release/guarded.py','relief':'relief/compare.py','compat':'release/compat.py','detail':'release/detail.py',
       'restore':'scene/restore.py','audit':'run.py'}
if __name__=='__main__':
    if len(sys.argv)<2 or sys.argv[1] not in ENTRY:
        raise SystemExit('Expected one of '+', '.join(ENTRY))
    dest=ROOT/'work'/('base-'+BASE[:7])
    dest.mkdir(parents=True,exist_ok=True)
    code=dest/'scripts/building-evidence'
    if not (dest/'ready').exists():
        tar=dest/'source.tar'
        subprocess.run(['git','archive',BASE,'web','scripts/building-evidence','docs/coverage-queue.csv',
                        'docs/building-evidence','package.json','package-lock.json','vite.config.js',
                        'index.html','_headers','renders/preview/r4_white_t4_evening.png','-o',tar],check=True)
        subprocess.run(['tar','-xf',tar,'-C',dest],check=True)
        for path in ['data','work/evidence']:
            link=dest/path
            link.parent.mkdir(exist_ok=True)
            if not link.is_symlink():
                link.symlink_to(ROOT/path,target_is_directory=True)
        (dest/'ready').touch()
    shutil.copytree(Path(__file__).parent,code/'release',dirs_exist_ok=True)
    sys.path.insert(0,str(code))
    import sources

    main=code/ENTRY[sys.argv.pop(1)]
    sys.path.insert(0,str(main.parent))
    sys.argv[0]=str(main)
    if main.name=='compare.py':
        import compare
        compare.OUT=compare.OUT.resolve()
        compare.main()
    else:
        if main.name in ('detail.py','guarded.py','contact.py','rescue.py'):
            sys.path.insert(0,str(code/'relief'))
            import compare
            compare.OUT=compare.OUT.resolve()
        runpy.run_path(str(main),run_name='__main__')
