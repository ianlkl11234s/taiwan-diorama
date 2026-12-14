"""龜山島高程補片。輸入 OSM multipolygons GeoJSON、N24E121.hgt、GEBCO 2025 子集。
ogr2ogr -f GeoJSON island.json taiwan-latest.osm.pbf multipolygons -where "osm_id='11600072'"
python3 scripts/build_guishan.py island.json N24E121.hgt gebco_2025_taiwan_subset.tif
"""
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from osgeo import gdal
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

coast, hgt, gebco = sys.argv[1:]
island = next(f for f in json.loads(Path(coast).read_text())['features']
              if f['properties'].get('osm_id') == '11600072')
shape = shapely.geometry.shape(island['geometry'])
assert shape.is_valid and shape.bounds[0] > 121.93
# 西北角為 N24E121 中的第 436 列、第 3292 欄（從 0 起），間距一角秒。
r, c = np.mgrid[436:693, 3292:3549]
lat, lon = 25 - r / 3600, 121 + c / 3600
land = shapely.contains_xy(shape, lon, lat)
heights = np.memmap(hgt, dtype='>i2', mode='r', shape=(3601, 3601))[r, c]
gdal.UseExceptions()
ds = gdal.Open(gebco)
x, dx, _, y, _, dy = ds.GetGeoTransform()
bed = map_coordinates(ds.ReadAsArray().astype(float),
                      [(lat - y) / dy - .5, (lon - x) / dx - .5], order=1)
# GEBCO 的粗陸地像元會越過實際岸線。僅在海側缺深度處估算緩坡。
distance = distance_transform_edt(~land, sampling=(30.8, 28.1))
# 以岸線及第一圈較深的有效格作邊界。平滑插值避免在粗網格的 0 m 線產生假環礁。
offshore = distance_transform_edt(bed > -25, sampling=(30.8, 28.1))
estimated = (~land) & (bed > -25)
ramp = -25 * distance / np.maximum(1, distance + offshore)
blended = gaussian_filter(np.where(land, 0, np.minimum(bed, ramp)), 1.3)
z = np.where(land, np.maximum(heights, 2), np.where(estimated, np.minimum(-1.5, blended), bed))
assert 350 < z.max() < 450 and -600 < z.min() < -100
# 分米整數，近岸推估與來源隨圖層一併註明。
data = np.rint(z * 10).astype('<i2')
data.tofile(Path(__file__).resolve().parents[1] / 'web/gen/guishan.bin')
print('land, estimated, min, max', land.sum(), estimated.sum(), z.min(), z.max())
