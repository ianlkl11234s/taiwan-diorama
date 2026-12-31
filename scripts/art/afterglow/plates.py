import sys,json
from pathlib import Path
from PIL import Image
cam=json.load(open('camera.json'))
done=[]
Path('base').mkdir(exist_ok=True)
for m in cam['frames']:
    src=Path(f'sky/{m}.jpg')
    if not src.exists() and '--study' in sys.argv:continue
    im=Image.open(src).convert('RGB')
    assert im.size==(1280,800)
    Path(f'base/{m}.rgb').write_bytes(im.tobytes())
    done.append(m)
assert len(done)>1
Path('clock.txt').write_text(' '.join(map(str,done)))
