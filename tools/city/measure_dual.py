# -*- coding: utf-8 -*-
"""Bề rộng từng chiều của đường đôi Trần Phú suy từ khoảng cách hai tim đường OSM → data/road_widths.json {way: mét}.
Kèm data/node_fix.json: đẩy đường gom hai bên cầu vượt Ngọc Hội ra khỏi chân dốc cầu.
Đối chiếu ảnh vệ tinh: tim–tim 12,4 m ứng với mỗi chiều ≈ 10 m (3 làn, dải phân cách bê tông hẹp), 9,2 m ứng với ≈ 7,5 m (2 làn)."""
import json
import os

import numpy as np
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

import build_city as bc
from osmdata import OSM

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = {'trần phú'}
NGOC_HOI = (1027012487, 1027012488, 1027299707, 1027299710)
GOM = (1191331029, 1307171069, 1027299705, 1038394604, 1388200651, 1368680051)
FIXED = {782032304: 10.0, 782032327: 10.0}  # đường đôi chưa có tên ở 12.2288, 109.1899


def main():
    osm = OSM(fixes=False)
    legs, fix = unary_union([osm.way_line(w) for w in NGOC_HOI]), {}
    for w in GOM:
        for n in osm.ways[w][0]:
            p = Point(osm.xy[n])
            d = legs.distance(p)
            if 0.5 < d < 7.4:  # nửa cầu 4 m + lan can + nửa đường gom 2,5 m
                q = legs.interpolate(legs.project(p)) if legs.geom_type == 'LineString' else min((g.interpolate(g.project(p)) for g in legs.geoms), key=p.distance)
                k = (7.4 - d) / d
                fix[str(n)] = [round((p.x - q.x) * k, 2), round((p.y - q.y) * k, 2)]
    json.dump(fix, open(os.path.join(HERE, 'data', 'node_fix.json'), 'w'), indent=0)
    print('đẩy', len(fix), 'nút đường gom')
    rs = []
    for wid, (nds, t) in osm.ways.items():
        if t.get('highway') in bc.MAJOR and t.get('oneway') == 'yes' and bc.norm_road_name(t.get('name')) in NAMES and t.get('bridge') in (None, 'no'):
            rs.append((wid, osm.way_line(wid)))
    out = {}
    for wid, ln in rs:
        ds = []
        for s in np.arange(min(4, ln.length / 2), ln.length, 6.0):
            p, q = ln.interpolate(s), ln.interpolate(min(ln.length, s + 1))
            u = np.array([q.x - p.x, q.y - p.y])
            u /= np.hypot(*u) + 1e-9
            lf = np.array([-u[1], u[0]])  # đi bên phải → chiều ngược nằm bên trái
            ray = LineString([(p.x, p.y), (p.x + lf[0] * 22, p.y + lf[1] * 22)])
            hit = [ray.intersection(l2).distance(p) for w2, l2 in rs if w2 != wid and ray.intersects(l2)]
            hit = [h for h in hit if h > 4]
            if hit:
                ds.append(min(hit))
        if ds and ln.length > 12:
            out[wid] = round(float(np.clip(np.median(ds) - 2.2, 7.5, 10.2)), 1)
    out.update(FIXED)
    json.dump({str(k): v for k, v in sorted(out.items())}, open(os.path.join(HERE, 'data', 'road_widths.json'), 'w'), indent=0)
    print(len(out), 'đoạn', sorted(out.values()))


if __name__ == '__main__':
    main()
