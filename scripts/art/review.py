"""Build the offline review pages and validate matched camera, source and light."""
import json,math,shutil
from PIL import ImageDraw, ImageFont
from pathlib import Path
from PIL import Image,ImageStat
root=Path('work/art-direction')
names=dict(xinyi='台北信義區',jiufen='九份',tainan='台南中西區',chishang='池上',harbor='高雄港',lanyu='蘭嶼')
notes={
 'xinyi':'全景保留城市邊界，中景看 101 的受光立面，近景刻意截取塔身與街廓。窗光依用途推估。',
 'jiufen':'由低處望山城。遠丘與聚落分層，谷地陰影受框內坡面遮擋。山城屋頂優先保留原有判讀色。',
 'tainan':'低樓街廓保留局部紅瓦和廟宇屋脊。日照正午的淺屋面比較亮，適合對照午後。',
 'chishang':'取景向東擴到 3 公里，同時包含農田和山腳。作物和田色為示意，夜裡保留大片暗部。',
 'harbor':'沿港池看向岸橋和船舶。西岸淺色碎面沿用既有海岸判讀，水體幾何未修改。',
 'lanyu':'向西移到沿海聚落。海上望向山稜，聚落偏右。夜景的山坡細節較少。'
}
def load(stage,id):
    r=json.loads((root/'reports'/f'{stage}-{id}.json').read_text())
    assert not r['errors'] and r['terrain']>0 and r['buildings']>0 and r['roads']>0
    return r
def verify(path):
    with Image.open(root/path) as im:
        assert im.width>=640 and max(ImageStat.Stat(im).stddev)>3, path
    return path
book={'places':[],'blind':[],'extra':[],'selected':[]}
# Curated after inspection. Preserve the native JPEG, including every model edge.
selection = dict(xinyi=(1,5),jiufen=(1,3),tainan=(2,3),chishang=(1,2),harbor=(1,2),lanyu=(1,2))
labels=['清晨','日出','正午','黃金','藍調','夜晚']
(root/'selected').mkdir(exist_ok=True)
board=Image.new('RGB',(1020,1800),'#f5f2eb')
caption=ImageDraw.Draw(board)
font=ImageFont.truetype('DejaVuSans.ttf',14)
caption.text((10,7),'SOMEWHERE     /     Original',font=font,fill='#304338')
caption.text((515,7),'Taiwan Impression      /      2026.10.01',font=font,fill='#304338')

for id,name in names.items():
    r=load('final',id)
    old=load('baseline',id)
    for k in ['center','size','terrain','width','times','buildings','roads']:
        assert r[k]==old[k],(id,k,r[k],old[k])
    assert len(r['shots'])==18 and len(old['shots'])==18
    for v in r['shots']:
        i,j=v['i'],v['j']
        before=next(w for w in old['shots'] if w['i']==i and w['j']==j)
        for stage in ['baseline','final']: verify(f'{stage}/{id}-{i}-{j}.jpg')
        v['before']=before['label']
        assert math.dist(v['cam'],before['cam'])<1e-5,(id,i,j)
        s=v['solar']
        if s['el']>0:
            a,e=map(math.radians,[s['az'],s['el']])
            assert math.dist(v['key'],[math.sin(a)*math.cos(e),math.sin(e),-math.cos(a)*math.cos(e)])<1e-5
        if j==1:assert v['strength']==0
    i,j=selection[id]
    file=f'{id}-{i}-{j}.jpg'
    src='prints' if (root/'prints'/file).exists() else 'final'
    if src=='prints':
        hi=load('prints',id)
        assert hi['width']==2*r['width'] and len(hi['shots'])==1
        assert hi['buildings']==r['buildings']
        assert math.dist(hi['shots'][0]['cam'],next(v['cam'] for v in r['shots'] if (v['i'],v['j'])==(i,j)))<1e-5
    verify(f'{src}/{file}')
    shutil.copyfile(root/src/file,root/'selected'/f'{id}.jpg')
    book['selected'].append([f'selected/{id}.jpg',name+'  ／  '+labels[j]])
    y=33+len(book['places'])*294
    for x,stage in [(9,'baseline'),(514,'final')]:
        with Image.open(root/stage/file) as img:
            img.thumbnail((496,279),Image.Resampling.LANCZOS)
            board.paste(img,(x,y))
    r.update(baseRevision=old['revision'],name=name,note=notes[id],video='48 秒 · 日夜縮時' if id=='harbor' else '8 秒 · 街區運鏡')
    book['places'].append(r)
board.save(root/'comparisons'/'before-after.jpg',quality=94)
for id,name in zip(['banqiao','pinglin','huwei','keelung','magong','sanchong','sanxing'],['板橋 · 都市','坪林 · 山區','虎尾 · 鎮區','基隆 · 海港','馬公 · 離島','三重 · 住宅','三星 · 農村']):
    load('blind',id)
    for j,light in [(2,'正午'),(3,'黃金')]:
        book['blind'].append([verify(f'blind/{id}-1-{j}.jpg'),name+' ／ '+light])
for group,prefix,titles in [
    ('colors','tainan-1',dict(original='台灣原色',impression='台灣印象',memory='台灣記憶')),
    ('weather','jiufen-1',dict(clear='晴朗',cloudy='多雲',rain='驟雨',afterrain='雨後',mist='薄霧',snow='飄雪')),
    ('materials','xinyi-0',dict(white='純白建築',card='白卡紙藝',warm='暖色樹脂',oak='白橡木棚拍',tilt='移軸柔焦',moss='山林青苔'))]:
    for key,title in titles.items():
        book['extra'].append([verify(f'{group}/{prefix}-{key}.jpg'),names[prefix.split('-')[0]]+' ／ '+title])
book['craft']=[]
for key,title in [('white','純白建築'),('card','白卡紙藝'),('warm','暖色樹脂')]:
    pair=[]
    for stage,label in [('prior','原版'),('craft','新版')]:
        s=next(v for v in load(stage,'xinyi')['shots'] if v['j']==key)
        assert s['label']=='14:00',s['label']
        pair.append(s['cam'])
        book['craft'].append([verify(f'{stage}/xinyi-0-{key}.jpg'),label+'  ／  '+title])
    assert math.dist(*pair)<1e-5
for path in sorted((root/'life').glob('*.png')):
    book['extra'].append([verify(str(path.relative_to(root))),'生活特寫 ／ '+path.stem])
shutil.copyfile(Path(__file__).with_name('gallery.html'),root/'index.html')
(root/'manifest.js').write_text('const book='+json.dumps(book,ensure_ascii=False)+';')
print('Matched 108 views and camera positions,',len(book['blind']),'holdout frames and',len(book['extra'])+len(book['craft']),'studies')

# A second, self-contained version can be saved as one file. No scripts, fonts or
# images need to be fetched from another origin. The MP4s stay in the full ZIP.
from base64 import b64encode
from html import escape
images={}
def embed(path):
    media='image/png' if path.endswith('.png') else 'image/jpeg'
    images[path]='data:'+media+';base64,'+b64encode((root/path).read_bytes()).decode('ascii')
for collection in ('craft','extra','blind','selected'):
    for path,_ in book[collection]: embed(path)
for place in book['places']:
    for shot in place['shots']:
        for stage in ('baseline','final'):
            embed(f"{stage}/{place['id']}-{shot['i']}-{shot['j']}.jpg")
page=(root/'index.html').read_text()
start=page.index('<h2>城市循環</h2>')
page=page[:start]+page[page.index('<h2>材料對照</h2>',start):]
start=page.index("const src = 'videos/")
page=page[:start]+page[page.index("\n    }\n    $('distance')",start):]
page=page.replace('.src = path;', '.src = images[path];')
data=(root/'manifest.js').read_text().replace('</','<\\/')+'const images='+json.dumps(images)+';'
page=page.replace('<script src="manifest.js"></script>','<script>'+data+'</script>')
page=page.replace('</footer>', '<details><summary>資料來源</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+escape(Path('data/SOURCE.md').read_text())+'</pre></details></footer>')
(root/'SOMEWHERE-pictures.html').write_text(page)
