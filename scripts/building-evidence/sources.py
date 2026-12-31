"""Small metadata probes only. Never copy remote images or private data to docs."""
import json, subprocess, hashlib, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / 'work/evidence'
WORK.mkdir(parents=True, exist_ok=True)
SRC = json.loads((ROOT/'web/data-sources.json').read_text())
PROBES = {
    'PHOTO2': 'https://wmts.nlsc.gov.tw/wmts/1.0.0/WMTSCapabilities.xml',
    'NLSC': 'https://www.nlsc.gov.tw/cp.aspx?n=1549',
    '3D': 'https://www.nlsc.gov.tw/cp.aspx?n=16733',
    'Taipei3D': 'https://www.historygis.udd.gov.taipei/arcgis/rest/services/Hosted/LOD1_2025/SceneServer/layers/0?f=pjson',
    'tc114': 'https://data.gov.tw/api/v2/rest/dataset/158889',
    'addresses': 'https://data.gov.tw/api/v2/rest/dataset/155472',
    'permits': 'https://data.gov.tw/api/v2/rest/dataset/151936',
    'DTM': 'https://data.gov.tw/api/v2/rest/dataset/35430',
    'DSM': 'https://udd.gov.taipei/primary-services/urban-measurement',
    'Overture': 'https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/2026-11-18.0/theme=buildings/&max-keys=1',
    'OSM': 'https://www.openstreetmap.org/copyright',
    'Mapillary': 'https://www.mapillary.com/developer/api-documentation',
    'Sentinel2': 'https://catalogue.dataspace.copernicus.eu/odata/v1/Products?$top=1',
    'Esri': 'https://server.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer?f=pjson',
    'KartaView': 'https://kartaview.org/',
    'campus': 'https://prop-oga.ncku.edu.tw/var/file/59/1059/img/444915325.pdf',
}
def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

def fetch(url, path):
    if not path.exists():
        tmp = path.with_suffix(path.suffix+'.part')
        subprocess.run(['curl','-fsSL','--retry','2','--max-time','240',url,'-o',tmp],check=True)
        tmp.replace(path)
    return path

def tiles(keys):
    manifest = {}
    old = WORK/'tiles.json'
    prev = json.loads(old.read_text()) if old.exists() else {}

    for k in keys:
        name = SRC['files'][k]
        if k in prev and prev[k][0]!=name:
            raise ValueError(f'{k} 圖磚版本不同，請封存 work/evidence 再取得新版本')
        path = fetch(SRC['base']+name, WORK/Path(name).name)
        with path.open('rb') as f:
            signature = f.read(7)
        if signature != b'PMTiles':
            raise ValueError(path)
        manifest[k] = [name,digest(path)]
        if k in prev and manifest[k]!=prev[k]:
            raise ValueError(f'{k} 快取雜湊不符，請封存並重新下載')
    return manifest

def probe():
    out = {}
    for k,url in PROBES.items():
        p = WORK/(k+'.metadata')
        r = subprocess.run(['curl','-sSL','--max-time','20','-w','%{http_code} %{content_type} %{size_download}',url,'-o',p],capture_output=True,text=True)
        out[k] = [url,r.stdout,r.returncode]
        print(k,r.stdout,flush=True)
    (WORK/'research.json').write_text(json.dumps(dict(date=str(datetime.date.today()),probes=out),indent=2)+'\n')

if __name__ == '__main__':
    probe()
