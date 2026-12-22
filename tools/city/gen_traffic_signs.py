# -*- coding: utf-8 -*-
"""Biển báo giao thông (QCVN 41:2024/BGTVT) + tốc độ tối đa từng đoạn đường, suy từ OpenStreetMap.

Chạy SAU gen_street_signs.py (dùng chung cách đọc lưới vỉa hè; cần NT_GLB_DIR trỏ tới lưới chưa nén).
Chỉ cắm biển có căn cứ trong OSM, không bịa trạm thu phí hay biển cấm dừng đỗ:
  P.102  cấm đi ngược chiều   đầu ra của đường một chiều
  I.407a đường một chiều       đầu vào của đường một chiều
  P.127  tốc độ tối đa         đầu đoạn có thẻ maxspeed
  W.208  giao với đường ưu tiên  đường nhỏ nhập vào trục chính, nút không đèn
  W.209  có tín hiệu đèn        trục chính, ~45 m trước đèn
  W.225  trẻ em                 ~40 m trước trường học
  I.423  vị trí người đi bộ sang ngang (vạch qua đường không đèn)
  R.303  vòng xuyến             lối vào vòng xuyến

Ghi vào nt_city.json:
  traffic_signs: [[x, z, yaw, mã], ...]   (+Z của biển quay về phía người lái)
  road_rules:    { tên đường: [[tốc độ, một chiều], ...] }  cùng thứ tự với road_names; một chiều: 1 theo chiều nét, -1 ngược, 0 không
"""
import glob
import json
import math
import os
from collections import defaultdict

import gen_street_signs as gs
import osmdata
import shapely
from shapely.geometry import Point
from shapely.strtree import STRtree

RANK = {'primary': 5, 'secondary': 4, 'tertiary': 3, 'primary_link': 4, 'secondary_link': 3, 'tertiary_link': 2,
        'unclassified': 1, 'residential': 1, 'living_street': 0}


def main():
    with open(gs.DATA_JSON, encoding='utf-8') as f:
        data = json.load(f)
    bb = data['bbox']
    inside = lambda x, z: bb['x0'] <= x <= bb['x1'] and bb['z0'] <= z <= bb['z1']
    osm = osmdata.OSM()

    # ---- đường ----
    ways = []  # dict: pts, nids, hw, name, ow, spd, rb
    for wid, (nodes, t) in osm.ways.items():
        hw = t.get('highway')
        if hw not in RANK:
            continue
        nids = [n for n in nodes if n in osm.xy]
        if len(nids) < 2:
            continue
        pts = [(osm.xy[n][0], -osm.xy[n][1]) for n in nids]
        ow = {'yes': 1, '1': 1, '-1': -1}.get(t.get('oneway'), 0)
        rb = t.get('junction') in ('roundabout', 'circular')
        if rb and not ow:
            ow = 1
        try:
            tag = int(t.get('maxspeed', ''))
        except ValueError:
            tag = 0
        ways.append(dict(id=wid, nids=nids, pts=pts, hw=hw, name=t.get('name', ''), ow=ow, rb=rb, tag=tag,
                         lanes=int(t['lanes']) if t.get('lanes', '').isdigit() else 0))

    # Đường đôi: có đoạn một chiều cùng tên chạy ngược hướng trong vòng 35 m
    grid = defaultdict(list)
    for w in ways:
        if w['ow'] and w['name']:
            for a, b in zip(w['pts'], w['pts'][1:]):
                L = math.dist(a, b)
                if L < 0.5:
                    continue
                d = ((b[0] - a[0]) / L * w['ow'], (b[1] - a[1]) / L * w['ow'])
                for k in range(int(L / 15) + 1):
                    p = (a[0] + (b[0] - a[0]) * min(1, k * 15 / L), a[1] + (b[1] - a[1]) * min(1, k * 15 / L))
                    grid[int(p[0] // 40), int(p[1] // 40)].append((p, d, w['name']))

    def is_dual(p, d, name):
        gx, gz = int(p[0] // 40), int(p[1] // 40)
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                for q, e, nm in grid.get((gx + i, gz + j), ()):
                    if nm == name and d[0] * e[0] + d[1] * e[1] < -0.8 and math.dist(p, q) < 35:
                        return True
        return False

    for w in ways:
        w['dual'] = False
        if w['ow'] and w['name']:
            i = len(w['pts']) // 2
            a, b = w['pts'][i - 1], w['pts'][i]
            L = math.dist(a, b) or 1
            d = ((b[0] - a[0]) / L * w['ow'], (b[1] - a[1]) / L * w['ow'])
            w['dual'] = is_dual(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), d, w['name'])
        # Khu đông dân cư, Thông tư 38/2024/TT-BGTVT: đường đôi hoặc một chiều từ 2 làn → 60; còn lại 50
        w['spd'] = w['tag'] or (60 if w['dual'] or (w['ow'] and (w['lanes'] >= 2 or RANK[w['hw']] >= 3)) else 50)

    # ---- quy tắc theo tên đường, cùng bộ lọc + thứ tự với gen_street_signs.road_names ----
    by_id = {w['id']: w for w in ways}
    rules = defaultdict(list)
    for wid, (nodes, t) in osm.ways.items():
        raw = t.get('name')
        if t.get('highway') not in gs.OK_HW or not raw:
            continue
        nm = gs.norm_name(raw)
        pts = [(osm.xy[n][0], -osm.xy[n][1]) for n in nodes if n in osm.xy]
        if gs.is_skip_name(nm) or len(pts) < 2 or not any(inside(*p) for p in pts):
            continue
        w = by_id.get(wid)
        rules[nm].append([w['spd'], w['ow']] if w else [50, 0])
    for nm, lines in data['road_names'].items():
        assert len(rules[nm]) == len(lines), f'lệch thứ tự: {nm}'

    # ---- hình học vỉa hè ----
    road, ground, bld = [], [], []
    for path in sorted(glob.glob(os.path.join(gs.MODELS_DIR, 'nt_city_[0-9][0-9]_[0-9][0-9].glb'))):
        for name, pos, ind in gs.read_glb_meshes(path):
            if name == 'NT_Road':
                road.extend(gs.tri_polys_2d(pos, ind, max_y=0.9))
            elif name == 'NT_Ground':
                ground.extend(gs.tri_polys_2d(pos, ind, min_y=0.05, max_y=0.9))
            else:
                bld.extend(gs.tri_polys_2d(pos, ind))
    bld.extend(gs.read_gen_houses())
    T_road, T_ground, T_bld = STRtree(road), STRtree(ground), STRtree(bld)
    hit = lambda tree, x, z, r: len(tree.query(Point(x, z).buffer(r) if r else Point(x, z), predicate='intersects')) > 0

    obs = [(x, z, 1.0) for key in ('lamps', 'trees', 'palms') for x, z, *_ in data[key]]
    obs += [(x, z, 2.6) for x, z, *_ in data['bus_stops']] + [(s[0], s[1], 1.6) for s in data['street_signs']]
    for x, z, yaw, w, *_ in data['signals']:
        obs.append((x + math.cos(yaw) * (w / 2 + 1), z - math.sin(yaw) * (w / 2 + 1), 1.8))
    T_obs = STRtree(shapely.points([(o[0], o[1]) for o in obs]))
    signs, sg = [], defaultdict(list)

    def place(p, t, code, gap=9.0, same_gap=60.0, max_off=13.0):
        """Cắm bên PHẢI chiều đi t tại p, biển quay về phía người lái (ngược t). Dịch dọc đường vài mét nếu vướng."""
        rx, rz = -t[1], t[0]
        for along in (0, -2, 2, -4, 4, -7, 7):
            bx, bz = p[0] + t[0] * along, p[1] + t[1] * along
            off, seen_road = 1.6, False
            while off < max_off:
                x, z = bx + rx * off, bz + rz * off
                off += 0.4
                if hit(T_bld, x, z, 0.3):
                    break
                if hit(T_road, x, z, 0.35):
                    seen_road = True
                    continue
                if not hit(T_ground, x, z, 0):
                    continue
                if any(math.hypot(x - obs[i][0], z - obs[i][1]) < obs[i][2] for i in T_obs.query(Point(x, z).buffer(3))):
                    continue
                near = [s for i in (-1, 0, 1) for j in (-1, 0, 1) for s in sg[int(x // 60) + i, int(z // 60) + j]]
                if any(math.hypot(x - s[0], z - s[1]) < (same_gap if s[3] == code and math.cos(s[2] - math.atan2(-t[0], -t[1])) > 0.5 else gap) for s in near):
                    return False
                if not seen_road and off > 5:
                    break
                s = [round(x, 2), round(z, 2), round(math.atan2(-t[0], -t[1]), 3), code]
                signs.append(s)
                sg[int(x // 60), int(z // 60)].append(s)
                return True
        return False

    # ---- nhánh đường tại mỗi nút ----
    arms = defaultdict(list)  # nid → [(way, chỉ số đầu, hướng rời nút)]
    for w in ways:
        for i, n in enumerate(w['nids']):
            for step in (1, -1):
                if 0 <= i + step < len(w['nids']):
                    arms[n].append((w, i, step))

    def walk(w, i, step, dist):
        """Điểm cách nút `dist` mét dọc nhánh + hướng RỜI nút tại đó."""
        p = w['pts'][i]
        while 0 <= i + step < len(w['pts']):
            q = w['pts'][i + step]
            L = math.dist(p, q)
            if L > 1e-3:
                d = ((q[0] - p[0]) / L, (q[1] - p[1]) / L)
                if L >= dist or not 0 <= i + 2 * step < len(w['pts']):
                    k = min(dist, L)
                    return (p[0] + d[0] * k, p[1] + d[1] * k), d, dist - k
                dist -= L
            p, i = q, i + step
        return None

    lights = [(s[0], s[1]) for s in data['signals']] + [(osm.xy[n][0], -osm.xy[n][1]) for n, v in osm.nodes.items()
                                                        if v[2].get('highway') == 'traffic_signals' and n in osm.xy]
    near_light = lambda x, z, r: any(math.hypot(x - a, z - b) < r for a, b in lights)
    cnt = defaultdict(int)

    def put(code, *a, **k):
        if place(*a, code, **k):
            cnt[code] += 1

    for n, ar in arms.items():
        if len(ar) < 3:
            continue
        x, z = osm.xy[n][0], -osm.xy[n][1]
        if not inside(x, z):
            continue
        top = max(RANK[w['hw']] for w, _, _ in ar)
        rb = any(w['rb'] for w, _, _ in ar)
        for w, i, step in ar:
            if w['rb']:
                continue
            flow = w['ow'] * step  # 1: xe đi RỜI nút, -1: xe đi VÀO nút
            back = 6 + 2.2 * top   # lùi khỏi tâm nút theo bề rộng đường cắt ngang
            r = walk(w, i, step, back)
            if not r or r[2] > 3:
                continue
            p, d, _ = r
            into = (-d[0], -d[1])
            if w['ow'] and not w['dual'] and w['name'] and not w['hw'].endswith('_link'):
                if flow < 0:
                    put('P102', p, d)      # người định rẽ vào đi theo hướng rời nút
                else:
                    put('I407a', p, d)
            if flow <= 0 and rb and RANK[w['hw']] >= 2:
                put('R303', p, into)
            elif flow <= 0 and top >= 4 and RANK[w['hw']] <= 2 and not near_light(x, z, 38):
                put('W208', p, into, same_gap=25)

    # đèn tín hiệu phía trước, trường học, vạch qua đường, tốc độ
    schools = []
    for n, v in osm.nodes.items():
        if v[2].get('amenity') in ('school', 'kindergarten') and n in osm.xy:
            schools.append((osm.xy[n][0], -osm.xy[n][1]))
    for wid, (nodes, t) in osm.ways.items():
        if t.get('amenity') in ('school', 'kindergarten'):
            c = [osm.xy[n] for n in nodes if n in osm.xy]
            if c:
                schools.append((sum(p[0] for p in c) / len(c), -sum(p[1] for p in c) / len(c)))
    for n, ar in arms.items():
        x, z = osm.xy[n][0], -osm.xy[n][1]
        if not inside(x, z):
            continue
        tag = osm.nodes[n][2]
        if tag.get('highway') == 'traffic_signals' or (tag.get('highway') == 'crossing' and tag.get('crossing') != 'traffic_signals'):
            sig = tag['highway'] == 'traffic_signals'
            for w, i, step in ar:
                if w['ow'] * step > 0 or RANK[w['hw']] < 3:
                    continue
                r = walk(w, i, step, 45 if sig else 3)
                if r:
                    put('W209' if sig else 'I423', r[0], (-r[1][0], -r[1][1]), same_gap=120 if sig else 25)
    for sx, sz in schools:
        best = None
        for w in ways:
            for i, (px, pz) in enumerate(w['pts']):
                dd = math.hypot(px - sx, pz - sz)
                if dd < 110 and RANK[w['hw']] >= 1 and (best is None or dd < best[0]):
                    best = (dd, w, i)
        if best:
            _, w, i = best
            for step in (1, -1):
                if w['ow'] * step > 0:
                    continue
                r = walk(w, i, step, 40)
                if r:
                    put('W225', r[0], (-r[1][0], -r[1][1]))
    for w in ways:
        if not w['tag'] or w['rb'] or w['tag'] < 20:
            continue
        for i, step in ((0, 1), (len(w['pts']) - 1, -1)):
            if w['ow'] * step < 0 or math.dist(w['pts'][0], w['pts'][-1]) < 60:
                continue
            r = walk(w, i, step, 18)
            if r and inside(*r[0]):
                put(f"P127_{w['tag']}", r[0], r[1], same_gap=350)

    data['traffic_signs'] = signs
    data['road_rules'] = {k: rules[k] for k in data['road_names']}
    with open(gs.DATA_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(len(signs), 'biển:', dict(cnt), '— đường đôi:', sum(w['dual'] for w in ways))
    for s in signs:
        assert not hit(T_road, s[0], s[1], 0) and not hit(T_bld, s[0], s[1], 0)


if __name__ == '__main__':
    main()
