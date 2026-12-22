# -*- coding: utf-8 -*-
"""Soát toàn mạng đường: đi dọc mọi làn trong nt_lane_graph.json, cứ 4 m kiểm
  - hụt: không có mặt đường dưới bánh          - chắn: có tường/trụ/gầm cầu/nhà trong khoảng 0,25–3 m trên mặt đường
  - gãy: mặt đường nhảy bậc > 0,12 m so với điểm trước
Cần NT_GLB_DIR trỏ tới lưới chưa nén. In các cụm lỗi (x, z) để đến xem."""
import glob
import json
import os
import sys
from collections import defaultdict

import numpy as np

import gen_street_signs as gs

C = 8.0


def main():
    g = json.load(open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(gs.ROOT, 'assets', 'data', 'nt_lane_graph.json')))
    road, solid = defaultdict(list), defaultdict(list)
    R, S = [], []
    for p in sorted(glob.glob(os.path.join(gs.MODELS_DIR, 'nt_city_[0-9][0-9]_[0-9][0-9].glb'))):
        for name, pos, ind in gs.read_glb_meshes(p):
            t = pos[ind].astype(float)
            (R if name == 'NT_Road' else S).append(t)
    R, S = np.concatenate(R), np.concatenate(S)
    # vật cản: bỏ mặt nằm ngang thấp (vỉa hè) và bó vỉa 0,15 m
    ln = S[:, :, 1].max(1)
    S = S[ln > 0.3]
    for T, d in ((R, road), (S, solid)):
        lo, hi = np.floor(T[:, :, [0, 2]].min(1) / C).astype(int), np.floor(T[:, :, [0, 2]].max(1) / C).astype(int)
        for i, (a, b) in enumerate(zip(lo, hi)):
            for x in range(a[0], b[0] + 1):
                for z in range(a[1], b[1] + 1):
                    d[x, z].append(i)
    road = {k: np.array(v) for k, v in road.items()}
    solid = {k: np.array(v) for k, v in solid.items()}

    def heights(T, x, z):
        a, b, c = T[:, 0], T[:, 1], T[:, 2]
        d = (b[:, 2] - c[:, 2]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 2] - c[:, 2])
        ok = np.abs(d) > 1e-9
        d = np.where(ok, d, 1)
        u = ((b[:, 2] - c[:, 2]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (z - c[:, 2])) / d
        w = ((c[:, 2] - a[:, 2]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (z - c[:, 2])) / d
        m = ok & (u > -1e-3) & (w > -1e-3) & (u + w < 1.001)
        return (u * a[:, 1] + w * b[:, 1] + (1 - u - w) * c[:, 1])[m]
    bad = defaultdict(list)
    n = 0
    for si, s in enumerate(g['segs']):
        hw, f = s[3], np.array(s[9]).reshape(-1, 3)
        lanes = [0.0] if s[2] else [hw / 2, -hw / 2]
        if hw > 3.2:
            lanes = [-hw + 1.4, hw - 1.4] + ([0.0] if s[2] else [])
        for off in lanes:
            prev = None
            for a, b in zip(f[:-1], f[1:]):
                L = np.hypot(b[0] - a[0], b[1] - a[1])
                if L < 0.3:
                    continue
                ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
                for d in np.arange(0, L, 4.0):
                    x, z, y0 = a[0] + ux * d - uz * off, a[1] + uz * d + ux * off, a[2] + (b[2] - a[2]) * d / L
                    k = (int(np.floor(x / C)), int(np.floor(z / C)))
                    n += 1
                    H = heights(R[road[k]], x, z) if k in road else []
                    if not len(H):
                        bad['hụt'].append((x, z, si))
                        prev = None
                        continue
                    h = H[np.argmin(np.abs(H - y0))]
                    if prev and np.hypot(x - prev[0], z - prev[1]) < 6 and abs(h - prev[2]) > 0.12 + 0.05 * 4:
                        bad['gãy'].append((x, z, si))
                    prev = (x, z, h)
                    if k in solid:
                        T = S[solid[k]]
                        lo, hi = T.min(1), T.max(1)
                        m = (lo[:, 0] < x + 0.7) & (hi[:, 0] > x - 0.7) & (lo[:, 2] < z + 0.7) & (hi[:, 2] > z - 0.7) & (hi[:, 1] > h + 0.25) & (lo[:, 1] < h + 3.0)
                        if m.any():
                            P = T[m]
                            q = np.linspace(0, 1, 9)
                            hit = False
                            for tri in P:  # lấy mẫu trên tam giác
                                u, v = np.meshgrid(q, q)
                                kx = (u + v) <= 1.0001
                                pt = tri[0] + u[kx][:, None] * (tri[1] - tri[0]) + v[kx][:, None] * (tri[2] - tri[0])
                                if ((np.abs(pt[:, 0] - x) < 0.7) & (np.abs(pt[:, 2] - z) < 0.7) & (pt[:, 1] > h + 0.25) & (pt[:, 1] < h + 3)).any():
                                    hit = True
                                    break
                            if hit:
                                bad['chắn'].append((x, z, si))
    print('đã soát', n, 'điểm')
    for kind, L in bad.items():
        cl = []
        for x, z, si in L:
            for c in cl:
                if np.hypot(c[0] - x, c[1] - z) < 25:
                    c[2] += 1
                    c[3].add(si)
                    break
            else:
                cl.append([x, z, 1, {si}])
        cl.sort(key=lambda c: -c[2])
        print(f'{kind}: {len(L)} điểm, {len(cl)} cụm:', [(round(c[0]), round(c[1]), c[2], round(max(g['segs'][i][3] for i in c[3]), 1), max(g['segs'][i][5] for i in c[3])) for c in cl[:60]])


if __name__ == '__main__':
    main()
