# -*- coding: utf-8 -*-
"""Đọc dữ liệu OpenStreetMap (đã gộp, nén gzip) và chiếu sang toạ độ phẳng cục bộ của game.

Hệ toạ độ game: 1 đơn vị = 1 m, +X = đông, +Z = nam, +Y = lên.
Gốc (0,0) = tâm mặt bằng Tháp Trầm Hương theo OSM (way 232454020, nằm trong Quảng trường 2/4).
Phép chiếu: Transverse Mercator (k=1) đặt tâm tại gốc → sai số tỉ lệ < 1e-7 trong vùng 6 × 4 km (dưới 1 mm).
Dữ liệu © OpenStreetMap contributors, giấy phép ODbL.
"""
import gzip
import json
import os

import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString, Polygon, MultiPolygon
from shapely.ops import linemerge, unary_union, polygonize

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'data', 'osm_nhatrang.json.gz')
ORIGIN_WAY = 232454020  # Tháp Trầm Hương


class OSM:
    def __init__(self, path=DATA, fixes=True):
        with gzip.open(path, 'rt', encoding='utf-8') as f:
            d = json.load(f)
        self.nodes = {int(k): v for k, v in d['nodes'].items()}
        self.ways = {int(k): v for k, v in d['ways'].items()}
        self.rels = {int(k): v for k, v in d['rels'].items()}
        # Gốc = trọng tâm mặt bằng tháp (tính bằng phép chiếu tạm rồi đổi ngược ra kinh/vĩ độ)
        nds = self.ways[ORIGIN_WAY][0]
        lat0 = float(np.mean([self.nodes[n][0] for n in nds]))
        lon0 = float(np.mean([self.nodes[n][1] for n in nds]))
        tmp = Transformer.from_crs('EPSG:4326', f'+proj=tmerc +lat_0={lat0} +lon_0={lon0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84', always_xy=True)
        poly = Polygon([tmp.transform(self.nodes[n][1], self.nodes[n][0]) for n in nds])
        c = poly.centroid
        inv = Transformer.from_crs(f'+proj=tmerc +lat_0={lat0} +lon_0={lon0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84', 'EPSG:4326', always_xy=True)
        self.lon0, self.lat0 = inv.transform(c.x, c.y)
        self.tf = Transformer.from_crs('EPSG:4326', f'+proj=tmerc +lat_0={self.lat0} +lon_0={self.lon0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84', always_xy=True)
        self.tf_inv = Transformer.from_crs(f'+proj=tmerc +lat_0={self.lat0} +lon_0={self.lon0} +k=1 +x_0=0 +y_0=0 +ellps=WGS84', 'EPSG:4326', always_xy=True)
        # Chiếu toàn bộ node một lần. Lưu (x, n) với n = bắc (dương) — đổi sang Z game = -n khi xuất.
        ids = list(self.nodes.keys())
        lats = np.array([self.nodes[i][0] for i in ids])
        lons = np.array([self.nodes[i][1] for i in ids])
        xs, ys = self.tf.transform(lons, lats)
        self.xy = {i: (float(x), float(y)) for i, x, y in zip(ids, xs, ys)}
        # Hiệu chỉnh vài nút OSM vẽ lệch (đường gom nằm lọt dưới dốc cầu vượt…), sinh bởi measure_dual.py: {nút: [dx, dy] mét}
        fix = os.path.join(HERE, 'data', 'node_fix.json')
        if fixes and os.path.exists(fix):
            for k, (dx, dy) in json.load(open(fix)).items():
                if int(k) in self.xy:
                    self.xy[int(k)] = (self.xy[int(k)][0] + dx, self.xy[int(k)][1] + dy)

    # Toạ độ phẳng (x đông, y bắc). Khi xuất sang game: Z = -y.
    def pt(self, nid):
        return self.xy.get(nid)

    def latlon_to_xy(self, lat, lon):
        x, y = self.tf.transform(lon, lat)
        return float(x), float(y)

    def way_coords(self, wid):
        nds, _ = self.ways[wid]
        return [self.xy[n] for n in nds if n in self.xy]

    def way_line(self, wid):
        c = self.way_coords(wid)
        return LineString(c) if len(c) >= 2 else None

    def way_poly(self, wid):
        nds, _ = self.ways[wid]
        if len(nds) < 4 or nds[0] != nds[-1]:
            return None
        c = self.way_coords(wid)
        if len(c) < 4:
            return None
        p = Polygon(c)
        if not p.is_valid:
            p = p.buffer(0)
        return p if not p.is_empty else None

    def rel_multipolygon(self, rid):
        """Ghép multipolygon từ các way outer/inner có trong dữ liệu (bỏ qua way thiếu)."""
        members, _ = self.rels[rid]
        outers, inners = [], []
        for typ, ref, role in members:
            if typ != 'way' or ref not in self.ways:
                continue
            ln = self.way_line(ref)
            if ln is None:
                continue
            (inners if role == 'inner' else outers).append(ln)
        def rings(lines):
            if not lines:
                return []
            return list(polygonize(unary_union(lines)))
        po = rings(outers)
        if not po:
            return None
        g = unary_union(po)
        pi = rings(inners)
        if pi:
            g = g.difference(unary_union(pi))
        return g if not g.is_empty else None

    def areas(self, pred):
        """Mọi vùng (way kín + multipolygon) có tag thoả pred(tags). Trả về list (id, geom, tags)."""
        out = []
        for wid, (nds, t) in self.ways.items():
            if pred(t):
                p = self.way_poly(wid)
                if p is not None:
                    out.append((wid, p, t))
        for rid, (m, t) in self.rels.items():
            if t.get('type') == 'multipolygon' and pred(t):
                p = self.rel_multipolygon(rid)
                if p is not None:
                    out.append((-rid, p, t))
        return out
