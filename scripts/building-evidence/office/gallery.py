"""Pack only verified application screenshots in an offline comparison gallery."""
from zipfile import ZipFile

from PIL import Image, ImageDraw
from render_office import OUT, POSES, HERE, digest, read, version

TITLES = ['凱達格蘭大道正面','東南斜視','東北斜視','南翼','西南角','西側背面','西北角',
          '北翼','雙庭院平面','入口門廊','中央塔冠','東南角樓','雙庭院斜俯視','城區遠景']


def gallery():
    cp = read(OUT/'capture.json')
    if set(cp['shots'])!=set(POSES) or any(digest(HERE/f)!=sha for f,sha in cp['version']['office'].items()):
        raise ValueError('Incomplete or stale office run')
    current = version()
    if any(cp['version'][k]!=v for k,v in current.items()):
        raise ValueError('Stale project inputs')
    if any(digest(OUT.parent/'terrain'/name)!=sha for name,sha in cp['version']['elevation'].items()):
        raise ValueError('Elevation changed')
    files = ['capture.json']
    html = ['''<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>總統府 ︱ 14 組環景比較</title>
<style>
body{margin:3vw;background:#f3f1ea;color:#272721;font:16px/1.6 system-ui}
h1,h2{font-family:serif}h2{margin:2em 0 0;border-top:1px solid #b7b7ad;padding-top:.8em}
section{display:flex;gap:1vw}a{flex:1;color:#863626;text-decoration:none;min-width:0}
img{display:block;width:100%}nav a{display:inline-block;margin-right:1em}
button{font:inherit;color:#863626;background:none;border:1px solid;padding:.2em 1em;margin:1em 0}
body.flip section a:first-child,body.original section a:last-child{display:none}
body.flip section a,body.original section a{max-width:1200px;margin:auto;display:block}
.controls{position:sticky;top:0;background:#f3f1ea;z-index:1}

@media(max-width:670px){section{display:block}}
</style>
<h1>臺北總統府 ︱ 14 組環景比較</h1>
<p>左為前輪雙庭院版本，右為本輪造型推估。點選任一畫面開啟 1200 × 900 原圖。<br>
隔離版 WebGL 畫面，非實景照片。專案 v7 建築、20 m DTM 與 <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>。</p>
<nav>''']
    html.extend(f'<a href="#v{i}">{title}</a>' for i,title in enumerate(TITLES,1))
    html.append('''</nav><div class="controls">
<button onclick="document.body.className=''">並排對照</button>
<button onclick="document.body.className='original'">前輪</button>
<button onclick="document.body.className='flip'">本輪</button></div>''')
    for i,(key,title) in enumerate(zip(POSES,TITLES,strict=True),1):
        shot = cp['shots'][key]
        expected = POSES[key]
        if shot['pose']!=[*expected[:5],cp['office']['base']+expected[5]] or shot['roofSkinExcluded']!=4:
            raise ValueError('Unexpected pose or roof skin '+key)
        a,e,d = shot['pose'][:3]
        html.append(f'<h2 id="v{i}">{i:02d}　{title}</h2>方位 {a}°　俯角 {e}°　距離 {d} m<section>')
        for mode, label in [('before','前輪'),('after','本輪')]:
            file = f'{key}-{mode}.png'
            if digest(OUT/file)!=shot['files'][file]:
                raise ValueError('Image changed '+file)
            files.append(file)
            html.append(f'<a href="{file}">{label}<img loading="lazy" src="{file}" alt="{title} {label}"></a>')
        html.append('</section>')
    html.append('</html>')
    (OUT/'index.html').write_text('\n'.join(html))
    overview = Image.new('RGB',(1600,1240),'#f3f1ea')
    draw = ImageDraw.Draw(overview)
    tiles = [(key,mode) for key in POSES for mode in
             (('before','after') if key in ('01-front','10-portico') else ('after',))]
    for i,(key,mode) in enumerate(tiles):
        x,y = i%4*400,i//4*310
        with Image.open(OUT/f'{key}-{mode}.png') as im:
            overview.paste(im.resize((390,292),Image.Resampling.LANCZOS),(x+5,y+5))
        draw.text((x+6,y+297),f'{key}  /  {mode.upper()}',fill='#342f29')
    overview.save(OUT/'overview.jpg',quality=94)
    with ZipFile(OUT/'office.zip','w') as archive:
        for f in ['index.html','overview.jpg',*files]:
            archive.write(OUT/f, f)
    with ZipFile(OUT/'office.zip') as archive:
        if archive.testzip() or sum(n.endswith('.png') for n in archive.namelist())!=2*len(POSES):
            raise ValueError('Invalid archive')


if __name__=='__main__':
    gallery()
