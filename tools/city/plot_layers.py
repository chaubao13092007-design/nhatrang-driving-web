# -*- coding: utf-8 -*-
"""Vẽ 2D các lớp đã dựng (sau khi chạy build_city.py --plots) để soát nhanh: tools/city/out/layers.png"""
import os
import pickle

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
L = pickle.load(open(os.path.join(HERE, 'out', 'layers.pkl'), 'rb'))


def fill(ax, g, **kw):
    for p in getattr(g, 'geoms', [g]):
        if p.is_empty or p.geom_type != 'Polygon':
            continue
        ax.fill(*p.exterior.xy, **kw)
        for r in p.interiors:
            ax.fill(*r.xy, color='white')


fig, ax = plt.subplots(figsize=(14, 20))
fill(ax, L['sea'], color='#9ec9e8', lw=0)
fill(ax, L['water'], color='#7fb6e0', lw=0)
fill(ax, L['green'], color='#a6d48a', lw=0)
fill(ax, L['beach'], color='#ecd9a0', lw=0)
fill(ax, L['sidewalk'], color='#c9bba8', lw=0)
fill(ax, L['road'], color='#444', lw=0)
fill(ax, L['median'], color='#6d8f4a', lw=0)
for g in L['gen']:
    ax.fill(*g.exterior.xy, color='#e0b070', lw=0)
for g in L['osm_bld']:
    fill(ax, g, color='#b05a3a', lw=0)
for g in L['bridges']:
    fill(ax, g, color='#d33', lw=0)
ax.set_aspect('equal')
ax.set_title('Khuôn phố Nha Trang (OSM): đường xám, nhà OSM nâu đỏ, nhà phát sinh vàng cam, cầu cao đỏ')
plt.savefig(os.path.join(HERE, 'out', 'layers.png'), dpi=70)
print('ok')
