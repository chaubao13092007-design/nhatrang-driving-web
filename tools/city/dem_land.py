# -*- coding: utf-8 -*-
"""Tạo mặt nạ đất liền vùng quanh vịnh Nha Trang (±30 km) từ DEM Copernicus GLO-30 → data/dem_land.json.gz.

Dùng cho phần NGOÀI khung phố OSM: mặt biển không phủ lên đất liền thật, và chỗ địa hình xa nt_vista.glb bị
khuyết (vùng đồng bằng thấp) có mặt đất phẳng thay vì lộ nước biển.

    python3 tools/city/dem_land.py   # tải ô N12E109 (~15 MB) vào data/cache/ nếu chưa có
Nguồn: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 và © Airbus Defence and Space GmbH 2014-2018, cung cấp theo
chương trình Copernicus của Liên minh châu Âu (giấy phép Copernicus DEM, cho phép dùng tự do có ghi nguồn).
"""
import gzip
import json
import os
import sys
import urllib.request

import numpy as np
import shapely
from shapely.geometry import Polygon, mapping
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from osmdata import OSM  # noqa: E402

URL = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N12_00_E109_00_DEM/Copernicus_DSM_COG_10_N12_00_E109_00_DEM.tif'
CACHE = os.path.join(HERE, 'data', 'cache', 'n12e109.tif')
OUT = os.path.join(HERE, 'data', 'dem_land.json.gz')


def main():
    import tifffile  # pip install tifffile imagecodecs
    if not os.path.exists(CACHE):
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        print('Tải', URL)
        urllib.request.urlretrieve(URL, CACHE)
    a = tifffile.imread(CACHE).astype(np.float32)  # 3600×3600, hàng 0 = vĩ độ 13°, cột 0 = kinh độ 109°
    osm = OSM()
    R, H = 90.0, 30000.0
    n = int(2 * H / R)
    xs = (np.arange(n) + 0.5) * R - H
    ys = H - (np.arange(n) + 0.5) * R
    X, Y = np.meshgrid(xs, ys)
    lon, lat = osm.tf_inv.transform(X, Y)
    col = np.clip(((lon - 109.0) * 3600).astype(int), 0, 3599)
    row = np.clip(((13.0 - lat) * 3600).astype(int), 0, 3599)
    h = a[row, col]
    h[lon < 109.0] = 50.0  # ngoài ô DEM phía tây: đất liền
    h[(lat < 12.0) & (lon < 109.215)] = 50.0  # phía nam xa: chỉ giữ phần đất liền phía tây bán đảo, không biến biển Đông thành đất!
    land = h > 0.5
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    cs = plt.contourf(xs, ys, land.astype(float), levels=[0.5, 1.5])
    polys = []
    for path in cs.get_paths():
        for poly in path.to_polygons():
            if len(poly) >= 4:
                polys.append(Polygon(poly))
    # to_polygons trả về cả vòng ngoài lẫn lỗ: ghép theo chẵn/lẻ
    g = None
    for p in sorted(polys, key=lambda p: -p.area):
        p = p.buffer(0)
        g = p if g is None else g.symmetric_difference(p)
    g = shapely.make_valid(g).buffer(0).simplify(40)
    g = unary_union([p for p in getattr(g, 'geoms', [g]) if p.area > 20000])
    with gzip.open(OUT, 'wt', encoding='utf-8') as f:
        json.dump({'note': 'đất liền (DEM > 0,5 m), toạ độ phẳng x đông / y bắc quanh gốc Tháp Trầm Hương',
                   'source': 'Copernicus DEM GLO-30', 'geometry': mapping(g)}, f)
    print('Đã ghi', OUT, round(g.area / 1e6, 1), 'km² đất', os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main()
