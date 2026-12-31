"""Cloud fallback for Chromium installations without the host's TLS trust store."""
import re,subprocess,tempfile
from pathlib import Path

def fetch(route):
    url=route.request.url
    if not re.fullmatch(r'https://(data|tiles)\.itsmigu\.com/[a-zA-Z0-9_./-]+',url) or '..' in url:
        return route.abort()
    headers={'access-control-allow-origin':'*',
             'access-control-expose-headers':'Content-Range, ETag, Content-Length'}
    if route.request.method=='OPTIONS':
        return route.fulfill(status=204,headers={**headers,'access-control-allow-headers':'*',
                             'access-control-allow-methods':'GET,HEAD'})
    root=Path('work/landmark-studio/cache')
    root.mkdir(exist_ok=True,parents=True)
    path=Path('data')/url.split('/')[-1]
    if not path.is_file():
        path=root/url.split('.com/')[1].replace('/','_')
        if not path.exists():
            # Only public assets. curl checks the certificate and never forwards browser credentials.
            with tempfile.NamedTemporaryFile(dir=root,delete=False) as file:
                subprocess.run(['curl','-fsS','--max-time','90','--retry','2',url],stdout=file,check=True)
            Path(file.name).replace(path)
    size=path.stat().st_size
    rg=route.request.headers.get('range')
    if rg:
        start,end=map(int,rg.removeprefix('bytes=').split('-'))
        with path.open('rb') as file:
            file.seek(start)
            buf=file.read(end+1-start)
        headers['content-range']=f'bytes {start}-{start+len(buf)-1}/{size}'
        return route.fulfill(status=206,headers=headers,body=buf)
    return route.fulfill(status=200,headers=headers,body=path.read_bytes())
