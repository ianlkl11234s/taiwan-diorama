"""Run without a user profile or pre-existing checkpoint. Each step is a new process."""
import json,re,subprocess,sys,uuid
from pathlib import Path
import yaml

root=Path(__file__).resolve().parents[2]
name='taiwan-landmark-modeling'
skill=root/'.agents/skills'/name
model_dir=root/'web/places/landmark-studio/models'
tool=skill/'scripts/select.py'
front,body=(skill/'SKILL.md').read_text().split('---\n')[1:]
meta=yaml.safe_load(front)
assert meta['name']==name and 0<len(meta['description'])<=1024
assert '$'+name in yaml.safe_load((skill/'agents/openai.yaml').read_text())['interface']['default_prompt']
refs=set(re.findall(r'references/[a-z-]+\.md',body))
assert len(refs)>=8 and all((skill/ref).is_file() for ref in refs)
print('Skill metadata, prompt and references OK')

def run(*args,ok=True):
    p=subprocess.run([sys.executable,tool,*args],capture_output=True,text=True)
    assert (p.returncode==0)==ok,(args,p.stderr,p.stdout)
    return [line.split()[0] for line in p.stdout.splitlines()]
def snapshot():
    return {f.name:f.read_bytes() for f in model_dir.glob('*.js')}

before=snapshot()
assert run('--name','chengen','--mode','review')==['chengen']
assert run('--mode','refine','--name','迎曦門')==['gate']
assert 'hayashi' in run('--mode','review','--county','台南市','--district','中西區')
assert run('--near','121.515','25.043','--mode','research','-n','1')==['ntm']
assert len(run('--mode','next','-n','7'))==7
assert run('--mode','new','--name','綠島燈塔')
assert run('--mode','research','--type','M','--county','連江縣')
run('--mode','new','--name','chengen',ok=False)
run('--near','25','121',ok=False)
run('--batch','../outside',ok=False)
batch='test-'+uuid.uuid4().hex
job=root/'work/landmark-studio/jobs'/(batch+'.json')
try:
    opts=('--batch',batch)
    ids=run(*opts,'--mode','review','--type','J','-n','3')
    assert set(ids)=={'baisha','eluanbi','sandiao'}
    run(*opts,'--done','baisha','--stage','finished')
    # Simulate an interrupted process after the first item.
    saved=job.read_bytes()
    run(*opts,'--done','baisha','--stage','modeled',ok=False)
    run(*opts,ok=False)
    assert run(*opts,'--resume')==[k for k in ids if k!='baisha']
    assert saved==job.read_bytes()
    for k in ('eluanbi','sandiao'):run(*opts,'--done',k,'--stage','finished')
    assert not run(*opts,'--resume')
    assert set(json.loads(job.read_text()).values())=={'finished'}
    assert snapshot()==before
finally:
    job.unlink(missing_ok=True)
print('Selection, no duplicate builds, progress persistence and read-only resume OK')
