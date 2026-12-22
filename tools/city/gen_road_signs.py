# -*- coding: utf-8 -*-
"""Biển chỉ hướng ở nút giao lớn, R.420 / R.421 ở cửa ngõ, suy từ OpenStreetMap (QCVN 41); ram dốc vỉa hè ở vạch sang đường.

Chạy SAU gen_traffic_signs.py (né các biển đã cắm; NT_GLB_DIR trỏ tới lưới CHƯA nén). Không đụng biển cũ.
Ghi vào nt_city.json:
  dir_signs:   [[x, z, yaw, rộng, [[mũi tên 'S'|'L'|'R', tên đường, nơi đến hoặc ''], ...]], ...]
  extra_signs: [[x, z, yaw, 'R420'|'R421'], ...]
  curb_ramps:  [[x, z, yaw], ...]   giữa mép bó vỉa ở đầu vạch sang đường (node highway=crossing); +Z quay ra lòng đường
Chỉ ghi tên đường mà nhánh rẽ đó đi vào được (đúng chiều, đúng biển cấm rẽ trong OSM); "nơi đến" là cầu / công trình
mà đi tiếp theo đúng con đường ấy sẽ chạy ngang qua. Nút thiếu căn cứ thì không cắm.
"""
import glob
import json
import math
import os
from collections import defaultdict

import gen_street_signs as gs
import osmdata
import shapely
from gen_traffic_signs import RANK
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree

LANDMARKS = {'tram_huong': 'Tháp Trầm Hương', 'ga_nhatrang': 'Ga Nha Trang', 'nha_tho_chinh_toa': 'Nhà thờ Núi',
             'chua_long_son': 'Chùa Long Sơn', 'thap_po_nagar': 'Tháp Bà Po Nagar', 'cho_dam': 'Chợ Đầm'}
# khoảng cách từ biển tới tâm cụm nút, và bề rộng biển (thử bản hẹp khi vỉa hè chật)
BACK = (38, 46, 32, 56, 26, 68)
WIDTHS = (2.4, 1.9)


def main():
    with open(gs.DATA_JSON, encoding='utf-8') as f:
        data = json.load(f)
    bb = data['bbox']
    inside = lambda x, z, m=0: bb['x0'] + m <= x <= bb['x1'] - m and bb['z0'] + m <= z <= bb['z1'] - m
    osm = osmdata.OSM()
    xy = lambda n: (osm.xy[n][0], -osm.xy[n][1])

    ways = {}
    for wid, (nodes, t) in osm.ways.items():
        if t.get('highway') not in RANK:
            continue
        nids = [n for n in nodes if n in osm.xy]
        if len(nids) < 2:
            continue
        rb = t.get('junction') in ('roundabout', 'circular')
        ow = {'yes': 1, '1': 1, '-1': -1}.get(t.get('oneway'), 0) or (1 if rb else 0)
        nm = gs.norm_name(t['name']) if t.get('name') else ''
        if nm and gs.is_skip_name(nm):
            nm = ''
        ways[wid] = dict(id=wid, nids=nids, rank=RANK[t['highway']], name=nm, ow=ow, rb=rb,
                         bridge=t.get('bridge') not in (None, 'no'), bname=t.get('bridge:name') or '')
    arms = defaultdict(list)  # nút → [(way, chỉ số, bước)]
    for w in ways.values():
        for i, n in enumerate(w['nids']):
            for step in (1, -1):
                if 0 <= i + step < len(w['nids']):
                    arms[n].append((w, i, step))

    # ---- gom nút giao: các nút cách nhau < 40 m (đường đôi, đảo giữa) và cả vòng xuyến là một ----
    major = [n for n, a in arms.items() if len(a) >= 3 and any(w['rank'] >= 3 for w, _, _ in a) and inside(*xy(n))]
    par = {n: n for n in major}

    def root(n):
        while par[n] != n:
            par[n] = par[par[n]]
            n = par[n]
        return n

    for i, a in enumerate(major):
        for b in major[i + 1:]:
            if math.dist(xy(a), xy(b)) < 40:
                par[root(a)] = root(b)
    for w in ways.values():
        if w['rb']:
            on = [n for n in w['nids'] if n in par]
            for n in on[1:]:
                par[root(n)] = root(on[0])
    clusters = defaultdict(list)
    for n in major:
        clusters[root(n)].append(n)
    # "nút giao lớn": ít nhất hai con đường cấp 3 trở lên, khác tên, gặp nhau
    clusters = {k: v for k, v in clusters.items() if len({w['name'] for n in v for w, _, _ in arms[n] if w['rank'] >= 3 and w['name']}) >= 2}

    def next_arm(w, i, step):
        """Tới cuối way thì đi tiếp sang way nối liền (cùng tên trước, rồi thẳng nhất)."""
        n = w['nids'][i]
        a, b = xy(w['nids'][i - step]), xy(n)
        h = math.atan2(b[1] - a[1], b[0] - a[0])
        best = None
        for v, j, s in arms[n]:
            if v['id'] == w['id'] or v['ow'] * s < 0:
                continue
            c = xy(v['nids'][j + s])
            d = abs((math.atan2(c[1] - b[1], c[0] - b[0]) - h + math.pi) % (2 * math.pi) - math.pi)
            key = (v['name'] != w['name'], d)
            if d < 1.4 and (best is None or key < best[0]):
                best = (key, v, j, s)
        return best and best[1:]

    # ---- cấm rẽ ----
    bans = []  # (nút qua, way vào, loại)
    for _, (mem, t) in osm.rels.items():
        kind = t.get('restriction')
        if t.get('type') != 'restriction' or not kind:
            continue
        via = [r for ty, r, role in mem if ty == 'node' and role == 'via']
        frm = [r for ty, r, role in mem if ty == 'way' and role == 'from']
        if via and frm:
            bans.append((via[0], frm[0], kind))

    lm = []
    for q in data['landmarks']:
        if q['key'] in LANDMARKS:
            fp = q.get('footprint') or []
            lm.append((LANDMARKS[q['key']], Polygon(fp) if len(fp) > 3 else Point(q['x'], q['z'])))

    def destination(path, road):
        """Cầu / công trình đầu tiên gặp khi đi tiếp theo đúng con đường ấy (tối đa 1,6 km)."""
        w, i, step = path
        dist, p = 0.0, xy(w['nids'][i])
        seen = set()
        while dist < 1600:
            if not 0 <= i + step < len(w['nids']):
                nx = next_arm(w, i, step)
                if not nx:
                    return ''
                w, i, step = nx
                if (w['id'], step) in seen:
                    return ''
                seen.add((w['id'], step))
            if w['ow'] * step < 0 or (w['name'] and road and w['name'] != road and not w['name'].startswith('Cầu ')):
                return ''
            i += step
            q = xy(w['nids'][i])
            seg = LineString([p, q])
            dist += seg.length
            p = q
            if dist < 60 or not inside(*q):
                continue
            if w['bridge']:
                for nm in (w['bname'], w['name']):
                    if nm.startswith('Cầu ') and not nm.endswith(' cũ') and 'vượt' not in nm:
                        return nm if nm != road else ''
            for nm, g in lm:
                if g.distance(seg) < 45:
                    return nm
        return ''

    # ---- hình học ----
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
    hit = lambda tree, x, z, r=0: len(tree.query(Point(x, z).buffer(r) if r else Point(x, z), predicate='intersects')) > 0

    # vật sẵn có: (x, z, bán kính, che biển?)
    obs = [(x, z, 0.35, False) for x, z, *_ in data['lamps']]
    obs += [(x, z, 1.5, True) for key in ('trees', 'palms') for x, z, *_ in data[key]]
    obs += [(x, z, 2.0, True) for x, z, *_ in data['bus_stops']]
    obs += [(s[0], s[1], 0.5, True) for s in data['street_signs'] + data['traffic_signs']]
    for x, z, yaw, w, *_ in data['signals']:
        obs.append((x + math.cos(yaw) * (w / 2 + 1), z - math.sin(yaw) * (w / 2 + 1), 0.6, True))
    grid = defaultdict(list)

    def add_obs(o):
        grid[int(o[0] // 20), int(o[1] // 20)].append(o)

    for o in obs:
        add_obs(o)

    def near_obs(x, z):
        gx, gz = int(x // 20), int(z // 20)
        return (o for i in (-1, 0, 1) for j in (-1, 0, 1) for o in grid.get((gx + i, gz + j), ()))

    def fits(x, z, t, w, front, clear):
        """Biển rộng w tại (x,z), xe đi theo t: không lấn đường / nhà, không đụng vật khác, phía trước thoáng."""
        rx, rz = -t[1], t[0]
        for k in (-0.5, -0.25, 0, 0.25, 0.5):
            sx, sz = x + rx * w * k, z + rz * w * k
            if hit(T_road, sx, sz, 0.2) or hit(T_bld, sx, sz, 0.25):
                return False
        if not all(hit(T_ground, x + rx * w * k, z + rz * w * k) for k in (-0.34, 0, 0.34)):
            return False
        for ox, oz, r, hides in near_obs(x, z):
            dx, dz = ox - x, oz - z
            al, lat = dx * t[0] + dz * t[1], dx * rx + dz * rz
            if abs(al) < r + clear and abs(lat) < w / 2 + r:
                return False
            # che mắt người lái (phía trước biển) hoặc bị biển này che (phía sau)
            if hides and -front < al < 8 and abs(lat) < w / 2 + 0.2:
                return False
        return True

    def stand(p, t, w, front=12, clear=0.5):
        """Tìm chỗ đứng bên PHẢI chiều đi t, mép biển cách bó vỉa ≥ 0,3 m."""
        rx, rz = -t[1], t[0]
        for along in (0, -3, 3, -6, 6, -9, 9):
            bx, bz = p[0] + t[0] * along, p[1] + t[1] * along
            if not hit(T_road, bx, bz, 1.0):
                continue
            off = 0.0
            while off < 16 and hit(T_road, bx + rx * off, bz + rz * off):
                off += 0.2
            for extra in (0.3, 0.6, 1.0, 1.5):
                o = off + w / 2 + extra
                x, z = bx + rx * o, bz + rz * o
                if fits(x, z, t, w, front, clear):
                    return (round(x, 2), round(z, 2), round(math.atan2(-t[0], -t[1]), 3))
        return None

    # ---- biển chỉ hướng ----
    boards = []
    for nodes in clusters.values():
        cx = sum(xy(n)[0] for n in nodes) / len(nodes)
        cz = sum(xy(n)[1] for n in nodes) / len(nodes)
        rad = max(math.dist((cx, cz), xy(n)) for n in nodes)
        limit = rad + 28
        inc, out = [], []  # nhánh xe đi vào / đi ra
        for n in nodes:
            for w0, i0, s0 in arms[n]:
                w, i, step = w0, i0, s0
                used, name, path, ok_out, ok_in = [w['id']], '', [n], True, True
                for _ in range(200):
                    if not 0 <= i + step < len(w['nids']):
                        # đi tiếp theo hình học (chiều được xét riêng cho từng hướng vào / ra)
                        m = w['nids'][i]
                        cand = [(v, j, s) for v, j, s in arms[m] if v['id'] not in used]
                        same = [c for c in cand if c[0]['name'] == w['name']]
                        if not cand:
                            break
                        w, i, step = (same or cand)[0]
                        used.append(w['id'])
                    ok_out &= w['ow'] * step >= 0
                    ok_in &= w['ow'] * step <= 0
                    name = name or w['name']
                    a = xy(w['nids'][i])
                    i += step
                    b = xy(w['nids'][i])
                    path.append(w['nids'][i])
                    if w['nids'][i] in nodes:
                        break
                    if math.dist((cx, cz), b) >= limit:
                        L = math.dist(a, b) or 1
                        d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
                        arm = dict(n=n, w=w, i=i, step=step, w0=w0, i0=i0, s0=s0, name=name, rank=w0['rank'],
                                   p=b, d=d, ways=set(used), ids=used)
                        if ok_out and name and w0['rank'] >= 3:
                            out.append(arm)
                        if ok_in and w0['rank'] >= 3:
                            inc.append(arm)
                        break
        done = []
        for a in sorted(inc, key=lambda q: -q['rank']):
            placed = None
            for back in BACK:
                # đi lùi từ tâm cụm ra ngoài theo nhánh vào
                w, i, step = a['w0'], a['i0'], a['s0']
                p, d, used = xy(a['n']), None, {w['id']}
                for _ in range(200):
                    if not 0 <= i + step < len(w['nids']):
                        cand = [(v, j, s) for v, j, s in arms[w['nids'][i]] if v['id'] not in used and v['ow'] * s <= 0]
                        same = [c for c in cand if c[0]['name'] == w['name']]
                        if not cand:
                            break
                        w, i, step = (same or cand)[0]
                        used.add(w['id'])
                    if w['ow'] * step > 0 or w['bridge']:
                        break
                    i += step
                    q = xy(w['nids'][i])
                    if math.dist((cx, cz), q) >= rad + back:
                        L = math.dist(p, q) or 1
                        d = ((q[0] - p[0]) / L, (q[1] - p[1]) / L)
                        lo, hi = 0.0, 1.0
                        for _ in range(20):
                            m = (lo + hi) / 2
                            if math.dist((cx, cz), (p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m)) < rad + back:
                                lo = m
                            else:
                                hi = m
                        p = (p[0] + (q[0] - p[0]) * hi, p[1] + (q[1] - p[1]) * hi)
                        break
                    p = q
                if not d or not inside(*p, 20):
                    continue
                t = (-d[0], -d[1])
                if any(math.dist(p, q) < 70 and t[0] * e[0] + t[1] * e[1] > 0.6 for q, e in done):
                    break
                # các hướng đi được
                rx, rz = -t[1], t[0]
                best = {}
                for e in out:
                    al, lat = e['d'][0] * t[0] + e['d'][1] * t[1], e['d'][0] * rx + e['d'][1] * rz
                    ang = math.degrees(math.atan2(lat, al))
                    if abs(ang) > 135:
                        continue
                    k = 'S' if abs(ang) < 40 else 'R' if ang > 0 else 'L'
                    banned = False
                    for via, frm, kind in bans:
                        if via in nodes and frm in a['ways']:
                            turn = 'L' if 'left' in kind else 'R' if 'right' in kind else 'S'
                            if kind.startswith('no_') and kind != 'no_u_turn' and turn == k or kind.startswith('only_') and turn != k:
                                banned = True
                    if banned:
                        continue
                    key = (e['rank'], -abs(ang - {'S': 0, 'L': -90, 'R': 90}[k]))
                    if k not in best or key > best[k][0]:
                        best[k] = (key, e)
                here = a['name']
                rows = []
                for k in 'SLR':
                    if k in best:
                        e = best[k][1]
                        dest = destination((e['w0'], e['i0'], e['s0']), e['name'])
                        rows.append([k, e['name'], dest])
                if len(rows) < 2 or not any(r[0] != 'S' and r[1] != here for r in rows):
                    break
                for wd in WIDTHS:
                    s = stand(p, t, wd)
                    if s:
                        placed = [*s, wd, rows]
                        break
                if placed:
                    boards.append(placed)
                    done.append((p, t))
                    for k in (-0.4, 0, 0.4):
                        yaw = placed[2]
                        add_obs((placed[0] + math.cos(yaw) * wd * k, placed[1] - math.sin(yaw) * wd * k, 0.5, True))
                    break

    # ---- cửa ngõ: trục chính (primary / secondary) cắt khung dữ liệu thu vào 120 m ----
    extra, gates = [], []
    M = 120
    for w in sorted(ways.values(), key=lambda q: -q['rank']):
        if w['rank'] < 4 or w['rb']:
            continue
        for i in range(len(w['nids']) - 1):
            a, b = xy(w['nids'][i]), xy(w['nids'][i + 1])
            ia, ib = inside(*a, M), inside(*b, M)
            if ia == ib:
                continue
            lo, hi = (a, b) if ia else (b, a)  # lo ở trong, hi ở ngoài
            L = math.dist(lo, hi) or 1
            into = ((lo[0] - hi[0]) / L, (lo[1] - hi[1]) / L)
            u, v = 0.0, 1.0
            for _ in range(20):
                m = (u + v) / 2
                q = (lo[0] + (hi[0] - lo[0]) * m, lo[1] + (hi[1] - lo[1]) * m)
                u, v = (m, v) if inside(*q, M) else (u, m)
            p = (lo[0] + (hi[0] - lo[0]) * u, lo[1] + (hi[1] - lo[1]) * u)
            inward_nodes = -1 if ia else 1  # chiều đi vào trong, tính theo thứ tự nút của way
            for code, t, sense in (('R420', into, inward_nodes), ('R421', (-into[0], -into[1]), -inward_nodes)):
                if w['ow'] * sense < 0:
                    continue
                if any(c == code and math.dist(p, q) < 150 and t[0] * e[0] + t[1] * e[1] > 0.6 for c, q, e in gates):
                    continue
                for shift in (0, 25, -25, 50, 80):  # vướng thì dịch vào trong
                    q = (p[0] + into[0] * shift, p[1] + into[1] * shift)
                    s = stand(q, t, 1.0, front=10, clear=1.5)
                    if s:
                        extra.append([*s, code])
                        gates.append((code, p, t))
                        add_obs((s[0], s[1], 0.7, True))
                        break

    # ---- ram dốc ở hai đầu vạch sang đường (cùng node với vạch sơn trong build_city.py) ----
    ramps = []
    for n, v in osm.nodes.items():
        if v[2].get('highway') != 'crossing' or n not in arms or not inside(*xy(n)):
            continue
        w, i, step = max(arms[n], key=lambda a: a[0]['rank'])
        a, b = xy(n), xy(w['nids'][i + step])
        L = math.dist(a, b)
        if L < 0.05:
            continue
        u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        for side in (1, -1):
            nx, nz = -u[1] * side, u[0] * side

            def edge(s):
                """khoảng cách từ tim đường tới mép bó vỉa, tại vị trí lệch s dọc đường"""
                px, pz = a[0] + u[0] * s, a[1] + u[1] * s
                if not hit(T_road, px, pz, 0.05):
                    return None
                o = 0.0
                while o < 14 and hit(T_road, px + nx * o, pz + nz * o):
                    o += 0.05
                lo, hi = max(0.0, o - 0.05), o
                for _ in range(8):
                    m = (lo + hi) / 2
                    lo, hi = (m, hi) if hit(T_road, px + nx * m, pz + nz * m) else (lo, m)
                return hi if o < 14 else None

            es = [edge(s) for s in (-0.9, 0.0, 0.9)]
            # mép phải thẳng (không ở góc cua), sau mép là vỉa hè rộng ≥ 1,2 m
            if None in es or abs(es[0] + es[2] - 2 * es[1]) > 0.04 or abs(es[2] - es[0]) > 0.4:
                continue
            e = (es[0] + es[1] + es[2]) / 3
            k = (es[2] - es[0]) / 1.8
            h = math.hypot(1, k)
            ox, oz = (nx - u[0] * k) / h, (nz - u[1] * k) / h  # pháp tuyến mép, hướng ra phía vỉa
            px, pz = a[0] + nx * e, a[1] + nz * e
            if not all(hit(T_ground, px + ox * d + u[0] * s, pz + oz * d + u[1] * s) for d in (0.15, 0.7, 1.2) for s in (-0.8, 0, 0.8)):
                continue
            # mép trên phải bám đúng bó vỉa suốt bề rộng: lùi 3 cm là vỉa, tiến 3 cm là lòng đường
            if not all(hit(T_road, px - ox * 0.03 + oz * s, pz - oz * 0.03 - ox * s) and not any(hit(T_road, px + ox * d + oz * s, pz + oz * d - ox * s) for d in (0.03, 0.08, 0.15))
                       for s in (-0.9, -0.45, 0, 0.45, 0.9)):
                continue
            if any(math.dist((px, pz), (q[0], q[1])) < 2.5 for q in ramps):
                continue
            ramps.append([round(px, 2), round(pz, 2), round(math.atan2(-ox, -oz), 3)])

    data['curb_ramps'] = ramps
    data['dir_signs'] = boards
    data['extra_signs'] = extra
    with open(gs.DATA_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(len(major), 'nút,', len(clusters), 'cụm;', len(boards), 'biển chỉ hướng;',
          sum(e[3] == 'R420' for e in extra), 'R.420,', sum(e[3] == 'R421' for e in extra), 'R.421;', len(ramps), 'ram dốc')


if __name__ == '__main__':
    main()
