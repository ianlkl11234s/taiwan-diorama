"""ESA WorldCover 2021 v200 -> categorical z12 tiles. Requires GDAL and pmtiles."""
import gzip
import math
from pathlib import Path
import subprocess
import sys

from osgeo import gdal
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

WORK = Path('work/landscape/satellite')
FILES = ['N24E120', 'N21E120', 'N24E117', 'N21E117']
URL = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif'
CREDIT = '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium'
Z, SIZE = 12, 384
# Main island, Penghu, Kinmen, Matsu, Green Island and Lanyu.
BOXES = [(119.94,21.83,122.1,25.36),(119.27,23.14,119.94,23.86),
         (118.06,24.31,118.6,24.59),(119.88,24.94,119.95,25.04),
         (119.85,25.88,120.55,26.43),(121.44,21.88,121.62,22.16)]

def tiles():
    def xy(lon,lat):
        return (int((lon+180)/360*2**Z), int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*2**(Z-1)))
    cells = set()
    for west,south,east,north in BOXES:
        a,b = xy(west,north)
        c,d = xy(east,south)
        cells.update((zxy_to_tileid(Z,x,y),x,y) for x in range(a,c+1) for y in range(b,d+1))
    return sorted(cells)

def main():
    gdal.UseExceptions()
    WORK.mkdir(parents=True,exist_ok=True)
    paths=[]
    for tile in FILES:
        path = WORK / (tile+'.tif')
        if '--fetch' in sys.argv:
            subprocess.run(['curl','-fsSL','--retry','2','--max-time','300',URL.format(tile),'-o',str(path)+'.part'],check=True)
            Path(str(path)+'.part').replace(path)
        ds=gdal.Open(str(path))
        if (ds.RasterXSize,ds.RasterYSize)!=(36000,36000) or ds.GetGeoTransform()[::3]!=(int(tile[4:]),int(tile[1:3])+3):
            raise ValueError(tile)
        paths.append(str(path))
    vrt=gdal.BuildVRT('',paths)
    radius=math.pi*6378137
    step=2*radius/2**Z
    water = '--water' in sys.argv
    size = 1024 if water else SIZE
    out=WORK/('watercover.pmtiles' if water else 'worldcover.pmtiles')
    with out.open('wb') as stream:
        writer=Writer(stream)
        for tid,x,y in tiles():
            left,top=x*step-radius,radius-y*step
            tile=gdal.Warp('',vrt,format='MEM',dstSRS='EPSG:3857',width=size,height=size,
                           outputBounds=(left,top-step,left+step,top),resampleAlg='near' if water else 'mode',
                           overviewLevel='NONE',errorThreshold=0)
            if water:
                import numpy as np
                cells = tile.ReadAsArray()
                raw = np.packbits(cells == 80).tobytes() + np.packbits(cells != 0).tobytes()
            else:
                raw=bytes(tile.ReadRaster())
            writer.write_tile(tid,gzip.compress(raw,compresslevel=6,mtime=0))
        writer.finalize(dict(tile_type=TileType.UNKNOWN,tile_compression=Compression.GZIP,
                             min_lon_e7=1180000000,max_lon_e7=1222000000,min_lat_e7=218000000,max_lat_e7=265000000),
                        dict(name='WorldCover 2021 v200 Taiwan',attribution=CREDIT,license='CC BY 4.0',
                             encoding='north-first water then validity, MSB first' if water else 'uint8 north-first mode',size=size))
    print(len(tiles()),out.stat().st_size)
    out.replace(WORK/'water-prior.pmtiles' if water else Path('data')/out.name)

if __name__=='__main__':
    main()
