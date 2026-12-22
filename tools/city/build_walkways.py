# -*- coding: utf-8 -*-
"""Lối đi bộ cho người: đường gấp khúc giữa vỉa hè hai bên các phố có tên, lối dạo Quảng trường 2/4 + bãi biển,
nối góc phố và chỗ qua đường (node OSM highway=crossing, đúng chỗ build_city.py sơn vạch).

Chạy SAU gen_traffic_signs.py (cần biển báo trong nt_city.json), NT_GLB_DIR trỏ tới lưới CHƯA nén.
Ghi assets/data/nt_walkways.bin (little-endian):
  'NTWK', u16 phiên bản, u16 0, u32 số chuỗi, u32 số cạnh nối
  chuỗi: u16 n, u8 loại (0 phố, 1 quảng trường, 2 bãi cát), u8 0, rồi n × (i16 x, i16 z đơn vị 0,25 m; riêng bãi cát thêm i16 y cm)
  cạnh nối: u32 nút a, u32 nút b, u8 loại (0 đi bộ, 1 qua đường trên vạch, 2 ngang miệng hẻm); nút đánh số liên tiếp theo thứ tự chuỗi
"""
import glob
import json
import math
import os
import struct
from collections import defaultdict

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString
from shapely.strtree import STRtree

import gen_street_signs as gs
import osmdata

OUT = os.path.join(gs.ROOT, 'assets', 'data', 'nt_walkways.bin')
RES = 0.4            # m mỗi điểm ảnh của mặt nạ
CLEAR = 0.36         # bán kính kiểm quanh điểm; cộng ~0,2 m phình của điểm ảnh → lối trống ≥ 1 m
STEP = 2.0           # m giữa hai lần dò dọc phố


def main():
    with open(gs.DATA_JSON, encoding='utf-8') as f:
        data = json.load(f)
    bb = data['bbox']
    x0, z0 = bb['x0'], bb['z0']
    W, H = int((bb['x1'] - x0) / RES) + 1, int((bb['z1'] - z0) / RES) + 1

    # ---- mặt nạ ----
    imgs = {k: Image.new('L', (W, H), 0) for k in ('road', 'ground', 'sand', 'block', 'obs')}
    dr = {k: ImageDraw.Draw(v) for k, v in imgs.items()}
    sand_tris = []

    def fill(layer, v, val=1):
        xy = np.empty((len(v), 3, 2))
        xy[..., 0] = (v[..., 0] - x0) / RES
        xy[..., 1] = (v[..., 2] - z0) / RES
        keep = (xy[..., 0].max(1) >= 0) & (xy[..., 0].min(1) < W) & (xy[..., 1].max(1) >= 0) & (xy[..., 1].min(1) < H)
        d = dr[layer]
        for t in xy[keep].reshape(-1, 6).tolist():
            d.polygon(t, fill=val)

    for path in sorted(glob.glob(os.path.join(gs.MODELS_DIR, 'nt_city_[0-9][0-9]_[0-9][0-9].glb'))):
        for name, pos, ind in gs.read_glb_meshes(path):
            v = pos[ind].astype(np.float64)
            ym = v[..., 1].mean(1)
            flat = np.ptp(v[..., 1], axis=1) < 0.08      # bỏ mặt đứng (bó vỉa, kè)
            if name == 'NT_Road':
                fill('road', v[ym < 0.9])
            elif name == 'NT_Ground':
                fill('ground', v[(ym > 0.08) & (ym < 0.24) & flat])
                s = (ym < -0.2) & (ym > -0.95)
                fill('sand', v[s])
                sand_tris.extend(v[s])
            else:
                fill('block', v)
    for p in gs.read_gen_houses():
        dr['block'].polygon([((x - x0) / RES, (z - z0) / RES) for x, z in p.exterior.coords], fill=1)

    obs = [(x, z, 0.35) for x, z, *_ in data['lamps']]
    obs += [(x, z, 0.45) for key in ('trees', 'palms', 'trees_park') for x, z, *_ in data.get(key, [])]
    obs += [(x, z, 1.6) for x, z, *_ in data['bus_stops']]
    obs += [(s[0], s[1], 0.3) for key in ('street_signs', 'traffic_signs') for s in data.get(key, [])]
    for x, z, yaw, w, *_ in data['signals']:
        obs.append((x + math.cos(yaw) * (w / 2 + 1), z - math.sin(yaw) * (w / 2 + 1), 0.4))
    for x, z, r in obs:
        r = max(0.0, r - 0.15)   # người lách sát gốc cây/cột được
        dr['obs'].ellipse([(x - r - x0) / RES, (z - r - z0) / RES, (x + r - x0) / RES, (z + r - z0) / RES], fill=1)
    M = {}
    for k in list(imgs):           # đổi từng lớp một rồi bỏ ảnh gốc cho đỡ tốn bộ nhớ (~240 MB/lớp)
        M[k] = np.array(imgs[k], dtype=bool)
        dr.pop(k)
        imgs.pop(k).close()

    ring = [(0.0, 0.0)] + [(math.cos(a) * CLEAR, math.sin(a) * CLEAR) for a in np.arange(8) * math.pi / 4]

    near_ring = [(0.0, 0.0)] + [(math.cos(a) * 0.22, math.sin(a) * 0.22) for a in np.arange(8) * math.pi / 4]

    def look(layer, x, z):
        i = np.clip(((np.asarray(x) - x0) / RES).astype(int), 0, W - 1)
        j = np.clip(((np.asarray(z) - z0) / RES).astype(int), 0, H - 1)
        return M[layer][j, i]

    def ok(x, z):
        x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
        good = look('ground', x, z) & (x > bb['x0']) & (x < bb['x1']) & (z > bb['z0']) & (z < bb['z1'])
        for dx, dz in ring:
            good &= ~look('road', x + dx, z + dz) & ~look('block', x + dx, z + dz)
        for dx, dz in near_ring:     # gốc cây, cột chỉ cần lách sát
            good &= ~look('obs', x + dx, z + dz)
        return good

    def line_ok(a, b, test=ok):
        L = math.dist(a, b)
        n = max(2, int(L / 0.4) + 1)
        t = np.linspace(0, 1, n)
        return bool(np.all(test(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)))

    # ---- dò vỉa hè hai bên từng phố ----
    osm = osmdata.OSM()
    offs = np.arange(1.25, 18.0, 0.25)
    claimed = defaultdict(list)     # ô 2 m → [(x, z, id chuỗi)] để hai way không đi đè nhau
    chains, kinds = [], []

    def near_claimed(p, cid):
        gx, gz = int(p[0] // 2), int(p[1] // 2)
        return any(c != cid and math.dist(p, (x, z)) < 1.3
                   for i in (-1, 0, 1) for j in (-1, 0, 1) for x, z, c in claimed.get((gx + i, gz + j), ()))

    def commit(pts, kind):
        if len(pts) < (4 if kind == 0 else 2):
            return
        cid = len(chains)
        for p in pts:
            claimed[int(p[0] // 2), int(p[1] // 2)].append((p[0], p[1], cid))
        chains.append(pts)
        kinds.append(kind)

    for wid in sorted(osm.ways):
        nodes, t = osm.ways[wid]
        if t.get('highway') not in gs.OK_HW or not t.get('name') or gs.is_skip_name(gs.norm_name(t['name'])):
            continue
        pts = [(osm.xy[n][0], -osm.xy[n][1]) for n in nodes if n in osm.xy]
        if len(pts) < 2 or not any(bb['x0'] < x < bb['x1'] and bb['z0'] < z < bb['z1'] for x, z in pts):
            continue
        seg = np.array(pts)
        d = np.diff(seg, axis=0)
        L = np.hypot(d[:, 0], d[:, 1])
        cum = np.concatenate([[0], np.cumsum(L)])
        if cum[-1] < STEP:
            continue
        ss = np.arange(0, cum[-1] + 1e-6, STEP)
        k = np.clip(np.searchsorted(cum, ss, side='right') - 1, 0, len(L) - 1)
        base = seg[k] + d[k] * ((ss - cum[k]) / np.maximum(L[k], 1e-6))[:, None]
        tang = d[k] / np.maximum(L[k], 1e-6)[:, None]
        for side in (1, -1):
            nrm = np.stack([-tang[:, 1], tang[:, 0]], 1) * side
            P = base[:, None, :] + nrm[:, None, :] * offs[None, :, None]
            good = ok(P[..., 0].ravel(), P[..., 1].ravel()).reshape(len(ss), len(offs))
            road = look('road', P[..., 0], P[..., 1])
            run, prev, gap = [], None, 0
            cid = len(chains)
            for i in range(len(ss)):
                p = None
                idx = np.nonzero(good[i])[0]
                if len(idx) and offs[idx[0]] <= 14:
                    o0 = offs[idx[0]]
                    last = idx[0]
                    while last + 1 < len(offs) and good[i, last + 1]:
                        last += 1
                    # dải phân cách/đảo giao thông: hẹp và phía sau lại là lòng đường
                    median = offs[last] - o0 < 6.0 and road[i, last:min(len(offs), last + 26)].any()
                    if not median:
                        cand = offs[idx[offs[idx] <= o0 + 4.0]]
                        want = prev if prev is not None and o0 - 0.5 <= prev <= o0 + 4 else o0 + min((offs[last] - o0) / 2, 1.0)
                        # ưu tiên giữ nguyên khoảng lệch; vướng gốc cây thì thử lệch sang chỗ trống gần nhất
                        for o in sorted(cand, key=lambda v: abs(v - want))[::2][:6]:
                            if prev is not None and abs(o - prev) > 1.6:
                                continue
                            q = (float(base[i, 0] + nrm[i, 0] * o), float(base[i, 1] + nrm[i, 1] * o))
                            if near_claimed(q, cid) or (run and not line_ok(run[-1], q)):
                                continue
                            p, prev = q, o
                            break
                if p is not None:
                    run.append(p)
                    gap = 0
                    continue
                gap += 1
                if gap > 2 or not run:       # hở quá 4 m thì ngắt chuỗi
                    commit(run, 0)
                    cid = len(chains)
                    run, prev, gap = [], None, 0
            commit(run, 0)

    # ---- quảng trường 2/4 + bãi cát (hệ toạ độ cục bộ quảng trường như code cũ) ----
    cs, sn = math.cos(0.138), math.sin(0.138)
    to_sq = lambda lx, lz: (15.2 + lx * cs + lz * sn, 140.0 - lx * sn + lz * cs)

    def lane(lx, za, zb, kind, test, wobble=0.0):
        run = []
        for lz in np.arange(za, zb + 0.1, 4.0):
            p = to_sq(lx + wobble * math.sin(lz * 0.045 + lx), float(lz))
            if test(p[0], p[1])[0] and (not run or line_ok(run[-1], p, test)):
                run.append(p)
            else:
                commit(run, kind)
                run = []
        commit(run, kind)

    for lx in (-16.2, -13.4, -9.2, -4.0, 0.2, 16.2):
        lane(lx, -260, 30 if lx > 1 else 185, 1, ok, 0.5)

    def sand_ok(x, z):
        x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
        good = np.ones(len(x), bool)
        for dx, dz in ring:
            good &= look('sand', x + dx, z + dz) & ~look('block', x + dx, z + dz)
        return good

    for lx in (30.0, 36.0, 43.0, 50.0, 57.0):
        lane(lx, -340, 340, 2, sand_ok, 2.0)

    tri = np.array(sand_tris)
    tc = tri.mean(1)

    def sand_y(x, z):
        near = np.nonzero((np.abs(tc[:, 0] - x) < 60) & (np.abs(tc[:, 2] - z) < 60))[0]
        for t in tri[near]:
            a, b, c = t
            den = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
            if abs(den) < 1e-9:
                continue
            u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / den
            v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / den
            if u >= -1e-6 and v >= -1e-6 and u + v <= 1 + 1e-6:
                return float(u * a[1] + v * b[1] + (1 - u - v) * c[1])
        return -0.5

    # ---- rút gọn: gộp đoạn thẳng, vẫn giữ mọi đoạn nằm trọn trên chỗ đi được ----
    def simplify(pts, test, max_len=10.0, tol=0.3):
        out, i = [pts[0]], 0
        while i < len(pts) - 1:
            j = i + 1
            while j + 1 < len(pts):
                a, b = pts[i], pts[j + 1]
                L = math.dist(a, b)
                if L > max_len or L < 0.1:
                    break
                dev = max(abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L for p in pts[i + 1:j + 1])
                if dev > tol or not line_ok(a, b, test):
                    break
                j += 1
            out.append(pts[j])
            i = j
        return out

    chains = [simplify(c, sand_ok if k == 2 else ok, max_len=16.0 if k else 14.0) for c, k in zip(chains, kinds)]

    # ---- nút + cạnh ----
    nodes, chain_of, ends = [], [], []
    for cid, c in enumerate(chains):
        start = len(nodes)
        for p in c:
            nodes.append(p)
            chain_of.append(cid)
        ends.append((start, len(nodes) - 1))
    grid = defaultdict(list)
    for i, p in enumerate(nodes):
        grid[int(p[0] // 16), int(p[1] // 16)].append(i)
    links, linked = [], set()

    def add_link(a, b, kind):
        key = (min(a, b), max(a, b))
        if a != b and key not in linked:
            linked.add(key)
            links.append((a, b, kind))

    def near_nodes(p, r):
        gx, gz = int(p[0] // 16), int(p[1] // 16)
        out = [(math.dist(p, nodes[i]), i) for dx in (-1, 0, 1) for dz in (-1, 0, 1) for i in grid.get((gx + dx, gz + dz), ())]
        return sorted(o for o in out if o[0] <= r)

    def join(i, r, want, skip_chain, test):
        dirs = []
        for dist, j in near_nodes(nodes[i], r):
            if chain_of[j] == skip_chain or (kinds[chain_of[j]] == 2) != (kinds[skip_chain] == 2) or dist < 0.05:
                continue
            u = ((nodes[j][0] - nodes[i][0]) / dist, (nodes[j][1] - nodes[i][1]) / dist)
            if any(u[0] * v[0] + u[1] * v[1] > 0.6 for v in dirs) or not line_ok(nodes[i], nodes[j], test):
                continue
            add_link(i, j, 0)
            dirs.append(u)
            if len(dirs) >= want:
                break

    for cid, (a, b) in enumerate(ends):
        for e in {a, b}:
            join(e, 16.0, 3, cid, sand_ok if kinds[cid] == 2 else ok)
    # lối quảng trường/bãi cát: thêm vài lối tắt ngang
    for cid, (a, b) in enumerate(ends):
        if kinds[cid]:
            for i in range(a + 2, b - 1, 5):
                join(i, 11.0, 1, cid, sand_ok if kinds[cid] == 2 else ok)

    # ---- cắt ngang miệng hẻm / lối vào nhà: đi thẳng tiếp, bước xuống bó vỉa (loại 2) ----
    named = []
    for wid, (nds, t) in osm.ways.items():
        if t.get('highway') in gs.OK_HW and t.get('name') and not gs.is_skip_name(gs.norm_name(t['name'])):
            pts = [(osm.xy[n][0], -osm.xy[n][1]) for n in nds if n in osm.xy]
            named += [LineString([a, b]) for a, b in zip(pts, pts[1:])]
    named_tree = STRtree(named)
    clear = lambda x_, z_: ~look('block', x_, z_) & ~look('obs', x_, z_)
    n_mouth = 0
    for cid, (a, b) in enumerate(ends):
        if kinds[cid] or b <= a:
            continue
        for e, prev_i in ((a, a + 1), (b, b - 1)):
            p, q = nodes[e], nodes[prev_i]
            L = math.dist(p, q) or 1
            fwd = ((p[0] - q[0]) / L, (p[1] - q[1]) / L)
            for dist, j in near_nodes(p, 16.0):
                if chain_of[j] == cid or kinds[chain_of[j]] or dist < 0.05:
                    continue
                v = nodes[j]
                if ((v[0] - p[0]) * fwd[0] + (v[1] - p[1]) * fwd[1]) / dist < 0.9:
                    continue
                if len(named_tree.query(LineString([p, v]), predicate='intersects')) or not line_ok(p, v, clear):
                    continue
                if (min(e, j), max(e, j)) in linked:
                    break
                # tách đúng phần lòng đường để người chỉ bước xuống bó vỉa ở đó
                m = max(2, int(dist / 0.2) + 1)
                tt = np.linspace(0, 1, m)
                on = np.nonzero(look('road', p[0] + (v[0] - p[0]) * tt, p[1] + (v[1] - p[1]) * tt))[0]
                if not len(on):
                    add_link(e, j, 0)
                    break
                cut = []
                for k in (tt[on[0]] - 0.3 / dist, tt[on[-1]] + 0.3 / dist):
                    k = min(1.0, max(0.0, float(k)))
                    w = (p[0] + (v[0] - p[0]) * k, p[1] + (v[1] - p[1]) * k)
                    cut.append(len(nodes))
                    nodes.append(w)
                    chain_of.append(len(chains))
                    chains.append([w])
                    kinds.append(0)
                add_link(e, cut[0], 0)
                add_link(cut[0], cut[1], 2)
                add_link(cut[1], j, 0)
                linked.add((min(e, j), max(e, j)))
                n_mouth += 1
                break

    # ---- chỗ qua đường ----
    node_way = {}
    for wid in sorted(osm.ways):
        nds, t = osm.ways[wid]
        if t.get('highway') in gs.OK_HW:
            for k, n in enumerate(nds):
                node_way.setdefault(n, (nds, k))
    n_cross, miss = 0, 0
    for nid, (_la, _lo, t) in osm.nodes.items():
        if t.get('highway') != 'crossing' or nid not in node_way or nid not in osm.xy:
            continue
        x, z = osm.xy[nid][0], -osm.xy[nid][1]
        if not (bb['x0'] < x < bb['x1'] and bb['z0'] < z < bb['z1']):
            continue
        nds, k = node_way[nid]
        a, b = osm.xy.get(nds[max(0, k - 1)]), osm.xy.get(nds[min(len(nds) - 1, k + 1)])
        L = math.dist(a, b)
        if L < 0.1:
            continue
        ux, uz = (b[0] - a[0]) / L, -(b[1] - a[1]) / L
        sides = []
        for side in (1, -1):
            P = np.stack([x - uz * side * offs, z + ux * side * offs], 1)
            idx = np.nonzero(ok(P[:, 0], P[:, 1]))[0]
            if len(idx) and offs[idx[0]] < 14:
                sides.append((float(P[idx[0], 0]), float(P[idx[0], 1])))
        # hai đầu phải thẳng qua lòng đường, không đâm nhà/cột
        clear = lambda x_, z_: ~look('block', x_, z_)
        if len(sides) != 2 or not line_ok(sides[0], sides[1], clear):
            miss += 1
            continue
        pair = []
        for p in sides:
            cid = len(chains)
            chains.append([p])
            kinds.append(0)
            pair.append(len(nodes))
            nodes.append(p)
            chain_of.append(cid)
            grid[int(p[0] // 16), int(p[1] // 16)].append(pair[-1])
            join(pair[-1], 16.0, 3, cid, ok)
        add_link(pair[0], pair[1], 1)
        n_cross += 1

    # ---- ghi ----
    out = bytearray(struct.pack('<4sHHII', b'NTWK', 1, 0, len(chains), len(links)))
    for c, kind in zip(chains, kinds):
        out += struct.pack('<HBB', len(c), kind, 0)
        for x, z in c:
            y = sand_y(x, z) if kind == 2 else 0.15
            out += struct.pack('<hh', round(x * 4), round(z * 4))
            if kind == 2:           # chỉ bãi cát mới cần cao độ (chỗ khác: vỉa hè 0,15 m)
                out += struct.pack('<h', round(y * 100))
    for a, b, k in links:
        out += struct.pack('<IIB', a, b, k)
    with open(OUT, 'wb') as f:
        f.write(out)

    # ---- kiểm ----
    parent = list(range(len(nodes)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b in ends:
        for i in range(a, b):
            parent[find(i)] = find(i + 1)
    for a, b, _ in links:
        parent[find(a)] = find(b)
    size = defaultdict(int)
    for i in range(len(nodes)):
        size[find(i)] += 1
    length = sum(math.dist(p, q) for c in chains for p, q in zip(c, c[1:]))
    bad = sum(not line_ok(p, q, sand_ok if k == 2 else ok) for c, k in zip(chains, kinds) for p, q in zip(c, c[1:]))
    print(f'{len(chains)} chuỗi, {len(nodes)} nút, {len(links)} cạnh nối, {length / 1000:.1f} km, {n_cross} chỗ qua đường '
          f'(bỏ {miss}), {n_mouth} miệng hẻm, đoạn không đạt {bad}, {len(size)} cụm (lớn nhất {max(size.values()) * 100 // len(nodes)}%), '
          f'{len(out) / 1024:.0f} KB')


if __name__ == '__main__':
    main()
