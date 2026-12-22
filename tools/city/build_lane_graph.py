# -*- coding: utf-8 -*-
"""Đồ thị làn đường cho xe AI, suy từ OpenStreetMap → assets/data/nt_lane_graph.json

Nút giao = cụm nút OSM nối nhau bằng đoạn ngắn (đường đôi cắt đường nhánh thành MỘT ngã tư). Đoạn = khúc đường giữa hai cụm.
Bề rộng lòng đường lấy đúng hàm của build_city.py nên xe chạy khớp mặt đường đã dựng; cao độ cầu lấy từ lưới NT_Road.
Cần NT_GLB_DIR trỏ tới lưới chưa nén (xem gen_street_signs.py).

  segs:  [[cụm đầu, cụm cuối, một chiều(1/-1/0), nửa bề rộng, tốc độ, hạng, chỉ xe máy, lùi đầu, lùi cuối, [x, z, y, ...]], ...]
  nodes: [[x, z, có đèn, bán kính, lệch pha], ...]
  turns: [[cụm, đoạn vào, chiều vào, đoạn ra, chiều ra], ...]     chiều 1 = theo nét, -1 = ngược nét
  phase: { "đoạn,chiều": 0|1 }                                    nhóm pha đèn của hướng vào
Đồng thời thay danh sách đèn tín hiệu trong nt_city.json: mỗi hướng vào ngã tư có đèn một trụ
  signals: [[x, z, yaw, bề rộng, cụm, nhóm pha, lệch pha], ...]
"""
import glob
import json
import math
import os
from collections import defaultdict, deque

import numpy as np
from shapely.geometry import LineString, Point
from shapely.strtree import STRtree

import build_city as bc
import gen_street_signs as gs
import osmdata

RANK = {'trunk': 5, 'primary': 5, 'secondary': 4, 'tertiary': 3, 'unclassified': 2, 'residential': 1, 'living_street': 0}
OUT = os.path.join(gs.ROOT, 'assets', 'data', 'nt_lane_graph.json')
JOIN = 20.0


def main():
    data = json.load(open(gs.DATA_JSON, encoding='utf-8'))
    bb = data['bbox']
    osm = osmdata.OSM()
    inside = lambda p, m=0: bb['x0'] - m <= p[0] <= bb['x1'] + m and bb['z0'] - m <= p[1] <= bb['z1'] + m
    P = {n: (x, -y) for n, (x, y) in osm.xy.items()}

    roads = []
    for wid, (nds, t) in osm.ways.items():
        hw = t.get('highway', '')
        base = hw.replace('_link', '')
        if base not in RANK or t.get('area') == 'yes' or t.get('tunnel') not in (None, 'no'):
            continue
        ln = osm.way_line(wid)
        if ln is None:
            continue
        r = bc.road_from_tags(wid, ln, nds, t)
        if r.alley or r.width < 3.2:
            continue
        ow = 0 if not r.oneway else (-1 if t.get('oneway') == '-1' else 1)
        nids = [n for n in nds if n in P]
        if len(nids) >= 2:
            roads.append((r, ow, nids, t))

    # chỉ giữ phần trong bản đồ
    use = defaultdict(int)
    cut = []
    for r, ow, nids, t in roads:
        run = []
        for n in nids + [None]:
            if n is not None and inside(P[n]):
                run.append(n)
            else:
                if len(run) >= 2:
                    cut.append((r, ow, run, t))
                run = []
    for r, ow, nids, t in cut:
        for i, n in enumerate(nids):
            use[n] += 1 if i in (0, len(nids) - 1) else 2
    raw = []  # đoạn OSM giữa hai nút giao
    for r, ow, nids, t in cut:
        s = 0
        for i in range(1, len(nids)):
            if i == len(nids) - 1 or use[nids[i]] >= 3:
                raw.append((r, ow, nids[s:i + 1], t))
                s = i
    deg = defaultdict(int)
    for _, _, n, _ in raw:
        deg[n[0]] += 1
        deg[n[-1]] += 1
    length = lambda n: sum(math.dist(P[a], P[b]) for a, b in zip(n, n[1:]))

    # gom cụm
    par = {}

    def find(a):
        par.setdefault(a, a)
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    members = defaultdict(set)
    for n in deg:
        members[find(n)].add(n)
    for r, ow, n, t in sorted(raw, key=lambda q: length(q[2])):
        if length(n) > JOIN:
            break
        a, b = find(n[0]), find(n[-1])
        if a == b or deg[n[0]] < 3 or deg[n[-1]] < 3:
            continue
        both = [P[q] for q in members[a] | members[b]]
        if max(math.dist(p, q) for p in both for q in both) > 46:
            continue
        par[b] = a
        members[a] |= members.pop(b)
    cid = {}
    nodes = []
    for root, ms in members.items():
        for m in ms:
            cid[m] = len(nodes)
        q = [P[m] for m in ms]
        nodes.append(dict(x=sum(p[0] for p in q) / len(q), z=sum(p[1] for p in q) / len(q), ms=ms, sig=0))
    sigs = [P[n] for n, v in osm.nodes.items() if v[2].get('highway') == 'traffic_signals' and n in P]
    for s in sigs:
        best = min((min(math.dist(P[m], s) for m in c['ms']), i) for i, c in enumerate(nodes) if len(c['ms']) > 1 or deg[next(iter(c['ms']))] >= 3)
        if best[0] < 32:
            nodes[best[1]]['sig'] = 1

    # đoạn ngoài + liên thông trong cụm
    segs, inner = [], defaultdict(list)
    for r, ow, n, t in raw:
        a, b = cid[n[0]], cid[n[-1]]
        if a == b and length(n) < 60:
            if ow >= 0:
                inner[n[0]].append(n[-1])
            if ow <= 0:
                inner[n[-1]].append(n[0])
            nodes[a].setdefault('iw', []).append(r.width)
            continue
        spd = bc.fnum(t.get('maxspeed')) or 0
        rk = RANK[r.hw]
        spd = spd or (60 if ow and rk >= 4 else 50 if rk >= 3 else 38 if rk >= 1 else 25)
        segs.append(dict(r=r, ow=ow, n=n, a=a, b=b, spd=spd, rk=rk, moto=int(r.width < (3.6 if ow else 5.0)), w=r.width))

    def head(s, end):
        """hướng rời cụm ở đầu nét (end=0) hoặc cuối nét (end=1)"""
        q = [P[k] for k in (s['n'] if not end else s['n'][::-1])]
        p0 = q[0]
        for p in q[1:]:
            if math.dist(p0, p) > 7 or p is q[-1]:
                d = math.dist(p0, p) or 1
                return ((p[0] - p0[0]) / d, (p[1] - p0[1]) / d)
    at = defaultdict(list)
    for i, s in enumerate(segs):
        at[s['a']].append((i, 0))
        at[s['b']].append((i, 1))
    for i, s in enumerate(segs):
        L = length(s['n'])
        s['L'] = L
        for end, key in ((0, 'ta'), (1, 'tb')):
            c, me = s['b' if end else 'a'], head(s, end)
            node_p = P[s['n'][-1 if end else 0]]
            back = 0.0
            if len(at[c]) >= 3:
                for j, e2 in at[c]:
                    if j == i:
                        continue
                    o, h2 = segs[j], head(segs[j], e2)
                    crs = abs(me[0] * h2[1] - me[1] * h2[0])
                    dot = me[0] * h2[0] + me[1] * h2[1]
                    q = P[o['n'][-1 if e2 else 0]]
                    dx, dz = q[0] - node_p[0], q[1] - node_p[1]
                    along = dx * me[0] + dz * me[1]  # nhánh kia gắn vào phía ngoài hơn
                    if crs < 0.45:
                        if dot > 0 and abs(dx * me[1] - dz * me[0]) < (s['w'] + o['w']) / 2 and along < 16:  # tách/nhập xiên: lùi tới khi hai lòng đường rời nhau
                            back = max(back, max(0, along) + min(30.0, (s['w'] + o['w']) / 2 / max(crs, 0.05)))
                        continue
                    if along < 16:
                        back = max(back, max(0, along) + o['w'] / 2 / crs + 2.6)
                for w in nodes[c].get('iw', []):
                    back = max(back, 3.0)
            s[key] = min(back, L * 0.42)

    # rẽ: tới được qua các đoạn trong cụm, không quay đầu
    turns = []
    for c in range(len(nodes)):
        ins = [(i, e) for i, e in at[c] if (segs[i]['ow'] >= 0 if e == 1 else segs[i]['ow'] <= 0)]
        outs = [(i, e) for i, e in at[c] if (segs[i]['ow'] >= 0 if e == 0 else segs[i]['ow'] <= 0)]
        for i, e in ins:
            src = segs[i]['n'][-1 if e else 0]
            seen, dq = {src}, deque([src])
            while dq:
                for k in inner[dq.popleft()]:
                    if k not in seen:
                        seen.add(k)
                        dq.append(k)
            h = head(segs[i], e)
            opts, uturn = [], []
            for j, f in outs:
                if segs[j]['n'][-1 if f else 0] not in seen:
                    continue
                g = head(segs[j], f)
                cosv = -(h[0] * g[0] + h[1] * g[1])  # 1 = đi thẳng
                (uturn if (j == i or cosv < -0.86) else opts).append([c, i, 1 if e else -1, j, 1 if f == 0 else -1])
            turns += opts or ([] if len(at[c]) > 1 else uturn)

    # pha đèn: trục chính theo hướng vào có hạng cao nhất
    phase, poles = {}, []
    for c, nd in enumerate(nodes):
        if not nd['sig']:
            continue
        ins = [(i, e) for i, e in at[c] if (segs[i]['ow'] >= 0 if e == 1 else segs[i]['ow'] <= 0)]
        if len(ins) < 2:
            nd['sig'] = 0
            continue
        m = max(ins, key=lambda q: (segs[q[0]]['rk'], segs[q[0]]['w']))
        ax = head(segs[m[0]], m[1])
        for i, e in ins:
            h = head(segs[i], e)
            g = 0 if abs(h[0] * ax[0] + h[1] * ax[1]) > 0.72 else 1
            phase[f'{i},{1 if e else -1}'] = g

    # cao độ: chỉ các đoạn chạm cầu cao mới cần, nhưng lấy hết cho chắc
    tris, ys = [], []
    for path in sorted(glob.glob(os.path.join(gs.MODELS_DIR, 'nt_city_[0-9][0-9]_[0-9][0-9].glb'))):
        for name, pos, ind in gs.read_glb_meshes(path):
            if name != 'NT_Road':
                continue
            v = pos[ind]
            v = v[v[:, :, 1].max(1) > 0.02]
            for t in v:
                q = gs.shapely.Polygon(t[:, [0, 2]])
                if q.area > 1e-3:
                    tris.append(q)
                    ys.append(t)
    tree = STRtree(tris)

    def height(x, z, high):
        hs = []
        for k in tree.query(Point(x, z), predicate='intersects'):
            a, b, c = ys[int(k)].astype(float)
            d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
            u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d
            w = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d
            hs.append(u * a[1] + w * b[1] + (1 - u - w) * c[1])
        return max(hs) if hs and high else 0.0  # đường dưới gầm cầu luôn ở mặt đất (lưới lọc chỉ còn mặt cầu)
    bridge_ids = {w for w, (n, t) in osm.ways.items() if t.get('bridge') not in (None, 'no')}
    out = []
    for s in segs:
        ln = bc.smooth_line(LineString([P[k] for k in s['n']]), set())  # cùng cách bo nét với build_city.py
        near_high = len(tree.query(ln.buffer(3), predicate='intersects')) > 0
        hi = s['r'].wid in bridge_ids
        if near_high:
            ds = np.linspace(0, ln.length, max(2, int(ln.length / 8) + 1))
            pts = [ln.interpolate(d).coords[0] for d in ds]
        else:
            pts = list(ln.simplify(0.15).coords)
        flat = []
        for x, z in pts:
            flat += [round(x, 2), round(z, 2), round(height(x, z, hi), 2) if near_high else 0]
        out.append([s['a'], s['b'], s['ow'], round(s['w'] / 2, 2), s['spd'], s['rk'], s['moto'], round(s['ta'], 1), round(s['tb'], 1), flat])
    for key, g in phase.items():
        i, d = map(int, key.split(','))
        s = segs[i]
        if s['rk'] < 1:
            continue
        ln = LineString([P[k] for k in s['n']])
        back = s['tb'] if d > 0 else s['ta']
        p = ln.interpolate(ln.length - back if d > 0 else back).coords[0]
        h = head(s, 1 if d > 0 else 0)
        t = (-h[0], -h[1])  # chiều xe đi vào
        w = s['w'] if s['ow'] else s['w'] / 2
        off = 0 if s['ow'] else s['w'] / 4
        rx, rz = -t[1], t[0]
        # yaw theo quy ước cũ: signalPos cộng (cos yaw, -sin yaw)·(w/2+1) = sang phải chiều đi
        poles.append([round(p[0] + rx * off, 2), round(p[1] + rz * off, 2), round(math.atan2(-rz, rx), 3), round(w, 1), s['b' if d > 0 else 'a'], g, s['b' if d > 0 else 'a'] * 7 % 23])
    json.dump(dict(nodes=[[round(n['x'], 1), round(n['z'], 1), n['sig'], round(max(math.dist((n['x'], n['z']), P[m]) for m in n['ms']) + 8, 1), i * 7 % 23] for i, n in enumerate(nodes)],
                   segs=out, turns=turns, phase=phase), open(OUT, 'w'), separators=(',', ':'))
    data['signals'] = poles
    json.dump(data, open(gs.DATA_JSON, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('cụm', len(nodes), '(có đèn', sum(n['sig'] for n in nodes), ') đoạn', len(segs), 'rẽ', len(turns), 'trụ đèn', len(poles), 'cỡ', os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main()
