"""Add dated optical evidence to the immutable WorldCover water prior."""
import gzip
import subprocess
import sys

import numpy as np
from osgeo import gdal
from pmtiles.reader import MmapSource, Reader
from pmtiles.tile import Compression, TileType
from pmtiles.writer import Writer

from build_worldcover import CREDIT, WORK, Z, tiles

# Low-cloud western coastal scenes, July–December 2025. The partial offshore
# pass in 50QRM was excluded for insufficient coastal coverage.
# Separate from all 2026 validation acquisitions. No test site coordinates.
SCENES = ['S2C_50QRL_20251230_0_L2A', 'S2A_50QRM_20251122_0_L2A',
          'S2B_51QTG_20251105_0_L2A', 'S2B_50QRK_20251016_0_L2A']
CACHE = WORK/'optical'
SIZE = 1024


def observations(scene):
    _, tile, date, *_ = scene.split('_')
    base = ('https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/'
            f'{tile[:2]}/{tile[2]}/{tile[3:]}/{date[:4]}/{int(date[4:6])}/{scene}')
    bands = []
    for band in ('B03','B08','SCL'):
        path = CACHE/f'{scene}_{band}.tif'
        if '--fetch' in sys.argv and not path.exists():
            temp = path.with_suffix('.part')
            subprocess.run(['curl','-fsSL','--retry','2',f'{base}/{band}.tif','-o',str(temp)],check=True)
            temp.replace(path)
        bands.append(gdal.Open(str(path)))
    # Limit reads to intersecting z12 tiles. Warp only the requested windows.
    bounds = gdal.AutoCreateWarpedVRT(bands[0],None,'EPSG:3857')
    x, dx, _, y, _, dy = bounds.GetGeoTransform()
    return (x,y+dy*bounds.RasterYSize,x+dx*bounds.RasterXSize,y),bands


def optical(bounds, sources):
    left,bottom,right,top=bounds
    state=None
    for (a,b,c,d),bands in sources:
        if right<=a or left>=c or top<=b or bottom>=d:
            continue
        green,nir,scl = [gdal.Warp('',band,format='MEM',dstSRS='EPSG:3857',
            width=SIZE,height=SIZE,outputBounds=bounds,resampleAlg=method,
            overviewLevel='NONE',errorThreshold=.01).ReadAsArray()
            for band,method in zip(bands,('bilinear','bilinear','near'))]
        clear = (scl>=4)&(scl<=6)&(green>0)&(nir>0)
        if not clear.any():
            continue
        if state is None:
            state = np.zeros_like(scl)
        # First clear observation wins in overlaps. 0 = unknown.
        valid=clear & (state==0)
        state[valid]=1+(green[valid]>nir[valid]).astype(np.uint8)
    if state is None:
        return b''
    return np.packbits(state==2).tobytes()+np.packbits(state!=0).tobytes()


def main():
    gdal.UseExceptions()
    CACHE.mkdir(exist_ok=True)
    sources=[observations(s) for s in SCENES]
    out=WORK/'watercover-v2.pmtiles'
    span=2*np.pi*6378137
    step=span/2**Z
    with (WORK/'water-prior.pmtiles').open('rb') as f, out.open('wb') as stream:
        prior=Reader(MmapSource(f))
        writer=Writer(stream)
        for tid,x,y in tiles():
            left,top=x*step-span/2,span/2-y*step
            update=optical((left,top-step,left+step,top),sources)
            encoded=prior.get(Z,x,y)
            if update:
                encoded=gzip.compress(gzip.decompress(encoded)+update,compresslevel=6,mtime=0)
            writer.write_tile(tid,encoded)
        writer.finalize(dict(tile_type=TileType.UNKNOWN,tile_compression=Compression.GZIP,
            min_lon_e7=1180000000,max_lon_e7=1222000000,min_lat_e7=218000000,max_lat_e7=265000000),
            dict(name='Taiwan water evidence',attribution=CREDIT+' / Contains modified Copernicus Sentinel data (2025)',
                 scenes=SCENES,encoding='water + validity, MSB first, WorldCover then optional Sentinel-2',size=SIZE))
    if out.stat().st_size>6*1024**2:
        raise ValueError('Bundled source exceeds fallback limit')
    print(out.stat().st_size)
    out.replace('data/watercover.pmtiles')


if __name__=='__main__':
    main()
