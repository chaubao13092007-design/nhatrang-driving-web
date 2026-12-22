# -*- coding: utf-8 -*-
"""Dựng "khuôn" thành phố Nha Trang 1:1 từ OpenStreetMap cho game (chạy offline, không cần mạng).

    python3 tools/city/build_city.py            # dựng lại toàn bộ
    python3 tools/city/build_city.py --plots    # thêm ảnh kiểm tra 2D vào tools/city/out/

Đầu vào : tools/city/data/osm_nhatrang.json.gz (OSM gộp từ 24 ô API, © OpenStreetMap contributors, ODbL)
Đầu ra  : assets/models/nt_city_<ix>_<iz>.glb  (ô 500 m: NT_Road / NT_Ground / NT_Bld / NT_Gen)
          assets/models/nt_city_water.glb       (mặt biển + sông hồ, dùng shader nước có sẵn)
          assets/data/nt_city.json              (cây, đèn, đèn tín hiệu, mốc công trình, tên đường, điểm xuất phát)
Toạ độ  : 1 đơn vị = 1 m, +X đông, +Z nam, +Y lên; gốc = tâm Tháp Trầm Hương (OSM).
Mọi số ngẫu nhiên dùng hạt giống cố định → dựng lần nào cũng ra y hệt.
"""
import argparse
import json
import math
import os
import random
import sys
import time

import numpy as np
import shapely
from shapely.geometry import LineString, MultiLineString, Point, Polygon, MultiPolygon, box, GeometryCollection
from shapely.ops import unary_union, substring, polygonize
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from osmdata import OSM  # noqa: E402
from glbwrite import GLB  # noqa: E402

T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


# ----------------------------------------------------------------------------------------------
# Thông số
# ----------------------------------------------------------------------------------------------
BBOX_LL = (12.215, 109.160, 12.272, 109.215)  # vùng đã tải (mở rộng phía tây tới 109.160 lấy trọn Hà Quang 2, VCN Phước Hải, Ngọc Hội)
TILE = 500.0
RING = 300.0          # vành đất phẳng quanh vùng dữ liệu (để xe không rơi khỏi mép, nối với núi xa)
H_GROUND = 0.15       # mặt vỉa hè / nền ô phố (bó vỉa cao 0,15 m so với lòng đường)
H_ROAD = 0.0
H_BANK = -2.0         # chân kè sông/biển
H_WATER = -0.75       # mặt nước (khớp shader biển cũ)
H_FAR = -0.3          # nền đất liền ngoài vành (theo DEM), thấp hơn địa hình xa
SEED = 20261220

GREEN = (0x5b, 0x8a, 0x3c)
COL = {
    'curb': (0xc9, 0xc6, 0xbe), 'sidewalk': (0xb4, 0xa8, 0x98), 'median': (0x6d, 0x8f, 0x4a),
    'median_paved': (0xbd, 0xb8, 0xae), 'paving': (0xcf, 0xc6, 0xb4), 'green': GREEN,
    'wood': (0x3f, 0x66, 0x2f), 'drygrass': (0x9a, 0x94, 0x6a), 'block': (0xa3, 0x9e, 0x93),
    'sand': (0xe3, 0xd2, 0xa9), 'sand_wet': (0xb9, 0xa5, 0x7c), 'bank': (0x8f, 0x8a, 0x80),
    'outer': (0x8c, 0x8f, 0x6e), 'pitch': (0x4f, 0x86, 0x3d), 'deck': (0xbf, 0xbc, 0xb4),
}
# Màu sơn tường nhà phố Việt Nam (sRGB) — vàng kem, trắng ngà, xanh nhạt, hồng phấn, xám...
WALL_PALETTE = [
    (0xee, 0xe6, 0xd2), (0xf2, 0xe3, 0xb3), (0xe8, 0xd9, 0xb5), (0xdf, 0xe6, 0xe0), (0xd8, 0xe2, 0xea),
    (0xf0, 0xd8, 0xcc), (0xe6, 0xe1, 0xd8), (0xc9, 0xcf, 0xd3), (0xf5, 0xef, 0xe3), (0xe9, 0xcf, 0x9b),
    (0xd6, 0xc8, 0xb6), (0xbf, 0xd4, 0xc4),
]
OSM_WALL = (0xe4, 0xde, 0xd2)
ROOF = (0x8e, 0x8b, 0x86)


def srgb2lin(c):
    c = np.asarray(c, dtype=np.float64) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def rgba8(c, a=255):
    l = srgb2lin(c)
    return (int(round(l[0] * 255)), int(round(l[1] * 255)), int(round(l[2] * 255)), a)


# ----------------------------------------------------------------------------------------------
# Đường: phân loại & bề rộng
# ----------------------------------------------------------------------------------------------
DRIVE = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
         'service', 'track', 'road', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
FOOT = {'footway', 'path', 'pedestrian', 'cycleway', 'corridor'}
MAJOR = {'trunk', 'primary', 'secondary', 'tertiary'}
# lòng đường mặc định (m) khi OSM không có width/lanes — đường đô thị Việt Nam
W2 = {'motorway': 22, 'trunk': 16, 'primary': 15, 'secondary': 12, 'tertiary': 9, 'unclassified': 7, 'residential': 6,
      'living_street': 5, 'service': 4.0, 'track': 3.5, 'road': 6}
W1 = {'motorway': 11, 'trunk': 9, 'primary': 8, 'secondary': 7, 'tertiary': 6, 'unclassified': 5, 'residential': 4.5,
      'living_street': 4, 'service': 3.5, 'track': 3.5, 'road': 4.5}
LANE_W = {'trunk': 3.5, 'primary': 3.5, 'secondary': 3.5, 'tertiary': 3.25}
SIDEWALK = {'trunk': 4.0, 'primary': 4.0, 'secondary': 3.5, 'tertiary': 3.0, 'unclassified': 2.0, 'residential': 2.0}

# Chuẩn hóa tên đường (bỏ tiền tố "Đường ") để gom dải phân cách & tra bảng độ rộng thực tế Nha Trang
def norm_road_name(s):
    s = (s or '').strip().lower()
    if s.startswith('đường '):
        s = s[6:].strip()
    return s

# Bảng hiệu chỉnh bề rộng lòng đường (m / mỗi chiều hoặc cả đường nếu 2 chiều) theo số liệu thực tế Nha Trang
# khi OSM thiếu tag `width` (chỉ ~0,3 % đoạn đường có `width` thật). Khóa: (norm_name, is_oneway_or_None)
ROAD_WIDTH_OVERRIDES = {
    # đo trên ảnh vệ tinh Google Maps 23/12/2026 (lòng đường giữa hai bó vỉa)
    ('hùng vương', True): 9.0,
    ('nguyễn thiện thuật', None): 9.5,
    ('pasteur', None): 11.5,
    ('thống nhất', False): 10.0,
    ('nguyễn trãi', None): 10.5,
    ('ngô gia tự', None): 8.5,
    ('bạch đằng', None): 8.5,
    ('biệt thự', None): 9.0,
    ('lý thánh tôn', None): 10.5,
    ('trần hưng đạo', None): 10.5,
    ('quang trung', None): 9.5,
    ('hoàng hoa thám', None): 9.5,
    ('thích quảng đức', None): 10.5,
    ('tố hữu', None): 13.5,
    ('nguyễn thị minh khai', None): 9.0,
    ('2 tháng 4', False): 16.5,
    ('thái nguyên', False): 15.0,
    ('phong châu', None): 10.7,
    ('cầu phong châu', None): 10.7,
    ('cầu sông tắc', None): 10.7,
    ('tuệ tĩnh', None): 6.5,
    ('19 tháng 5', True): 7.5,
    ('vành đai 2', True): 7.2,            # hai làn mỗi chiều, dải phân cách cỏ rộng 11–13 m
    ('23 tháng 10', True): 9.5,
    ('cầu trần phú', True): 7.75,         # + dải giữa ~1,8 m + lề bộ hành hai bên (BRIDGE_WALK)
    ('lý tự trọng', False): 8.0,
    ('lê hồng phong', True): 7.5,
    ('cầu xóm bóng', True): 9.5,
    ('cầu hà ra', True): 8.0,
}
# lề bộ hành trên cầu (m mỗi bên)
BRIDGE_WALK = {'cầu trần phú': 2.2, 'cầu xóm bóng': 1.2, 'cầu hà ra': 1.2}
# đảo tam giác ngoài đời chỉ sơn vạch chéo (toạ độ x, bắc): ngã ba Lê Thánh Tôn – Trần Phú
PAINTED_ISLANDS = [(-66, 57)]
# bề rộng theo từng way (measure_dual.py)
try:
    WAY_WIDTH = {int(k): v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data', 'road_widths.json'))).items()}
except FileNotFoundError:
    WAY_WIDTH = {}


def fnum(s):
    if s is None:
        return None
    try:
        s = str(s).replace(',', '.').split(';')[-1].strip().split(' ')[0].replace('m', '')
        return float(s)
    except ValueError:
        return None


class Road:
    __slots__ = ('wid', 'line', 'hw', 'width', 'oneway', 'lanes', 'name', 'bridge', 'layer', 'sidewalk', 'alley', 'nodes', 'tags')


def road_from_tags(wid, line, nodes, t):
    hw = t['highway']
    base = hw.replace('_link', '')
    r = Road()
    r.wid, r.line, r.nodes, r.tags = wid, line, nodes, t
    r.hw = base
    r.name = t.get('name', '')
    r.oneway = t.get('oneway') in ('yes', '1', '-1', 'true') or t.get('junction') in ('roundabout', 'circular')
    r.lanes = fnum(t.get('lanes'))
    r.bridge = t.get('bridge') not in (None, 'no')
    r.layer = fnum(t.get('layer')) or 0
    r.alley = r.name.startswith('Hẻm') or t.get('service') in ('alley', 'driveway')
    w = fnum(t.get('width'))
    nname = norm_road_name(r.name)
    ovr = ROAD_WIDTH_OVERRIDES.get((nname, r.oneway), ROAD_WIDTH_OVERRIDES.get((nname, None)))
    if nname == '23 tháng 10' and base == 'residential':
        ovr = 5.0  # đường gom cạnh cầu vượt Ngọc Hội
    is_rbt = t.get('junction') in ('roundabout', 'circular')
    if w is not None and 1.5 <= w <= 40:
        width = w
    elif wid in WAY_WIDTH or ovr is not None:
        width = WAY_WIDTH.get(wid, ovr)
        if base in MAJOR and not is_rbt:
            r.lanes = float(max(2, round(width / 3.4)) if r.oneway else (4 if width >= 13 else 2))
    elif r.lanes and base in LANE_W:
        width = r.lanes * LANE_W[base] + (0.5 if r.lanes <= 3 else 0.0)
    elif r.lanes and base in ('residential', 'unclassified', 'living_street', 'road'):
        width = r.lanes * 3.0
    else:
        width = (W1 if r.oneway else W2).get(base, 5.0)
        if hw.endswith('_link'):
            width = 5.5 if r.oneway else 7.0
    # Cung vòng xoay trục chính (VD: Phạm Văn Đồng) không thể hẹp 4 m như 1 làn đơn
    if is_rbt and base in ('trunk', 'primary', 'secondary') and not r.alley:
        width = max(width, 6.5)
    # Vòng xoay khép kín nhỏ: tránh lòng đường nuốt mất đảo giữa
    if is_rbt and len(nodes) >= 3 and nodes[0] == nodes[-1]:
        xs_ = [p[0] for p in line.coords]
        ys_ = [p[1] for p in line.coords]
        diam = max(max(xs_) - min(xs_), max(ys_) - min(ys_))
        if diam < 16.0:
            width = min(width, max(3.5, diam * 0.42))
    if r.alley and wid not in WAY_WIDTH:
        width = min(width, 3.0 if base == 'service' else 3.5)
    r.width = width
    r.sidewalk = 0.0 if (r.alley or hw.endswith('_link')) else SIDEWALK.get(base, 0.0)
    return r


# ----------------------------------------------------------------------------------------------
# Tiện ích hình học
# ----------------------------------------------------------------------------------------------
def smooth_line(line, hard):
    """Bo các chỗ nét OSM gấp khúc (> 5°) ở nút không phải ngã ba bằng cung bậc hai; giữ nguyên nút giao (hard)."""
    c = np.asarray(line.coords)
    if len(c) < 3:
        return line
    out = [tuple(c[0])]
    for i in range(1, len(c) - 1):
        a, b = c[i - 1] - c[i], c[i + 1] - c[i]
        la, lb = np.hypot(*a), np.hypot(*b)
        if i in hard or min(la, lb) < 0.5:
            out.append(tuple(c[i]))
            continue
        ang = abs(math.pi - math.acos(np.clip(a @ b / (la * lb), -1, 1)))
        if ang < math.radians(5) or ang > math.radians(75):
            out.append(tuple(c[i]))
            continue
        k = min(0.45 * la, 0.45 * lb, 14.0)
        p0, p2 = c[i] + a / la * k, c[i] + b / lb * k
        for t in np.linspace(0, 1, max(3, int(math.degrees(ang) / 4) + 2)):
            out.append(tuple((1 - t) ** 2 * p0 + 2 * t * (1 - t) * c[i] + t * t * p2))
    out.append(tuple(c[-1]))
    return LineString(out)


def cut_line(line, end, d0, d1):
    """Khúc [d0, d1] tính từ đầu (end=0) hoặc từ cuối (end=1), luôn đi RA XA nút."""
    ln = line if end == 0 else LineString(line.coords[::-1])
    return substring(ln, d0, min(d1, ln.length))


def side_offsets(line, ds, half):
    """Điểm mép trái/phải của nét tại các khoảng cách ds với nửa bề rộng half(d)."""
    L_, R_ = [], []
    for d in ds:
        p, q0, q1 = line.interpolate(d), line.interpolate(max(0, d - 0.5)), line.interpolate(min(line.length, d + 0.5))
        u = np.array([q1.x - q0.x, q1.y - q0.y])
        u /= np.hypot(*u) + 1e-9
        h = half(d)
        L_.append((p.x - u[1] * h, p.y + u[0] * h))
        R_.append((p.x + u[1] * h, p.y - u[0] * h))
    return L_, R_


def tapers(roads):
    """Đoạn vuốt bề rộng: (1) hai đoạn nối thẳng nhau khác bề rộng; (2) đường đôi nhập thành một đường hai chiều."""
    at = {}
    for r in roads:
        if r.hw == 'service' or r.alley or r.line.length < 4:
            continue
        for e in (0, 1):
            at.setdefault(r.nodes[0 if e == 0 else -1], []).append((r, e))

    def head(r, e):
        p, q = cut_line(r.line, e, 0, 6).coords[0], cut_line(r.line, e, 0, 6).coords[-1]
        L_ = math.dist(p, q) or 1
        return np.array([(q[0] - p[0]) / L_, (q[1] - p[1]) / L_])
    out = []
    for nid, arms in at.items():
        for i in range(len(arms)):
            for j in range(len(arms)):
                (r1, e1), (r2, e2) = arms[i], arms[j]
                if i == j or r1 is r2 or r1.width - r2.width < 0.5 or head(r1, e1) @ head(r2, e2) > -0.86:
                    continue
                n_opp = [a for a in arms if a[0] is not r1 and head(*a) @ head(r1, e1) < -0.5]
                if len(n_opp) > 1:
                    continue  # nhập đường đôi: xử lý dưới
                T = min(30.0, max(8.0, (r1.width - r2.width) * 7), r2.line.length * 0.9)
                ln = cut_line(r2.line, e2, 0, T)
                ds = np.linspace(0, ln.length, 9)
                h1, h2 = r1.width / 2, r2.width / 2
                L_, R_ = side_offsets(ln, ds, lambda d: h1 + (h2 - h1) * (lambda t: t * t * (3 - 2 * t))(d / ln.length))
                out.append(clean(Polygon(L_ + R_[::-1])))
        # đường đôi → một đường
        for r1, e1 in arms:
            pair = [a for a in arms if a[0] is not r1 and a[0].oneway and a[0].hw in MAJOR and head(*a) @ head(r1, e1) < -0.4]
            if len(pair) != 2 or r1.hw not in MAJOR:
                continue
            h = head(r1, e1)
            nrm = np.array([-h[1], h[0]])
            c0 = np.asarray(cut_line(r1.line, e1, 0, 1).coords[0])
            legs = []
            for r, e in pair:
                D = min(38.0, r.line.length * 0.95)
                ln = cut_line(r.line, e, 0, D)
                legs.append((((np.asarray(ln.coords[-1]) - c0) @ nrm), ln, r))
            legs.sort(key=lambda q: q[0])
            if legs[1][0] - legs[0][0] < 3:
                continue
            for sg, (_, ln, r) in zip((-1, 1), legs):
                L_, R_ = side_offsets(ln, [ln.length], lambda d: r.width / 2)
                o = max((L_[0], R_[0]), key=lambda p: sg * ((np.asarray(p) - c0) @ nrm))
                back = c0 + h * 6.0
                e0 = c0 + nrm * sg * r1.width / 2
                out.append(clean(Polygon([tuple(back), tuple(back + nrm * sg * r1.width / 2), tuple(e0), o] + [tuple(p) for p in ln.coords[::-1]])))
    return [p for p in out if not p.is_empty]


def corner_fillets(osm, roads, median, blockers):
    """Bo góc bó vỉa ở ngã ba, ngã tư theo cấp đường; góc vướng nhà/công trình thì bo nhỏ lại."""
    CLS = {'trunk': 3, 'primary': 3, 'secondary': 3, 'tertiary': 2}
    use, cls = {}, {}
    for r in roads:
        if r.alley or r.hw in ('service', 'track'):
            continue
        for i, n in enumerate(r.nodes):
            use[n] = use.get(n, 0) + (1 if i in (0, len(r.nodes) - 1) else 2)
            cls.setdefault(n, []).append((CLS.get(r.hw, 1), r.width))
            if 0 < i < len(r.nodes) - 1:
                cls[n].append((CLS.get(r.hw, 1), r.width))
    bufs = [r.line.buffer(r.width / 2, quad_segs=3) for r in roads]
    tree = shapely.STRtree(bufs)
    meds = polys(median)
    mtree = shapely.STRtree(meds) if meds else None
    btree = shapely.STRtree(blockers)
    fills = []
    for n, k in use.items():
        if k < 3 or n not in osm.xy:
            continue
        c = sorted((q[0] for q in cls[n]), reverse=True)
        w = max(q[1] for q in cls[n])
        top, sec = c[0], c[-1] if len(c) == 3 else c[2]
        r0 = {(3, 3): 9.0, (3, 2): 9.0, (2, 2): 7.5, (3, 1): 6.0, (2, 1): 5.0}.get((top, sec), 3.5)
        p = Point(osm.xy[n])
        disc = p.buffer(w / 2 + 2.2 * r0 + 4, quad_segs=6)
        loc = [bufs[i] for i in tree.query(disc)] + ([meds[i] for i in mtree.query(disc)] if mtree else [])
        S = unary_union(loc).intersection(p.buffer(w / 2 + 5 * r0 + 10, quad_segs=6))
        done = Polygon()
        for f in (1.0, 0.7, 0.45):
            q = r0 * f
            ns = 6 if r0 > 7 else 4 if r0 > 4 else 1  # hẻm: vát góc
            C = S.buffer(q, quad_segs=ns).buffer(-q, quad_segs=ns).difference(S)
            for g in polys(C):
                if g.area < 0.15 or g.area > 1.2 * r0 * r0 or not disc.contains(g) or done.intersects(g.buffer(-0.05)):
                    continue
                if len(btree.query(g.buffer(0.6), predicate='intersects')):
                    continue
                fills.append(g.buffer(0.02))
                done = done.union(g)
    return fills


class DeckNet:
    """Cầu nhiều nhánh / cầu cong: cao độ theo quãng đường dọc tim nhánh tới đầu cầu gần nhất nối xuống đất."""

    def __init__(self, roads, ground_nodes, H):
        import heapq
        self.H = H
        key = lambda p: (round(p[0], 2), round(p[1], 2))
        adj, self.lines, term = {}, [], []
        for r in roads:
            c = [tuple(p) for p in shapely.segmentize(r.line, 3.0).coords]
            self.lines.append(c)
            for a, b in zip(c, c[1:]):
                d = math.dist(a, b)
                adj.setdefault(key(a), []).append((key(b), d))
                adj.setdefault(key(b), []).append((key(a), d))
            for nid, p in ((r.nodes[0], c[0]), (r.nodes[-1], c[-1])):
                if nid in ground_nodes:
                    term.append(key(p))
        dist = {t: 0.0 for t in term}
        pq = [(0.0, t) for t in dist]
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist[u]:
                continue
            for v, w in adj[u]:
                if d + w < dist.get(v, 1e18):
                    dist[v] = d + w
                    heapq.heappush(pq, (d + w, v))
        self.term = [np.array(t) for t in dict.fromkeys(term)]
        self.seg = []
        for c in self.lines:
            P = np.array(c)
            D = np.array([dist.get(key(p), 1e4) for p in c])
            self.seg.append((P[:-1], P[1:], D[:-1], D[1:]))

    def ramp(self, x, g=0.04):
        H, Lr = self.H, self.H / g + 12.0
        x = np.clip(x, 0, Lr)
        y = np.where(x < 12, g * x * x / 24, g * (x - 6))
        return np.minimum(np.where(x > Lr - 12, H - g * (Lr - x) ** 2 / 24, y), H)

    def h(self, P):
        P = np.asarray(P, float).reshape(-1, 2)
        num, den = np.zeros(len(P)), np.zeros(len(P))
        for A, B, Da, Db in self.seg:
            d = B - A
            t = np.clip(((P[:, None] - A) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-9), 0, 1)
            q = np.hypot(*(P[:, None] - (A + d * t[..., None])).transpose(2, 0, 1))
            j = q.argmin(1)
            i = np.arange(len(P))
            hh = self.ramp(Da[j] + (Db[j] - Da[j]) * t[i, j])
            w = 1.0 / (q[i, j] + 0.3) ** 4
            num += w * hh
            den += w
        return num / den


def polys(g):
    """Tách một hình bất kỳ thành list Polygon hợp lệ."""
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, (MultiPolygon, GeometryCollection)):
        out = []
        for p in g.geoms:
            out += polys(p)
        return out
    return []


def clean(g, eps=0.0):
    if g is None or g.is_empty:
        return Polygon()
    if not g.is_valid:
        g = shapely.make_valid(g)
    g = unary_union(polys(g))
    if eps:
        g = g.simplify(eps, preserve_topology=True)
        if not g.is_valid:
            g = shapely.make_valid(g)
            g = unary_union(polys(g))
    return g


def oriented(p):
    return shapely.geometry.polygon.orient(p, 1.0)


def triangulate(g):
    """CDT của mặt bằng → (N,3,2) tam giác CCW."""
    tris = []
    for p in polys(g):
        if p.area < 0.01:
            continue
        t = shapely.constrained_delaunay_triangles(p)
        parts = shapely.get_parts(t)
        if len(parts) == 0:
            continue
        c = shapely.get_coordinates(parts).reshape(len(parts), 4, 2)[:, :3, :]
        tris.append(c)
    if not tris:
        return np.zeros((0, 3, 2))
    T = np.concatenate(tris)
    # bảo đảm CCW (nhìn từ trên xuống) → mặt quay lên
    cr = (T[:, 1, 0] - T[:, 0, 0]) * (T[:, 2, 1] - T[:, 0, 1]) - (T[:, 1, 1] - T[:, 0, 1]) * (T[:, 2, 0] - T[:, 0, 0])
    keep = np.abs(cr) > 1e-6
    T = T[keep]
    cr = cr[keep]
    flip = cr < 0
    T[flip] = T[flip][:, [0, 2, 1], :]
    return T


class MeshBuf:
    """Gom tam giác (toạ độ x, bắc, cao) + màu RGBA8 rồi hàn đỉnh trùng."""

    def __init__(self):
        self.P, self.C = [], []

    def add_tris(self, T2, h, rgba):
        """T2 (N,3,2); h: số hoặc mảng (N,3)."""
        if len(T2) == 0:
            return
        H = np.broadcast_to(np.asarray(h, dtype=np.float64), T2.shape[:2])
        P = np.concatenate([T2, H[..., None]], axis=2).reshape(-1, 3)
        self.P.append(P)
        self.C.append(np.broadcast_to(np.asarray(rgba, np.uint8), (len(P), 4)))

    def add_quads(self, A, B, hA0, hA1, hB0, hB1, rgba):
        """Tường dọc: cạnh A→B (N,2), từ cao độ đáy h*0 tới đỉnh h*1; mặt nhìn về bên PHẢI hướng A→B."""
        if len(A) == 0:
            return
        n = len(A)
        a0 = np.c_[A, np.broadcast_to(hA0, (n,))]
        a1 = np.c_[A, np.broadcast_to(hA1, (n,))]
        b0 = np.c_[B, np.broadcast_to(hB0, (n,))]
        b1 = np.c_[B, np.broadcast_to(hB1, (n,))]
        P = np.stack([a0, b0, b1, a0, b1, a1], axis=1).reshape(-1, 3)
        self.P.append(P)
        if np.ndim(rgba) == 2:
            C = np.repeat(np.asarray(rgba, np.uint8), 6, axis=0)
        else:
            C = np.broadcast_to(np.asarray(rgba, np.uint8), (len(P), 4))
        self.C.append(C)

    def add_raw(self, P, C):
        self.P.append(np.asarray(P, np.float64).reshape(-1, 3))
        self.C.append(np.asarray(C, np.uint8).reshape(-1, 4))

    def empty(self):
        return not self.P

    def build(self):
        """→ pos (game X,Y,Z) float32, idx, col. Hàn đỉnh trùng (lượng tử 1 mm)."""
        P = np.concatenate(self.P)
        C = np.concatenate(self.C)
        q = np.round(P * 1000).astype(np.int64)
        key = np.c_[q, C.astype(np.int64)]
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        Pu = P[first]
        Cu = C[first]
        idx = inv.reshape(-1, 3)
        pos = np.c_[Pu[:, 0], Pu[:, 2], -Pu[:, 1]].astype(np.float32)
        return pos, idx, Cu


def ring_edges(g):
    """Mọi cạnh biên (đã định hướng: exterior CCW, lỗ CW → phần trong nằm bên TRÁI) → (A, B)."""
    As, Bs = [], []
    for p in polys(g):
        p = oriented(p)
        for r in [p.exterior] + list(p.interiors):
            c = np.asarray(r.coords)
            if len(c) < 2:
                continue
            As.append(c[:-1])
            Bs.append(c[1:])
    if not As:
        return np.zeros((0, 2)), np.zeros((0, 2))
    A = np.concatenate(As)
    B = np.concatenate(Bs)
    ok = np.hypot(*(B - A).T) > 1e-4
    return A[ok], B[ok]


def split_long(A, B, maxlen):
    """Chia cạnh dài thành đoạn ≤ maxlen (để mặt dốc bãi cát/cầu nội suy đúng)."""
    L = np.hypot(*(B - A).T)
    k = np.maximum(1, np.ceil(L / maxlen)).astype(int)
    if (k == 1).all():
        return A, B
    As, Bs = [], []
    for a, b, n in zip(A, B, k):
        t = np.linspace(0, 1, n + 1)
        pts = a[None] + (b - a)[None] * t[:, None]
        As.append(pts[:-1])
        Bs.append(pts[1:])
    return np.concatenate(As), np.concatenate(Bs)


def segmentize(g, d):
    return shapely.segmentize(g, d) if not g.is_empty else g


# ----------------------------------------------------------------------------------------------
# Dựng
# ----------------------------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--plots', action='store_true')
    ap.add_argument('--out', default=REPO)
    args = ap.parse_args()
    rnd = random.Random(SEED)

    osm = OSM()
    log('OSM:', len(osm.nodes), 'node,', len(osm.ways), 'way,', len(osm.rels), 'relation; gốc', round(osm.lat0, 7), round(osm.lon0, 7))
    x0, y0 = osm.latlon_to_xy(BBOX_LL[0], BBOX_LL[1])
    x1, y1 = osm.latlon_to_xy(BBOX_LL[2], BBOX_LL[3])
    BB = box(x0, y0, x1, y1)
    BBR = box(x0 - RING, y0 - RING, x1 + RING, y1 + RING)
    log(f'Vùng dữ liệu: x {x0:.0f}..{x1:.0f}, bắc {y0:.0f}..{y1:.0f} ({(x1 - x0) / 1000:.2f} × {(y1 - y0) / 1000:.2f} km)')

    # ---------------- bờ biển → đất / biển ----------------
    coast_lines = [osm.way_line(w) for w, (n, t) in osm.ways.items() if t.get('natural') == 'coastline']
    coast_lines = [c for c in coast_lines if c is not None]
    # đảo nhỏ (coastline kín) → đất riêng
    islets = [Polygon(c.coords) for c in coast_lines if c.is_ring and len(c.coords) >= 4]
    open_coast = [c for c in coast_lines if not c.is_ring]
    coast_mls = shapely.ops.linemerge(unary_union(open_coast))
    # đường bờ trong dữ liệu có thể dừng giữa khung (đầu bắc ở y≈3600) → kéo dài 2 đầu theo hướng tiếp tuyến 3 km
    ext = []
    for c in shapely.get_parts(coast_mls):
        cc = np.asarray(c.coords)
        if not c.is_ring and len(cc) >= 2:
            def tang(pts):
                d = pts[0] - pts[min(len(pts) - 1, 3)]
                return d / (np.hypot(*d) or 1)
            head = cc[0] + tang(cc) * 3000
            tail = cc[-1] + tang(cc[::-1]) * 3000
            cc = np.vstack([head, cc, tail])
        ext.append(LineString(cc))
    coast_mls = unary_union(ext)
    faces = list(polygonize(unary_union(list(shapely.get_parts(coast_mls)) + [BBR.exterior])))
    segs = []
    for c in shapely.get_parts(coast_mls):
        cc = np.asarray(c.coords)
        segs.append(np.c_[cc[:-1], cc[1:]])
    segs = np.concatenate(segs)

    def left_of_coast(px, py):
        a = segs[:, :2]
        b = segs[:, 2:]
        ab = b - a
        t = np.clip(((px - a[:, 0]) * ab[:, 0] + (py - a[:, 1]) * ab[:, 1]) / np.maximum((ab ** 2).sum(1), 1e-9), 0, 1)
        q = a + ab * t[:, None]
        d = np.hypot(px - q[:, 0], py - q[:, 1])
        i = np.argmin(d)
        return (ab[i, 0] * (py - a[i, 1]) - ab[i, 1] * (px - a[i, 0])) > 0

    land_faces = []
    for f in faces:
        rp = f.representative_point()
        if left_of_coast(rp.x, rp.y):
            land_faces.append(f)
    land_r = unary_union(land_faces + [i for i in islets if i.intersects(BBR)])   # đất trong vùng + vành
    land_r = clean(land_r.intersection(BBR))
    sea_r = clean(BBR.difference(land_r))
    log('Đất (cả vành):', round(land_r.area / 1e6, 2), 'km², biển trong khung:', round(sea_r.area / 1e6, 2), 'km²')

    # ---------------- nước nội địa ----------------
    water = [g for _, g, t in osm.areas(lambda t: t.get('natural') == 'water' or t.get('waterway') == 'riverbank' or t.get('landuse') in ('reservoir', 'basin'))]
    water = clean(unary_union(water).intersection(BBR), 0.3)
    log('Sông hồ:', round(water.area / 1e4, 1), 'ha')

    # ---------------- đường ----------------
    roads, foot = [], []
    for wid, (nds, t) in osm.ways.items():
        hw = t.get('highway')
        if not hw or t.get('area') == 'yes' or t.get('tunnel') not in (None, 'no'):
            continue
        ln = osm.way_line(wid)
        if ln is None or not ln.intersects(BBR):
            continue
        if hw in DRIVE:
            roads.append(road_from_tags(wid, ln, nds, t))
        elif hw in FOOT:
            foot.append((wid, ln, t))
    # làm mượt nét gấp (nút giao giữ nguyên vị trí)
    use_n = {}
    for r in roads:
        for i, n in enumerate(r.nodes):
            use_n[n] = use_n.get(n, 0) + (1 if i in (0, len(r.nodes) - 1) else 2)
    for r in roads:
        nid_ = [n for n in r.nodes if n in osm.xy]
        if len(nid_) == len(r.line.coords) and r.hw != 'track':
            r.line = smooth_line(r.line, {i for i, n in enumerate(nid_) if use_n[n] > 2})
    log('Đường xe chạy:', len(roads), '— lối đi bộ:', len(foot))

    # đường ven sông vẽ sát mép nước: phần lòng đường lấn ra mặt nước (< 3 m) là kè, không để nước ăn vào đường
    bank = unary_union([r.line.buffer(r.width / 2 + 0.8, quad_segs=2) for r in roads if not r.bridge and r.hw not in ('service', 'track')])
    bank = [p for p in polys(bank.intersection(water)) if p.buffer(-1.6).is_empty]
    water = clean(water.difference(unary_union(bank))) if bank else water
    log('Kè ven sông trả lại cho đường:', len(bank), 'mảnh,', round(sum(p.area for p in bank)), 'm²')

    # cầu cao: gom theo tên + theo nút chung (nút giao Ngọc Hội gồm vòng xuyến và các nhánh), chiều dài > 120 m
    cand_b = [r for r in roads if r.bridge and r.hw in MAJOR | {'unclassified', 'residential'}]
    par = {r.wid: r.wid for r in cand_b}

    def root(x):
        while par[x] != x:
            x = par[x]
        return x
    first_n, first_nm = {}, {}
    for r in cand_b:
        for n in r.nodes:
            par[root(r.wid)] = root(first_n.setdefault(n, r.wid))
        if r.name:
            par[root(r.wid)] = root(first_nm.setdefault(r.name, r.wid))
    bridge_groups = {}
    for r in cand_b:
        bridge_groups.setdefault(root(r.wid), []).append(r)
    elevated = {}
    for rs in bridge_groups.values():
        if max(r.line.length for r in rs) >= 120:
            nms = [r.name for r in rs if r.name]
            nm = max(set(nms), key=lambda q: (nms.count(q), q)) if nms else f'#{rs[0].wid}'
            elevated[nm] = rs
            for r in rs:
                r.tags = dict(r.tags, _elevated='1')
    elev_ids = {r.wid for rs in elevated.values() for r in rs}
    log('Cầu cao:', {k: [round(r.line.length) for r in v] for k, v in elevated.items()})

    def rbuf(r, extra=0.0, cap='round'):
        return r.line.buffer(r.width / 2 + extra, quad_segs=3, cap_style=cap, join_style='round')

    ground_roads = [r for r in roads if r.wid not in elev_ids]
    flat_bridges = [r for r in ground_roads if r.bridge]
    plain = [r for r in ground_roads if not r.bridge]
    tp_polys = tapers(plain)
    log('Đoạn vuốt bề rộng:', len(tp_polys))
    road_plain = unary_union([rbuf(r) for r in plain] + tp_polys)
    road_bridgeflat = unary_union([rbuf(r) for r in flat_bridges]) if flat_bridges else Polygon()
    # cầu cao: mặt bằng + cao độ
    bridges = []
    ground_node_ids = {n for r in ground_roads for n in r.nodes}
    for nm, rs in elevated.items():
        walk = BRIDGE_WALK.get(norm_road_name(nm), 0.0)
        way = unary_union([rbuf(r, cap='flat') for r in rs] + tapers(rs))
        fp = unary_union([rbuf(r, walk, cap='flat') for r in rs] + [way])
        # lấp khe giữa 2 chiều (cầu một khối); vòng xuyến: bo chỗ nhánh nhập vào vòng
        fp = clean(fp.buffer(4.0, quad_segs=4).buffer(-4.0, quad_segs=4).union(fp))
        ends = []
        for r in rs:
            c = np.asarray(r.line.coords)
            ends += [c[0], c[-1]]
        ends = np.array(ends)
        D = np.hypot(*(ends[:, None, :] - ends[None, :, :]).transpose(2, 0, 1))
        i, j = np.unravel_index(np.argmax(D), D.shape)
        a, b = ends[i], ends[j]
        # trục cầu: lấy trung điểm 2 đầu mỗi phía
        sa = ends[np.hypot(*(ends - a).T) < 30].mean(0)
        sb = ends[np.hypot(*(ends - b).T) < 30].mean(0)
        L = float(np.hypot(*(sb - sa)))
        hmax = round(min(6.0, 0.04 * L / 2.6), 2)
        nrm = np.array([-(sb - sa)[1], (sb - sa)[0]]) / L
        dev = max(float(np.ptp((np.asarray(r.line.coords) - sa) @ nrm)) for r in rs)
        br = {'name': nm, 'fp': fp, 'way': way, 'walk': walk, 'a': sa, 'b': sb, 'L': L, 'hmax': hmax, 'roads': rs, 'net': None}
        if dev > 8 or len(rs) > 2:
            br['hmax'] = hmax = 7.0 if len(rs) > 2 else hmax
            br['net'] = DeckNet(rs, ground_node_ids, hmax)
        bridges.append(br)
        log(f'  cầu "{nm}": dài {L:.0f} m, cao giữa nhịp {hmax} m (ước tính, dốc dẫn 4 %)', f"— theo mạng nhánh, {len(br['net'].term)} đầu cầu" if br['net'] else '')

    def bridge_h(br, P):
        """Cao độ mặt cầu theo vị trí chiếu lên trục: dốc 4 % với đường cong đứng mềm ở 2 đầu dốc."""
        if br['net']:
            return br['net'].h(P).reshape(np.shape(P)[:-1])
        a, b, L, H = br['a'], br['b'], br['L'], br['hmax']
        u = (b - a) / L
        s = np.clip(((P - a) * u).sum(-1), 0, L)
        g = 0.04
        Lr = H / g + 12.0  # chiều dài dốc gồm 2 đường cong đứng 12 m
        def ramp(x):
            # cao độ trơn C1: parabol 12 m đầu, thẳng 4 %, parabol 12 m cuối chạm H
            x = np.clip(x, 0, Lr)
            y = np.where(x < 12, g * x * x / 24, g * (x - 6))
            top = Lr - 12
            y = np.where(x > top, H - g * (Lr - x) ** 2 / 24, y)
            return np.minimum(y, H)
        return np.minimum(ramp(s), ramp(L - s))

    for br in bridges:
        # vùng dốc thấp (< 1,5 m) bị cắt khỏi mặt đất/đường; chỗ cao hơn để đất chạy bên dưới
        fp = br['fp']
        if br['net']:
            low = []
            for r in br['roads']:
                c = np.asarray(shapely.segmentize(r.line, 2.0).coords)
                hh = bridge_h(br, c)
                for i in range(len(c) - 1):
                    if min(hh[i], hh[i + 1]) < 1.5:
                        low.append(LineString(c[i:i + 2]).buffer(r.width / 2 + 5, cap_style='flat'))
            br['ramp_zone'] = clean(fp.intersection(unary_union(low).buffer(0.05)))
            # gầm quá thấp cho xe chui (mặt cầu < 4,6 m): không để lòng đường chạy vào
            low = []
            for r in br['roads']:
                c = np.asarray(shapely.segmentize(r.line, 2.0).coords)
                hh = bridge_h(br, c)
                low += [LineString(c[i:i + 2]).buffer(r.width / 2 + 5, cap_style='flat') for i in range(len(c) - 1) if min(hh[i], hh[i + 1]) < 4.6]
            br['low_zone'] = clean(fp.buffer(0.3, quad_segs=2).intersection(unary_union(low).buffer(0.05)))
            continue
        a, b, L = br['a'], br['b'], br['L']
        u = (b - a) / L
        nrm = np.array([-u[1], u[0]])
        s_low = None
        H = br['hmax']
        Lr = H / 0.04 + 12.0
        # tìm s mà h = 1.5
        ss = np.linspace(0, L / 2, 400)
        hh = bridge_h(br, a[None] + u[None] * ss[:, None])
        s_low = float(ss[np.argmax(hh >= 1.5)]) if (hh >= 1.5).any() else L / 2
        far = 200
        lowA = Polygon([a - nrm * far - u * 50, a + nrm * far - u * 50, a + nrm * far + u * s_low, a - nrm * far + u * s_low])
        lowB = Polygon([b - nrm * far + u * 50, b + nrm * far + u * 50, b + nrm * far - u * s_low, b - nrm * far - u * s_low])
        br['ramp_zone'] = clean(fp.intersection(unary_union([lowA, lowB])))
        br['s_low'] = s_low
    bridge_fp_all = unary_union([br['fp'] for br in bridges]) if bridges else Polygon()
    ramp_zone = unary_union([br['ramp_zone'] for br in bridges]) if bridges else Polygon()

    low_zone = unary_union([br['low_zone'] for br in bridges if br['net']] or [Polygon()])
    # …nhưng khúc nối vào đầu cầu vẫn là đường
    ends_u = unary_union([Point(t).buffer(16) for br in bridges if br['net'] for t in br['net'].term] or [Polygon()])
    low_zone = low_zone.difference(ends_u)

    land_in = clean(land_r.intersection(BB).difference(water))
    road_ground = road_plain.intersection(land_in.buffer(0.01))
    road_ground = clean(unary_union([road_ground, road_bridgeflat]).intersection(BB).difference(ramp_zone).difference(low_zone), 0.12)
    log('Mặt đường (mặt đất):', round(road_ground.area / 1e4, 1), 'ha')

    # dải phân cách: khép (closing) các lòng đường một chiều cùng tên (đã bỏ tiền tố "Đường ") rồi trừ mặt đường
    groups = {}
    for r in plain:
        if r.oneway and r.hw in MAJOR and r.name and not r.tags.get('junction'):
            groups.setdefault(norm_road_name(r.name), []).append(r)
    med = []
    for nm, rs in groups.items():
        if len(rs) < 2:
            continue
        C = unary_union([rbuf(r) for r in rs])
        M = C.buffer(9.0, quad_segs=2).buffer(-9.0, quad_segs=2).difference(C)
        for p in polys(M):
            if p.area > 30 and p.area / max(p.length, 1) * 2 < 14:
                med.append(p)
    median = clean(unary_union(med).difference(road_ground).intersection(land_in), 0.05) if med else Polygon()
    log('Dải phân cách:', round(median.area), 'm²')

    # đảo giữa vòng xoay khép kín: trả lại hình tròn (đầu nét các nhánh bo tròn lấn vào đảo)
    ring_l = [r for r in plain if r.tags.get('junction') in ('roundabout', 'circular')]
    isl = []
    for p in polygonize(unary_union([r.line for r in ring_l])) if ring_l else []:
        near = [r for r in ring_l if r.line.distance(p.exterior) < 0.05]
        g = p.buffer(-max(r.width for r in near) / 2, quad_segs=6) if near else Polygon()
        if g.area > 4 and p.area < 6000:
            core = g.buffer(-1.5)
            if not any(r.line.intersection(core).length > 4 for r in plain if r.hw != 'service' and r not in near and r.line.intersects(core)):
                isl.append(g)
    if isl:
        road_ground = clean(road_ground.difference(unary_union(isl)))
        median = clean(median.difference(unary_union([g.buffer(0.05) for g in isl])))
        median = clean(unary_union([median] + [g.intersection(land_in) for g in isl if g.area < 1500]))
    log('Đảo vòng xoay:', len(isl))

    # bo góc bó vỉa ở nút giao (không cắt vào nhà OSM)
    bld_block = [g for _, g, t in osm.areas(lambda t: 'building' in t) if g.intersects(BB)]
    fillets = corner_fillets(osm, plain, median, bld_block)
    fill_u = unary_union(fillets).intersection(land_in).difference(ramp_zone).difference(median)
    log('Góc bo:', len(fillets), 'góc,', round(fill_u.area), 'm²')
    # mảnh đất lọt thỏm giữa các nhánh rẽ (< 60 m²): ngoài đời là đảo sơn vạch chéo, không phải bồn đất
    ring_l = [r.line for r in plain if r.tags.get('junction') in ('roundabout', 'circular')]
    ring_p = prep(unary_union(list(polygonize(unary_union(ring_l))) or [Polygon()]))
    major_u = prep(unary_union([rbuf(r, 0.3) for r in plain if r.hw in MAJOR]))
    btree_ = shapely.STRtree(bld_block)
    road_ground = clean(unary_union([road_ground, fill_u]), 0.12)
    islands, painted = [], []
    for p in polys(road_ground):
        for ring in p.interiors:
            g = Polygon(ring)
            if (g.area < 60 or (g.area < 160 and any(g.contains(Point(q)) for q in PAINTED_ISLANDS))) and not ring_p.contains(g.representative_point()) and not len(btree_.query(g, predicate='intersects')) and g.within(land_in):
                islands.append(g.buffer(0.03))
                if g.area > 5 and major_u.intersects(g):
                    painted.append(g)
    if islands:
        road_ground = clean(unary_union([road_ground] + islands))
        median = clean(median.difference(road_ground), 0.02)
    log('Đảo nhỏ san phẳng:', len(islands), '— sơn vạch chéo:', len(painted))

    curbstone = clean(road_ground.buffer(0.3, quad_segs=1, join_style='mitre', mitre_limit=2).difference(road_ground).intersection(land_in), 0.02)
    side = [r.line.buffer(r.width / 2 + r.sidewalk, quad_segs=3) for r in plain if r.sidewalk > 0]
    side += [g.buffer(2.2, quad_segs=1) for g in polys(fill_u) if g.area > 3] + [g.buffer(2.0, quad_segs=1) for g in tp_polys]
    sidewalk = clean(unary_union(side).difference(road_ground).difference(median).difference(curbstone).intersection(land_in), 0.08)
    log('Vỉa hè:', round(sidewalk.area / 1e4, 1), 'ha')

    # ---------------- vùng đất theo loại ----------------
    def area_union(pred, simp=0.2):
        return clean(unary_union([g for _, g, t in osm.areas(pred)]).intersection(BB), simp)

    beach = area_union(lambda t: t.get('natural') == 'beach')
    paving = area_union(lambda t: t.get('place') == 'square' or t.get('highway') in ('pedestrian', 'footway')
                        or t.get('area:highway') == 'footway'
                        or t.get('amenity') in ('parking', 'marketplace', 'fountain') or t.get('man_made') == 'pier')
    pitch = area_union(lambda t: t.get('leisure') in ('pitch', 'track', 'stadium', 'sports_centre'))
    green = area_union(lambda t: t.get('leisure') in ('park', 'garden', 'playground', 'golf_course', 'recreation_ground')
                       or t.get('area:highway') == 'traffic_island'
                       or t.get('landuse') in ('grass', 'village_green', 'recreation_ground', 'meadow', 'cemetery', 'orchard')
                       or t.get('natural') in ('grassland', 'scrub'))
    wood = area_union(lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest')
    dry = area_union(lambda t: t.get('landuse') in ('military', 'brownfield', 'construction'))
    foot_poly = clean(unary_union([ln.buffer(1.25 if t['highway'] != 'pedestrian' else 2.5, quad_segs=2) for _, ln, t in foot]).intersection(BB), 0.1) if foot else Polygon()

    # Tháp Trầm Hương, Ga Nha Trang & 12 công trình biểu tượng 3D riêng: chừa chỗ tránh chồng lấn lưới hộp cũ
    tth = osm.way_poly(232454020)
    ga_nt = osm.way_poly(232457135)
    custom_lm_ids = {
        162818208, -21159862, 146780347, 196896036, 232453953, 776807565, 650959856,
        232453945, 206245067, 267171701, 650959852, 650939315,
        776810945, 753496267,
        232453983, 473947870, 208414282, 207742944, 776829600,
    }
    custom_lm_polys = []
    for _cid in custom_lm_ids:
        _p = osm.way_poly(_cid) if _cid > 0 else osm.rel_multipolygon(-_cid)
        if _p is not None and not _p.is_empty:
            custom_lm_polys.append(_p.buffer(3.0))

    # Vùng đệm không gian bảo vệ toàn bộ sân/đồi/cánh nhà cho 5 công trình di tích (chặn nhà OSM đè xuyên!)
    def _lm_world_pt(cx_w, cz_w, yaw_r, lx, lz):
        wx = cx_w + lx * math.cos(yaw_r) + lz * math.sin(yaw_r)
        wz = cz_w - lx * math.sin(yaw_r) + lz * math.cos(yaw_r)
        return (wx, -wz)  # Shapely (east, north)

    hero_excl_polys = [
        # Nhà Thờ Núi (đồi tròn r = 26.8 m + bậc thang phía trước)
        Point(-960.58, 689.19).buffer(32.0, quad_segs=12),
        # Tháp Bà Po Nagar (đồi & sân tháp + Mandapa)
        Point(-192.23, 2732.70).buffer(48.0, quad_segs=12),
        # Chùa Long Sơn (Chánh điện + đồi Kim Thân Phật Tổ tại local (0, -36))
        Point(-1779.73, 1182.34).buffer(24.0, quad_segs=8),
        Point(*_lm_world_pt(-1779.73, 1182.34, -1.9662, 0.0, -36.0)).buffer(28.0, quad_segs=10),
        # Chợ Đầm (nhà tròn r = 31 m + toà nhà mới chữ U phía sau + cổng chào cam)
        Point(-571.41, 1626.56).buffer(46.0, quad_segs=12),
        Point(*_lm_world_pt(-571.41, 1626.56, 0.3331, 0.0, -52.0)).buffer(36.0, quad_segs=8),
        Point(*_lm_world_pt(-571.41, 1626.56, 0.3331, 0.0, 44.0)).buffer(14.0, quad_segs=6),
    ]
    if ga_nt is not None and not ga_nt.is_empty:
        hero_excl_polys.append(ga_nt.buffer(18.0))
    custom_lm_polys.extend(hero_excl_polys)
    hero_excl_p = prep(unary_union(hero_excl_polys))

    raised = clean(land_in.difference(road_ground).difference(ramp_zone))      # mọi chỗ cao 0,15 m (trừ bãi cát)
    beach_l = clean(beach.intersection(raised))
    raised_nb = clean(raised.difference(beach_l))
    # vành ngoài (ngoài vùng dữ liệu, trừ sông/hồ để Sông Cái & Kim Bồng chảy xuyên qua vành 300 m)
    outer = clean(land_r.difference(BB).difference(water))

    classes = [('curb', curbstone), ('median', median), ('sidewalk', sidewalk), ('paving', paving), ('pitch', pitch),
               ('green', green), ('wood', wood), ('paving', foot_poly), ('drygrass', dry)]
    remaining = raised_nb
    ground_parts = []
    for name, g in classes:
        if g.is_empty:
            continue
        piece = clean(g.intersection(remaining))
        if piece.is_empty:
            continue
        if name == 'median':
            # dải hẹp < 2 m: bê tông; rộng hơn: bồn cỏ
            narrow = [p for p in polys(piece) if p.area / max(p.length, 1) * 2 < 2.6]
            wide = [p for p in polys(piece) if p.area / max(p.length, 1) * 2 >= 2.6]
            if narrow:
                ground_parts.append(('median_paved', unary_union(narrow)))
            if wide:
                ground_parts.append(('median', unary_union(wide)))
        else:
            ground_parts.append((name, piece))
        remaining = clean(remaining.difference(piece))
    ground_parts.append(('block', remaining))
    log('Phân loại mặt đất xong:', [(n, round(g.area / 1e4, 1)) for n, g in ground_parts])

    # ---------------- nhà OSM ----------------
    bld_raw = osm.areas(lambda t: 'building' in t and t.get('building') not in ('roof', 'construction', 'no'))
    osm_blds = []
    ring_holes = [Polygon(i) for br in bridges if br['net'] for p in polys(br['fp']) for i in p.interiors if Polygon(i).area > 60]
    under_deck = clean(unary_union([bridge_fp_all.buffer(2.0, quad_segs=2)] + ring_holes))
    cut = road_ground.buffer(0.25, quad_segs=2).union(water).union(ramp_zone).union(under_deck)
    cut_p = prep(cut)
    for bid, g, t in bld_raw:
        if bid == 232454020:
            continue  # Tháp Trầm Hương: dùng mô hình tram_huong.glb
        if bid == 232457135:
            continue  # Ga Nha Trang: dùng mô hình riêng (src/landmark_ga.js)
        if bid in custom_lm_ids:
            continue  # 12 công trình biểu tượng 3D riêng (src/landmarks_nt.js)
        if hero_excl_p.intersects(g):
            continue  # chặn nhà OSM xung quanh đâm xuyên sân Nhà Thờ Núi / Po Nagar / Long Sơn / Chợ Đầm / Ga
        if not g.intersects(BB):
            continue
        g = g.intersection(BB)
        if cut_p.intersects(g):
            g = clean(g.difference(cut))
        g = clean(g, 0.1)
        if g.is_empty or g.area < 6:
            continue
        b = t.get('building')
        lv = fnum(t.get('building:levels'))
        h = fnum(t.get('height'))
        src = 'height' if h else ('levels' if lv else 'default')
        if not h:
            if not lv:
                lv = {'hotel': 10, 'apartments': 9, 'dormitory': 5, 'hospital': 5, 'university': 4, 'school': 3, 'commercial': 4,
                      'retail': 2, 'church': 3, 'temple': 2, 'house': 3, 'terrace': 3, 'residential': 4, 'train_station': 2,
                      'stadium': 3, 'grandstand': 2, 'sports_hall': 3, 'hangar': 3, 'greenhouse': 1, 'allotment_house': 1}.get(b)
                if lv is None:
                    a = g.area
                    lv = 3 if a < 150 else (4 if a < 600 else (3 if a < 3000 else 2))
            h = 4.0 + (lv - 1) * 3.3
        osm_blds.append({'id': bid, 'g': g, 'h': float(h), 'src': src, 'type': b, 'name': t.get('name', '')})
    log('Nhà OSM:', len(osm_blds), f"(có height/levels: {sum(1 for b in osm_blds if b['src'] != 'default')})")

    # ---------------- nhà ống phát sinh ----------------
    excl_land = area_union(lambda t: t.get('landuse') in ('religious', 'military', 'cemetery', 'recreation_ground', 'grass', 'forest',
                                                           'orchard', 'construction', 'brownfield', 'village_green')
                           or t.get('amenity') in ('place_of_worship', 'school', 'hospital', 'university', 'college', 'kindergarten',
                                                   'parking', 'marketplace', 'police', 'townhall', 'courthouse', 'fuel', 'prison', 'clinic')
                           or 'leisure' in t or 'tourism' in t and t.get('tourism') in ('attraction', 'museum', 'zoo', 'theme_park')
                           or 'historic' in t or t.get('place') == 'square' or t.get('natural') in ('wood', 'scrub', 'beach', 'water'))
    osm_bu = unary_union([b['g'] for b in osm_blds]).buffer(1.2, quad_segs=1) if osm_blds else Polygon()
    plots = clean(raised_nb.difference(sidewalk).difference(median).difference(curbstone))
    exclusion = unary_union([excl_land, osm_bu, foot_poly, paving, pitch, green, wood, dry, beach,
                             under_deck, tth.buffer(18) if tth else Polygon(),
                             ga_nt.buffer(12) if ga_nt else Polygon(),
                             *custom_lm_polys])
    allowed = clean(plots.difference(exclusion), 0.1)
    allowed_p = prep(allowed)
    street = unary_union([road_ground, sidewalk, curbstone, median])
    street_p = prep(street.buffer(0.05))
    major_near = prep(unary_union([rbuf(r, 6.0) for r in plain if r.hw in MAJOR]))
    gen = []
    grid = {}

    def overlaps(poly):
        bx = poly.bounds
        for gx in range(int(bx[0] // 25), int(bx[2] // 25) + 1):
            for gy in range(int(bx[1] // 25), int(bx[3] // 25) + 1):
                for q in grid.get((gx, gy), ()):
                    if q.intersects(poly) and q.intersection(poly).area > 0.05:
                        return True
        return False

    def put(poly):
        bx = poly.bounds
        for gx in range(int(bx[0] // 25), int(bx[2] // 25) + 1):
            for gy in range(int(bx[1] // 25), int(bx[3] // 25) + 1):
                grid.setdefault((gx, gy), []).append(poly)

    t_gen = time.time()
    for p in polys(clean(plots, 0.3)):
        if p.area < 40:
            continue
        p = oriented(p)
        for ring in [p.exterior] + list(p.interiors):
            c = np.asarray(ring.coords)
            for k in range(len(c) - 1):
                a, b = c[k], c[k + 1]
                L = float(np.hypot(*(b - a)))
                if L < 4.5:
                    continue
                u = (b - a) / L
                nl = np.array([-u[1], u[0]])  # phía trong ô phố (bên trái)
                mid = (a + b) / 2
                if not street_p.contains(Point(mid - nl * 0.6)):
                    continue  # cạnh không giáp phố
                is_major = major_near.contains(Point(mid))
                s = 0.6
                while s < L - 4.0:
                    w = rnd.uniform(4.0, 6.0) if rnd.random() > 0.12 else rnd.uniform(7.0, 10.0)
                    if s + w > L - 0.3:
                        w = L - 0.3 - s
                        if w < 3.6:
                            break
                    placed = False
                    for depth in (rnd.uniform(12.0, 20.0), 10.0, 7.5):
                        o = a + u * s + nl * 0.3
                        q = Polygon([o, o + u * w, o + u * w + nl * depth, o + nl * depth])
                        if allowed_p.contains(q) and not overlaps(q):
                            if is_major:
                                lv = rnd.choices([2, 3, 4, 5, 6, 7, 8], [5, 15, 25, 22, 15, 10, 8])[0]
                            else:
                                lv = rnd.choices([1, 2, 3, 4, 5, 6], [6, 22, 32, 24, 11, 5])[0]
                            put(q)
                            gen.append({'g': q, 'h': 4.0 + (lv - 1) * 3.3, 'lv': lv, 'col': rnd.choice(WALL_PALETTE),
                                        'o': o, 'u': u, 'n': nl, 'w': w, 'd': depth})
                            placed = True
                            break
                    s += (w if placed else 1.0)
    log(f'Nhà ống phát sinh: {len(gen)} căn ({time.time() - t_gen:.0f}s)')

    # ---------------- vạch sơn ----------------
    deg = {}
    major_deg = {}
    minor_w = {}
    streets = [r for r in ground_roads if not r.alley and r.hw != 'service']
    for r in streets:
        n = r.nodes
        is_maj = r.hw in MAJOR
        for i, nid in enumerate(n):
            inc = 1 if i in (0, len(n) - 1) else 2
            deg[nid] = deg.get(nid, 0) + inc
            if is_maj:
                major_deg[nid] = major_deg.get(nid, 0) + inc
            else:
                minor_w[nid] = max(minor_w.get(nid, 0), r.width)
    wmax = {}
    for r in streets:
        for nid in r.nodes:
            wmax[nid] = max(wmax.get(nid, 0), r.width)
    # Giao lộ lớn (>= 3 nhánh đường chính) mới xoá rộng; ngã ba đường dân sinh nhỏ đâm vào đường lớn chỉ chừa đúng bề rộng nhánh nhỏ
    jcirc = []
    for n, d in deg.items():
        if d < 3 or n not in osm.xy:
            continue
        md = major_deg.get(n, 0)
        if md >= 3 or md == 0:
            rad = wmax[n] / 2 + 2.5
        else:
            rad = min(wmax[n] / 2 + 1.0, minor_w.get(n, 6.0) / 2 + 1.5)
        jcirc.append(Point(osm.xy[n]).buffer(rad, quad_segs=3))
    junction = unary_union(jcirc)
    yellow, white = [], []

    def dashes(line, on, off, width):
        out = []
        L = line.length
        s = 1.0
        while s < L - 0.5:
            seg = substring(line, s, min(s + on, L))
            if seg.length > 0.3:
                out.append(seg.buffer(width / 2, cap_style='flat', quad_segs=1))
            s += on + off
        return out

    def lane_markings_for(r, out_y, out_w):
        if r.hw not in MAJOR or r.line.length < 8:
            return
        if r.lanes:
            lanes = int(r.lanes)
        elif r.oneway:
            lanes = 3 if r.width >= 10.5 else 2
        else:
            lanes = 4 if r.width >= 11.5 else 2
        ln = r.line.simplify(0.2)
        if r.oneway:
            for k in range(1, lanes):
                off = -r.width / 2 + r.width * k / lanes
                oc = ln.offset_curve(off) if abs(off) > 0.01 else ln
                if not oc.is_empty and oc.geom_type == 'LineString':
                    out_w += dashes(oc, 3.0, 4.5, 0.15)
        else:
            if lanes >= 4:
                for off in (-0.15, 0.15):
                    oc = ln.offset_curve(off)
                    if not oc.is_empty and oc.geom_type == 'LineString':
                        out_y.append(oc.buffer(0.075, cap_style='flat', quad_segs=1))
                for off in (-r.width / 4, r.width / 4):
                    oc = ln.offset_curve(off)
                    if not oc.is_empty and oc.geom_type == 'LineString':
                        out_w += dashes(oc, 3.0, 4.5, 0.15)
            elif lanes == 3:
                for off in (-r.width / 6, r.width / 6):
                    oc = ln.offset_curve(off)
                    if not oc.is_empty and oc.geom_type == 'LineString':
                        out_w += dashes(oc, 3.0, 4.5, 0.15)
            else:
                out_y += dashes(ln, 3.0, 3.0, 0.15)
        if r.hw in ('primary', 'secondary', 'trunk'):
            for off in (-r.width / 2 + 0.35, r.width / 2 - 0.35):
                oc = ln.offset_curve(off)
                if not oc.is_empty and oc.geom_type == 'LineString':
                    out_w.append(oc.buffer(0.075, cap_style='flat', quad_segs=1))

    def merge_mask(rs):
        """Vùng hai đường lớn gần song song chồng lòng lên nhau (nhập/tách): mỗi đường bỏ vạch ở đó."""
        rs = [r for r in rs if r.hw in MAJOR]
        fl = [rbuf(r, 0.1, cap='flat') for r in rs]
        tr = shapely.STRtree(fl)
        out = {}
        for i, r in enumerate(rs):
            acc = []
            for j in tr.query(fl[i], predicate='intersects'):
                if j == i:
                    continue
                g = fl[i].intersection(fl[j])
                if g.area < 4:
                    continue
                q = g.representative_point()
                def dir_(ln):
                    s_ = ln.project(q)
                    a_, b_ = ln.interpolate(max(0, s_ - 1.5)), ln.interpolate(min(ln.length, s_ + 1.5))
                    v = np.array([b_.x - a_.x, b_.y - a_.y])
                    return v / (np.hypot(*v) + 1e-9)
                if abs(dir_(r.line) @ dir_(rs[j].line)) > 0.72:
                    acc.append(g)
            if acc:
                out[r.wid] = unary_union(acc)
        return out

    def paint_all(rs, out_y, out_w):
        mask = merge_mask(rs)
        for r in rs:
            y_, w_ = [], []
            lane_markings_for(r, y_, w_)
            m = mask.get(r.wid)
            if m is not None:
                y_ = [g.difference(m) for g in y_]
                w_ = [g.difference(m) for g in w_]
            out_y += y_
            out_w += w_
    paint_all(plain, yellow, white)
    inner = road_ground.buffer(-0.25)
    # Vạch qua đường (zebra crosswalks) từ ~122 node highway=crossing + vạch dừng trước đèn tín hiệu
    cross_w = []
    street_tree = shapely.STRtree([r.line for r in streets]) if streets else None
    if street_tree is not None:
        n_cross = 0
        for nid, (la, lo, t) in osm.nodes.items():
            hw_n = t.get('highway')
            if hw_n not in ('crossing', 'traffic_signals') or nid not in osm.xy:
                continue
            x_, y_ = osm.xy[nid]
            pt = Point(x_, y_)
            if not BB.contains(pt):
                continue
            idx_near = street_tree.nearest(pt)
            r = streets[int(idx_near)]
            if r.line.distance(pt) > r.width / 2 + 2.5 or r.line.length < 6:
                continue
            s_ = r.line.project(pt)
            p0 = r.line.interpolate(max(0.0, s_ - 0.8))
            p1 = r.line.interpolate(min(r.line.length, s_ + 0.8))
            dx, dy = p1.x - p0.x, p1.y - p0.y
            L_ = math.hypot(dx, dy)
            if L_ < 0.05:
                continue
            ux, uy = dx / L_, dy / L_
            if r.tags.get('oneway') == '-1':
                ux, uy = -ux, -uy
            nx_, ny_ = -uy, ux
            if hw_n == 'crossing':
                hw_span = max(1.8, r.width / 2 - 0.45)
                off_s = -hw_span
                while off_s + 0.42 <= hw_span + 0.05:
                    cx = x_ + nx_ * off_s
                    cy = y_ + ny_ * off_s
                    bar = LineString([
                        (cx - ux * 1.45, cy - uy * 1.45),
                        (cx + ux * 1.45, cy + uy * 1.45),
                    ]).buffer(0.22, cap_style='flat', quad_segs=1)
                    cross_w.append(bar)
                    off_s += 0.90
                n_cross += 1
            else:
                # Vạch dừng 0,4 m phía trước nút đèn tín hiệu (một chiều: cả mặt đường; 2 chiều: nửa làn phải)
                sx = x_ - ux * 3.0
                sy = y_ - uy * 3.0
                if r.oneway:
                    a_ = (sx - nx_ * (r.width / 2 - 0.35), sy - ny_ * (r.width / 2 - 0.35))
                    b_ = (sx + nx_ * (r.width / 2 - 0.35), sy + ny_ * (r.width / 2 - 0.35))
                else:
                    a_ = (sx, sy)
                    b_ = (sx - nx_ * (r.width / 2 - 0.35), sy - ny_ * (r.width / 2 - 0.35))
                cross_w.append(LineString([a_, b_]).buffer(0.20, cap_style='flat', quad_segs=1))
        log('Vạch qua đường (OSM):', n_cross, 'vị trí')
    # đảo sơn: viền + vạch chéo 45°
    hatch = []
    for g in painted:
        hatch.append(g.buffer(-0.1).difference(g.buffer(-0.28)))
        x0_, y0_, x1_, y1_ = g.bounds
        S_ = (x1_ - x0_) + (y1_ - y0_)
        hatch += [LineString([(x0_ - 1 + q, y0_ - 1), (x0_ - 1 + q - S_ - 2, y0_ + S_ + 1)]).buffer(0.2, cap_style='flat').intersection(g.buffer(-0.1)) for q in np.arange(0, S_ + 2, 1.5)]
    paint_y = clean(unary_union(yellow).intersection(inner).difference(junction)) if yellow else Polygon()
    paint_w_base = clean(unary_union(white).intersection(inner).difference(junction)) if white else Polygon()
    paint_cross = clean(unary_union(cross_w + hatch).intersection(inner)) if cross_w or hatch else Polygon()
    paint_w = clean(unary_union([paint_w_base, paint_cross]).difference(paint_y)) if (not paint_w_base.is_empty or not paint_cross.is_empty) else Polygon()
    asphalt = clean(road_ground.difference(paint_y).difference(paint_w))
    log('Vạch sơn:', round(paint_w.area), 'm² trắng,', round(paint_y.area), 'm² vàng')

    # ---------------- chia ô & tạo lưới ----------------
    bx0, by0, bx1, by1 = BBR.bounds
    nx = int(math.ceil((bx1 - bx0) / TILE))
    ny = int(math.ceil((by1 - by0) / TILE))

    def tiles_of(g):
        out = {}
        if g.is_empty:
            return out
        gb = g.bounds
        for ix in range(max(0, int((gb[0] - bx0) // TILE)), min(nx, int((gb[2] - bx0) // TILE) + 1)):
            for iy in range(max(0, int((gb[1] - by0) // TILE)), min(ny, int((gb[3] - by0) // TILE) + 1)):
                tb = box(bx0 + ix * TILE, by0 + iy * TILE, bx0 + (ix + 1) * TILE, by0 + (iy + 1) * TILE)
                piece = g.intersection(tb)
                if not piece.is_empty and piece.area > 0.001:
                    out[(ix, iy)] = piece
        return out

    def tile_key(x, y):
        return (min(nx - 1, max(0, int((x - bx0) // TILE))), min(ny - 1, max(0, int((y - by0) // TILE))))

    road_mb, ground_mb, bld_mb, gen_mb = {}, {}, {}, {}

    def mb(d, k):
        if k not in d:
            d[k] = MeshBuf()
        return d[k]

    def quads_tiled(d, A, B, ha0, ha1, hb0, hb1, col):
        """Thêm tường theo từng ô (gán theo trung điểm cạnh)."""
        if len(A) == 0:
            return
        M = (A + B) / 2
        kx = np.clip(((M[:, 0] - bx0) // TILE).astype(int), 0, nx - 1)
        ky = np.clip(((M[:, 1] - by0) // TILE).astype(int), 0, ny - 1)
        n = len(A)
        ha0, ha1, hb0, hb1 = (np.broadcast_to(np.asarray(v, float), (n,)) for v in (ha0, ha1, hb0, hb1))
        for kk in set(zip(kx.tolist(), ky.tolist())):
            m = (kx == kk[0]) & (ky == kk[1])
            mb(d, kk).add_quads(A[m], B[m], ha0[m], ha1[m], hb0[m], hb1[m], col)

    # mặt đường + vạch sơn (alpha = mức sơn)
    for g, rgba in ((asphalt, (0, 0, 0, 0)), (paint_w, (*rgba8((0xe8, 0xe8, 0xe2))[:3], 255)), (paint_y, (*rgba8((0xe0, 0xb4, 0x2e))[:3], 255))):
        for k, piece in tiles_of(g).items():
            mb(road_mb, k).add_tris(triangulate(piece), H_ROAD, rgba)

    # mặt đất theo loại
    for name, g in ground_parts:
        for k, piece in tiles_of(g).items():
            mb(ground_mb, k).add_tris(triangulate(piece), H_GROUND, rgba8(COL[name]))
    for k, piece in tiles_of(outer).items():
        mb(ground_mb, k).add_tris(triangulate(piece), H_GROUND, rgba8(COL['outer']))

    # bãi cát: cao độ theo khoảng cách tới mép nước (khớp H_WATER = -0,75 m, tránh ngập 5,7 m cát khô)
    coast_all = unary_union([coast_mls] + [i.exterior for i in islets])
    def beach_h(P):
        d = shapely.distance(coast_all, shapely.points(P[:, 0], P[:, 1]))
        return np.clip(-0.78 + 0.028 * d, -0.78, -0.30)
    sand_uw = clean(sea_r.intersection(beach_l.buffer(28, quad_segs=2)).intersection(BB))  # cát dưới nước nối ra biển
    for g, under in ((beach_l, False), (sand_uw, True)):
        for k, piece in tiles_of(segmentize(g, 4.0)).items():
            T = triangulate(segmentize(piece, 4.0))
            if len(T) == 0:
                continue
            P = T.reshape(-1, 2)
            if under:
                d = shapely.distance(coast_all, shapely.points(P[:, 0], P[:, 1]))
                h = np.clip(-0.78 - 0.03 * d, -1.8, -0.78)
            else:
                h = beach_h(P)
            mb(ground_mb, k).add_tris(T, h.reshape(-1, 3), rgba8(COL['sand_wet'] if under else COL['sand']))

    # tường đứng: bó vỉa (0,15 → 0), kè (0,15 → mép cát), bờ sông/biển (0,15 → -2)
    road_p = prep(road_ground.buffer(0.02))
    beach_p = prep(beach_l.buffer(0.02))
    surf_all = clean(unary_union([raised_nb, outer]))
    A, B = ring_edges(surf_all)
    d = B - A
    nr = np.c_[d[:, 1], -d[:, 0]] / np.hypot(*d.T)[:, None]  # pháp tuyến ra ngoài (bên phải)
    M = (A + B) / 2 + nr * 0.05
    is_road = np.array([road_p.contains(Point(m)) for m in M])
    is_beach = np.array([beach_p.contains(Point(m)) for m in M])
    curb_col = rgba8(COL['curb'])
    bank_col = rgba8(COL['bank'])
    for sel, kind in ((is_road, 'curb'), (is_beach & ~is_road, 'kè'), (~is_road & ~is_beach, 'bank')):
        idxs = np.nonzero(sel)[0]
        if not len(idxs):
            continue
        if kind == 'curb':
            hb_a = np.full(len(idxs), H_ROAD)
            hb_b = hb_a
        elif kind == 'kè':
            A2, B2 = split_long(A[idxs], B[idxs], 4.0)
            quads_tiled(ground_mb, A2, B2, beach_h(A2), H_GROUND, beach_h(B2), H_GROUND, bank_col)
            continue
            hb_a = beach_h(A[idxs])
            hb_b = beach_h(B[idxs])
        else:
            hb_a = np.full(len(idxs), H_BANK)
            hb_b = hb_a
        quads_tiled(ground_mb, A[idxs], B[idxs], hb_a, H_GROUND, hb_b, H_GROUND, curb_col if kind == 'curb' else bank_col)
    log('Tường bó vỉa/kè:', int(is_road.sum()), 'cạnh bó vỉa,', int((is_beach & ~is_road).sum()), 'cạnh kè,', int((~is_road & ~is_beach).sum()), 'cạnh bờ')

    # mép mặt đường không giáp mặt đất (cầu phẳng qua kênh, mép khung): vách xuống -2 m + lan can 0,9 m nếu giáp nước
    surf_p = prep(surf_all.buffer(0.02).union(beach_l.buffer(0.02)))
    A, B = ring_edges(road_ground)
    d = B - A
    nr = np.c_[d[:, 1], -d[:, 0]] / np.hypot(*d.T)[:, None]
    M = (A + B) / 2 + nr * 0.05
    bfp_p = prep(bridge_fp_all.buffer(0.3)) if bridges else None
    # mép giáp mặt cầu (đầu dốc cầu) không phải mép hở: không dựng lan can chắn ngang đường
    open_edge = np.array([not surf_p.contains(Point(m)) and not (bfp_p and bfp_p.contains(Point(m))) for m in M])
    rail_col = rgba8((0xc8, 0xc4, 0xbb))
    oi = np.nonzero(open_edge)[0]
    if len(oi):
        Ao, Bo, no = A[oi], B[oi], nr[oi]
        quads_tiled(ground_mb, Ao, Bo, H_BANK, H_ROAD, H_BANK, H_ROAD, bank_col)
        # lan can dày 0,25 m, cao 0,9 m: mặt ngoài, mặt trong, mặt trên
        a2, b2 = Ao - no * 0.25, Bo - no * 0.25
        quads_tiled(ground_mb, Ao, Bo, H_ROAD, H_ROAD + 0.9, H_ROAD, H_ROAD + 0.9, rail_col)
        quads_tiled(ground_mb, b2, a2, H_ROAD, H_ROAD + 0.9, H_ROAD, H_ROAD + 0.9, rail_col)
        for i in range(len(oi)):
            k = tile_key(*((Ao[i] + Bo[i]) / 2))
            mb(ground_mb, k).add_tris(np.array([[a2[i], Bo[i], Ao[i]], [a2[i], b2[i], Bo[i]]]), H_ROAD + 0.9, rail_col)
    log('Mép đường hở (cầu thấp/mép khung):', int(open_edge.sum()), 'cạnh')

    # ---------------- đường sắt Bắc–Nam & Ga Nha Trang (khổ mét Việt Nam 1.000 mm) ----------------
    rail_lines = []
    for wid, (nds, t) in osm.ways.items():
        if t.get('railway') == 'rail':
            ln = osm.way_line(wid)
            if ln is not None and ln.intersects(BBR):
                inter = ln.intersection(BBR)
                if inter.geom_type == 'LineString':
                    rail_lines.append(inter)
                elif inter.geom_type == 'MultiLineString':
                    rail_lines.extend(list(inter.geoms))
    if rail_lines:
        rail_ballast = clean(unary_union([rl.buffer(1.3, cap_style='flat', quad_segs=1) for rl in rail_lines]))
        ballast_gnd = clean(rail_ballast.difference(road_ground).difference(water))
        ballast_rd = clean(rail_ballast.intersection(road_ground))
        ballast_col = rgba8((0x6b, 0x62, 0x58))
        rail_col = rgba8((0x52, 0x56, 0x5e))
        sleeper_col = rgba8((0x54, 0x43, 0x34))
        for k, piece in tiles_of(ballast_gnd).items():
            mb(ground_mb, k).add_tris(triangulate(piece), H_GROUND + 0.02, ballast_col)
        for k, piece in tiles_of(ballast_rd).items():
            mb(ground_mb, k).add_tris(triangulate(piece), H_ROAD + 0.015, ballast_col)
        # 2 thanh ray khổ 1,0 m (±0,50 m) + tà vẹt ngoài mặt đường
        steel_polys = []
        sleepers = []
        road_chk = prep(road_ground.buffer(0.2))
        for rl in rail_lines:
            rl_s = rl.simplify(0.15)
            for off in (-0.50, 0.50):
                oc = rl_s.offset_curve(off)
                if not oc.is_empty and oc.geom_type == 'LineString':
                    steel_polys.append(oc.buffer(0.06, cap_style='flat', quad_segs=1))
            for s_ in np.arange(0.5, rl_s.length, 1.0):
                p = rl_s.interpolate(s_)
                if road_chk.contains(p):
                    continue
                p2 = rl_s.interpolate(min(rl_s.length, s_ + 0.5))
                dx, dy = p2.x - p.x, p2.y - p.y
                L_ = math.hypot(dx, dy)
                if L_ < 0.05:
                    continue
                nx_, ny_ = -dy / L_, dx / L_
                sleepers.append(LineString([(p.x - nx_ * 0.9, p.y - ny_ * 0.9), (p.x + nx_ * 0.9, p.y + ny_ * 0.9)]).buffer(0.11, cap_style='flat', quad_segs=1))
        if steel_polys:
            st_all = clean(unary_union(steel_polys).difference(water))
            for k, piece in tiles_of(st_all.difference(road_ground)).items():
                mb(ground_mb, k).add_tris(triangulate(piece), H_GROUND + 0.05, rail_col)
            for k, piece in tiles_of(st_all.intersection(road_ground)).items():
                mb(ground_mb, k).add_tris(triangulate(piece), H_ROAD + 0.025, rail_col)
        if sleepers:
            sl_all = clean(unary_union(sleepers).difference(water).difference(road_ground))
            for k, piece in tiles_of(sl_all).items():
                mb(ground_mb, k).add_tris(triangulate(piece), H_GROUND + 0.032, sleeper_col)
        log(f'Đường sắt (khổ 1.000 mm): {len(rail_lines)} đoạn, {sum(rl.length for rl in rail_lines):.0f} m')

    # ---------------- cầu cao ----------------
    deck_col = rgba8(COL['deck'])
    no_pier = prep(unary_union([road_ground.buffer(0.6, quad_segs=1)] + [rl.buffer(2.6, quad_segs=1) for rl in rail_lines]))
    pw_rgba = (*rgba8((0xe8, 0xe8, 0xe2))[:3], 255)
    py_rgba = (*rgba8((0xe0, 0xb4, 0x2e))[:3], 255)
    for br in bridges:
        k = tile_key(*((br['a'] + br['b']) / 2))
        by_list, bw_list = [], []
        paint_all(br['roads'], by_list, bw_list)
        br_inner = br['way'].buffer(-0.2)
        split = (lambda g: tiles_of(g).items()) if br['net'] else (lambda g: [(k, g)])
        br_py = clean(unary_union(by_list).intersection(br_inner)) if by_list else Polygon()
        br_pw = clean(unary_union(bw_list).intersection(br_inner).difference(br_py)) if bw_list else Polygon()
        br_asph = clean(br['fp'].difference(br_py).difference(br_pw))
        for g_part, rgba in ((br_asph, (0, 0, 0, 0)), (br_pw, pw_rgba), (br_py, py_rgba)):
            if g_part.is_empty:
                continue
            for k_, piece in split(g_part):
                Tp = triangulate(segmentize(piece, 3.0))
                if len(Tp):
                    mb(road_mb, k_).add_tris(Tp, bridge_h(br, Tp.reshape(-1, 2)).reshape(-1, 3), rgba)
        # mặt dưới dầm (nhìn từ dưới lên)
        for k_, piece in split(br['fp']):
            T = triangulate(segmentize(piece, 3.0))
            if len(T):
                Tb = T[:, [0, 2, 1], :]
                mb(ground_mb, k_).add_tris(Tb, bridge_h(br, Tb.reshape(-1, 2)).reshape(-1, 3) - 1.3, deck_col)
        # lề bộ hành hai bên + dải giữa cao 0,15 m
        if br['walk'] > 0:
            rz = clean(br['fp'].difference(br['way']), 0.02)
            rz = unary_union([p for p in polys(rz) if p.area > 3])
            T = triangulate(segmentize(rz, 3.0))
            mb(ground_mb, k).add_tris(T, bridge_h(br, T.reshape(-1, 2)).reshape(-1, 3) + H_GROUND, rgba8(COL['sidewalk']))
            Aw, Bw = split_long(*ring_edges(rz), 3.0)
            ha, hb = bridge_h(br, Aw), bridge_h(br, Bw)
            mb(ground_mb, k).add_quads(Aw, Bw, ha, ha + H_GROUND, hb, hb + H_GROUND, curb_col)
        # lan can + thành dầm
        A, B = ring_edges(br['fp'])
        A, B = split_long(A, B, 3.0)
        u = (br['b'] - br['a']) / br['L']
        sA = ((A - br['a']) * u).sum(1)
        sB = ((B - br['a']) * u).sum(1)
        endcap = np.maximum(bridge_h(br, A), bridge_h(br, B)) < 0.04 if br['net'] else (np.minimum(np.minimum(sA, sB), np.minimum(br['L'] - sA, br['L'] - sB)) < 0.6) & (np.abs(sA - sB) < 0.3)
        # cạnh nối với mặt đường dưới đất (đầu cầu) → không có lan can/thành dầm chắn ngang
        dd = B - A
        nn_ = np.c_[dd[:, 1], -dd[:, 0]] / np.maximum(np.hypot(*dd.T), 1e-9)[:, None]
        Mo = (A + B) / 2 + nn_ * 0.15
        endcap |= np.array([road_p.contains(Point(m)) for m in Mo]) & (np.minimum(bridge_h(br, A), bridge_h(br, B)) < (0.22 if br['net'] else 0.5))
        hA = bridge_h(br, A)
        hB = bridge_h(br, B)
        d = B - A
        nr = np.c_[d[:, 1], -d[:, 0]] / np.hypot(*d.T)[:, None]
        for i in np.nonzero(~endcap)[0]:
            low = min(hA[i], hB[i]) < 1.5
            bot_a = H_BANK if low else hA[i] - 1.3
            bot_b = H_BANK if low else hB[i] - 1.3
            if br['net']:
                k = tile_key(*((A[i] + B[i]) / 2))
            mb(road_mb, k)  # đảm bảo ô tồn tại
            mb(ground_mb, k).add_quads(A[i:i + 1], B[i:i + 1], bot_a, hA[i], bot_b, hB[i], deck_col)
            a2, b2 = A[i] - nr[i] * 0.3, B[i] - nr[i] * 0.3
            mb(ground_mb, k).add_quads(A[i:i + 1], B[i:i + 1], hA[i], hA[i] + 1.0, hB[i], hB[i] + 1.0, deck_col)
            mb(ground_mb, k).add_quads(b2[None], a2[None], hB[i], hB[i] + 1.0, hA[i], hA[i] + 1.0, deck_col)
            mb(ground_mb, k).add_raw([[a2[0], a2[1], hA[i] + 1.0], [B[i][0], B[i][1], hB[i] + 1.0], [A[i][0], A[i][1], hA[i] + 1.0],
                                      [a2[0], a2[1], hA[i] + 1.0], [b2[0], b2[1], hB[i] + 1.0], [B[i][0], B[i][1], hB[i] + 1.0]], [deck_col] * 6)
        # trụ cầu mỗi 32 m: né lòng đường và đường ray bên dưới (dịch dọc cầu, không được thì bỏ)
        axes = []
        if br['net']:
            for r in br['roads']:
                axes.append((r.line, max(1.6, r.width / 2 - 1.2)))
        else:
            axes.append((LineString([br['a'], br['b']]), None))
        for ax, hw0 in axes:
            n_p = max(1, int(ax.length // 32))
            for j in range(1, n_p + 1):
                for dj in (0, 4, -4, 8, -8, 12, -12):
                    s = j * ax.length / (n_p + 1) + dj
                    if not 1 < s < ax.length - 1:
                        continue
                    c, c2 = np.array(ax.interpolate(s).coords[0]), np.array(ax.interpolate(s + 0.5).coords[0])
                    u = (c2 - c) / 0.5
                    hc = float(bridge_h(br, c[None])[0])
                    if hc < 2.5:
                        continue
                    nn = np.array([-u[1], u[0]])
                    hw_ = hw0 or max(3.0, 0.5 * min(30, br['fp'].intersection(LineString([c - nn * 40, c + nn * 40])).length) - 1.0)
                    corners = [c - u * 0.8 - nn * hw_, c + u * 0.8 - nn * hw_, c + u * 0.8 + nn * hw_, c - u * 0.8 + nn * hw_]
                    if no_pier.intersects(Polygon(corners)):
                        continue
                    k_ = tile_key(*c)
                    for q in range(4):
                        a_, b_ = corners[q], corners[(q + 1) % 4]
                        mb(ground_mb, k_).add_quads(np.array([a_]), np.array([b_]), H_BANK - 1, hc - 1.3, H_BANK - 1, hc - 1.3, deck_col)
                    break
        if br['net']:
            k = tile_key(*((br['a'] + br['b']) / 2))
        br['tile'] = k

    # ---------------- khối nhà ----------------
    def extrude(buf, g, h, wall, roof):
        T = triangulate(g)
        buf.add_tris(T, h, roof)
        A, B = ring_edges(g)
        # mặt tường hướng ra ngoài = bên phải của cạnh CCW
        buf.add_quads(A, B, H_GROUND, h, H_GROUND, h, wall)

    n_osm_tris = 0
    for b in osm_blds:
        c = b['g'].representative_point()
        k = tile_key(c.x, c.y)
        h = b['h']
        wall = rgba8(OSM_WALL)
        extrude(mb(bld_mb, k), b['g'], h, wall, rgba8(ROOF))
    # nhà ống phát sinh: KHÔNG đưa vào GLB (53 nghìn khối hộp sẽ nặng ~10 MB) mà ghi gọn 20 byte/căn vào
    # assets/data/nt_gen_houses.bin; world dựng lưới lúc nạp (city_nt.js). Mỗi căn có chỉ số riêng để sau này thay dần.
    import struct
    gen_bin = bytearray(b'NTGH') + struct.pack('<HI', 1, len(gen))
    for gh in gen:
        o_, u_ = gh['o'], gh['u']
        # toạ độ game: X = x, Z = -bắc; hướng mặt tiền u (đơn vị) → (ux, -uy); chiều sâu theo pháp tuyến trái n = (-uy, ux)
        gen_bin += struct.pack('<ffffHHHBB', float(o_[0]), float(-o_[1]), float(u_[0]), float(-u_[1]),
                               int(round(gh['w'] * 100)), int(round(gh['d'] * 100)), int(round(gh['h'] * 100)),
                               WALL_PALETTE.index(gh['col']), int(gh['lv']))

    # ---------------- nước (biển + sông hồ) ----------------
    big = box(-30000, -30000, 30000, 30000)
    # ngoài khung + vành: đất liền theo DEM Copernicus (data/dem_land.json.gz, tạo bằng dem_land.py) làm nền phẳng thấp
    # (-0,3 m) dưới địa hình xa nt_vista (chỗ vista bị khuyết không lộ nước biển); còn lại là biển
    far_land = Polygon()
    dem_path = os.path.join(HERE, 'data', 'dem_land.json.gz')
    if os.path.exists(dem_path):
        import gzip
        with gzip.open(dem_path, 'rt', encoding='utf-8') as f:
            far_land = clean(shapely.geometry.shape(json.load(f)['geometry']).intersection(big).difference(BBR), 5.0)
    sea_out = big.difference(land_r).difference(far_land)
    water_all = clean(unary_union([sea_out, water]), 0.5)
    wmb = MeshBuf()
    T = triangulate(segmentize(water_all, 1500.0))
    wmb.add_tris(T, 0.0, (255, 255, 255, 255))
    fmb = MeshBuf()
    T = triangulate(segmentize(far_land, 1500.0))
    fmb.add_tris(T, H_FAR - H_WATER, rgba8(COL['outer']))

    # ---------------- ghi file ----------------
    os.makedirs(os.path.join(args.out, 'assets', 'models'), exist_ok=True)
    os.makedirs(os.path.join(args.out, 'assets', 'data'), exist_ok=True)
    for f in os.listdir(os.path.join(args.out, 'assets', 'models')):
        if f.startswith('nt_city_') and f.endswith('.glb'):
            os.remove(os.path.join(args.out, 'assets', 'models', f))
    stats = {'tiles': 0, 'tris': 0, 'bytes': 0, 'tris_by': {}}
    tile_list = []
    keys = sorted(set(road_mb) | set(ground_mb) | set(bld_mb) | set(gen_mb))
    for k in keys:
        glb = GLB()
        for name, d, mat in (('NT_Road', road_mb, 'NT_Road'), ('NT_Ground', ground_mb, 'NT_Ground'), ('NT_Bld', bld_mb, 'NT_Building'), ('NT_Gen', gen_mb, 'NT_Building')):
            if k in d and not d[k].empty():
                pos, idx, col = d[k].build()
                glb.add_mesh(name, pos, idx, col, material=mat)
                stats['tris'] += len(idx)
                stats['tris_by'][name] = stats['tris_by'].get(name, 0) + len(idx)
        cx = bx0 + (k[0] + 0.5) * TILE
        cy = by0 + (k[1] + 0.5) * TILE
        fn = f'nt_city_{k[0]:02d}_{k[1]:02d}.glb'
        nbytes = glb.save(os.path.join(args.out, 'assets', 'models', fn), extras={'tile': list(k), 'center': [cx, -cy]})
        stats['bytes'] += nbytes
        stats['tiles'] += 1
        tile_list.append({'file': fn, 'x': round(cx, 1), 'z': round(-cy, 1)})
    glb = GLB()
    pos, idx, col = wmb.build()
    # nước: toạ độ cục bộ (x, bắc, 0) — world.js xoay -90° quanh X như PlaneGeometry cũ
    posw = np.c_[pos[:, 0], -pos[:, 2], pos[:, 1]].astype(np.float32)
    glb.add_mesh('NT_Water', posw, idx, None, material='NT_Water')
    if not fmb.empty():
        pos, idx2, col2 = fmb.build()
        glb.add_mesh('NT_FarLand', np.c_[pos[:, 0], -pos[:, 2], pos[:, 1]].astype(np.float32), idx2, col2, material='NT_Ground')
    stats['bytes'] += glb.save(os.path.join(args.out, 'assets', 'models', 'nt_city_water.glb'))
    stats['water_tris'] = len(idx)
    log(f"GLB: {stats['tiles']} ô, {stats['tris']:,} tam giác {stats['tris_by']}, {stats['bytes'] / 1e6:.2f} MB")

    # ---------------- JSON: cây, đèn, mốc ----------------
    def gp(x, y, nd=1):
        return [round(float(x), nd), round(float(-y), nd)]

    trees, palms = [], []
    obst = polys(road_ground) + [b['g'] for b in osm_blds] + [g_['g'] for g_ in gen] + polys(water) + polys(sea_r) + [tth.buffer(16)] + ([ga_nt.buffer(10)] if ga_nt else [])
    otree = shapely.STRtree(obst)
    junction_p = prep(junction.buffer(3.0))
    BB_p = prep(BB)

    def free_mask(P, dist=1.0):
        """True nếu điểm nằm trong khung, cách mọi vật cản (đường, nhà, nước) ≥ dist."""
        P = np.asarray(P, float).reshape(-1, 2)
        if len(P) == 0:
            return np.zeros(0, bool)
        pts = shapely.points(P[:, 0], P[:, 1])
        hit = otree.query(pts, predicate='dwithin', distance=dist)
        ok = np.ones(len(P), bool)
        ok[hit[0]] = False
        ok &= shapely.contains_xy(BB, P[:, 0], P[:, 1])
        return ok

    cand = []
    for nid, (la, lo, t) in osm.nodes.items():
        if t.get('natural') == 'tree':
            cand.append(osm.xy[nid])
    for wid, (nds, t) in osm.ways.items():
        if t.get('natural') == 'tree_row':
            ln = osm.way_line(wid)
            if ln is not None:
                for s_ in np.arange(2.0, ln.length, 8.0):
                    p = ln.interpolate(s_)
                    cand.append((p.x, p.y))
    cand = np.array(cand)
    for (x, y) in cand[free_mask(cand)]:
        trees.append(gp(x, y) + [round(rnd.uniform(0.85, 1.2), 2)])
    n_osm_trees = len(trees)
    # hàng dừa phía biển của Trần Phú & Phạm Văn Đồng
    tp_east = [r for r in plain if norm_road_name(r.name) in ('trần phú', 'phạm văn đồng')]
    tp_lines = unary_union([r.line for r in tp_east])
    pc = []
    for r in tp_east:
        ln = r.line
        if ln.length < 10:
            continue
        for s_ in np.arange(4.0, ln.length, 11.0):
            p = ln.interpolate(s_)
            p2 = ln.interpolate(min(ln.length, s_ + 1.0))
            dx, dy = p2.x - p.x, p2.y - p.y
            nrm_ = math.hypot(dx, dy) or 1
            ex, ey = dy / nrm_, -dx / nrm_
            if ex < 0:
                ex, ey = -ex, -ey
            if tp_lines.distance(Point(p.x + ex * (r.width / 2 + 9), p.y + ey * (r.width / 2 + 9))) < 5:
                continue
            pc.append((p.x + ex * (r.width / 2 + 2.2), p.y + ey * (r.width / 2 + 2.2)))
    pc = np.array(pc).reshape(-1, 2)
    if len(pc):
        ok = free_mask(pc, 0.8) & ~shapely.contains_xy(junction, pc[:, 0], pc[:, 1])
        for (x, y) in pc[ok]:
            palms.append(gp(x, y) + [round(rnd.uniform(0.9, 1.15), 2)])
    # cây vỉa hè thưa trên đường chính
    sc = []
    for r in plain:
        if r.hw not in ('primary', 'secondary', 'tertiary') or r.name == 'Trần Phú' or r.line.length < 20 or r.sidewalk <= 0:
            continue
        for s_ in np.arange(rnd.uniform(4, 12), r.line.length, 18.0):
            p = r.line.interpolate(s_)
            p2 = r.line.interpolate(min(r.line.length, s_ + 1.0))
            dx, dy = p2.x - p.x, p2.y - p.y
            nrm_ = math.hypot(dx, dy) or 1
            for sg in (-1, 1):
                if rnd.random() < 0.8:
                    off = r.width / 2 + min(r.sidewalk, 3.0) * 0.55
                    sc.append((p.x - dy / nrm_ * off * sg, p.y + dx / nrm_ * off * sg))
    sc = np.array(sc).reshape(-1, 2)
    if len(sc):
        ok = free_mask(sc, 0.6) & ~shapely.contains_xy(junction.buffer(4), sc[:, 0], sc[:, 1])
        for (x, y) in sc[ok]:
            trees.append(gp(x, y) + [round(rnd.uniform(0.75, 1.15), 2)])
    # cây trong công viên / rừng (mật độ thấp, có giới hạn) — danh sách riêng (không đổ bóng để nhẹ)
    trees_park = []
    for g, per, cap in ((green, 180.0, 3500), (wood, 90.0, 6000)):
        n = min(cap, int(g.area / per))
        if n <= 0:
            continue
        b_ = g.bounds
        rs = np.random.default_rng(SEED + int(per))
        P = np.c_[rs.uniform(b_[0], b_[2], n * 6), rs.uniform(b_[1], b_[3], n * 6)]
        P = P[shapely.contains_xy(g, P[:, 0], P[:, 1])]
        P = P[free_mask(P, 1.5)][:n]
        for (x, y) in P:
            trees_park.append(gp(x, y) + [round(float(rs.uniform(0.8, 1.3)), 2)])
    log('Cây:', len(trees), f'cây đường phố ({n_osm_trees} từ OSM),', len(trees_park), 'cây công viên/rừng,', len(palms), 'dừa')

    # đèn tín hiệu (OSM) + cột đèn đường (phát sinh mỗi 32 m trên đường chính)
    signals = []
    by_node = {}
    for r in ground_roads:
        for i, nid in enumerate(r.nodes):
            by_node.setdefault(nid, []).append((r, i))
    for nid, (la, lo, t) in osm.nodes.items():
        if t.get('highway') == 'traffic_signals' and nid in osm.xy:
            x, y = osm.xy[nid]
            if not BB.contains(Point(x, y)):
                continue
            rr = by_node.get(nid)
            yaw = 0.0
            wd = 8.0
            if rr:
                r, i = rr[0]
                c = r.line.coords
                j = min(i + 1, len(c) - 1)
                i0 = j - 1
                dx, dy = c[j][0] - c[i0][0], c[j][1] - c[i0][1]
                if r.tags.get('oneway') == '-1':
                    dx, dy = -dx, -dy
                yaw = math.atan2(-dx, dy)  # hướng đường → yaw game
                wd = r.width
            signals.append(gp(x, y) + [round(yaw, 3), round(wd, 1)])
    lamps = []
    water_p = prep(water.buffer(0.4))
    tth_p = prep(tth.buffer(15.0))
    for r in plain:
        if r.hw not in ('primary', 'secondary', 'trunk') or r.line.length < 30:
            continue
        rev = r.tags.get('oneway') == '-1'
        for s in np.arange(10.0, r.line.length, 32.0):
            p = r.line.interpolate(s)
            p2 = r.line.interpolate(min(r.line.length, s + 1.0))
            dx, dy = p2.x - p.x, p2.y - p.y
            if rev:
                dx, dy = -dx, -dy
            nrm_ = math.hypot(dx, dy) or 1
            sides = (1,) if r.oneway else (-1, 1)
            for sg in sides:
                off = (r.width / 2 + 0.6) * sg
                q = Point(p.x + dy / nrm_ * off, p.y - dx / nrm_ * off)  # sg=+1 → bên phải hướng đi
                if BB_p.contains(q) and not junction_p.contains(q) and not road_p.contains(q) and not water_p.contains(q) and not tth_p.contains(q):
                    # yaw: tay đèn chĩa vào lòng đường (0 = hướng -Z, dương = quay sang tây)
                    lamps.append(gp(q.x, q.y) + [round(math.atan2(dy * sg, dx * sg), 3)])
    # Đèn đường trên 4 cầu cao (kèm toạ độ Y theo cao độ mặt cầu)
    for br in bridges:
        if br['net']:
            for r in br['roads']:
                for s in np.arange(16.0, r.line.length - 10.0, 34.0):
                    p, p2 = r.line.interpolate(s), r.line.interpolate(s + 1.0)
                    dx, dy = p2.x - p.x, p2.y - p.y
                    hc = float(bridge_h(br, np.array([[p.x, p.y]]))[0])
                    for sg in ((1,) if r.oneway else (-1, 1)):
                        off = (r.width / 2 - 0.55 + br['walk']) * sg
                        q = Point(p.x + dy * off, p.y - dx * off)
                        if br['way'].buffer(-0.9).contains(q):
                            continue  # rơi vào lòng nhánh nhập
                        lamps.append(gp(q.x, q.y) + [round(math.atan2(dy * sg, dx * sg), 3), round(hc + (H_GROUND if br['walk'] else 0), 2)])
            continue
        u = (br['b'] - br['a']) / br['L']
        nn = np.array([-u[1], u[0]])
        hw_b = 0.5 * min(28, br['fp'].intersection(LineString([(br['a'] + br['b']) / 2 - nn * 25, (br['a'] + br['b']) / 2 + nn * 25])).length) - 0.55
        hw_b = max(4.0, hw_b)
        for s in np.arange(22.0, br['L'] - 18.0, 34.0):
            c = br['a'] + u * s
            hc = float(bridge_h(br, c[None])[0])
            for sg in (-1, 1):
                q = c + nn * (hw_b * sg)
                lamps.append(gp(q[0], q[1]) + [round(math.atan2(-u[1] * sg, -u[0] * sg), 3), round(hc + (H_GROUND if br['walk'] else 0), 2)])
    # Trạm xe buýt (OSM highway=bus_stop)
    bus_stops = []
    if street_tree is not None:
        for nid, (la, lo, t) in osm.nodes.items():
            if t.get('highway') != 'bus_stop' or nid not in osm.xy:
                continue
            bx_, by_ = osm.xy[nid]
            pt = Point(bx_, by_)
            if not BB.contains(pt):
                continue
            r = streets[int(street_tree.nearest(pt))]
            if r.line.distance(pt) > r.width / 2 + 12:
                continue
            s_ = r.line.project(pt)
            p0 = r.line.interpolate(max(0.0, s_ - 1.0))
            p1 = r.line.interpolate(min(r.line.length, s_ + 1.0))
            dx, dy = p1.x - p0.x, p1.y - p0.y
            L_ = math.hypot(dx, dy) or 1
            if r.tags.get('oneway') == '-1':
                dx, dy = -dx, -dy
            pc = r.line.interpolate(s_)
            # đặt lên vỉa hè phía gần bus_stop node nhất
            rn_x, rn_y = dy / L_, -dx / L_
            side = 1 if (bx_ - pc.x) * rn_x + (by_ - pc.y) * rn_y >= 0 else -1
            off = r.width / 2 + 1.35
            sx_, sy_ = pc.x + rn_x * off * side, pc.y + rn_y * off * side
            yaw = math.atan2(-dx, dy) if side == 1 else math.atan2(dx, -dy)
            bus_stops.append(gp(sx_, sy_) + [round(yaw, 3)])
    log('Đèn tín hiệu:', len(signals), '— cột đèn đường:', len(lamps), '— trạm xe buýt:', len(bus_stops))

    # mốc công trình (để làm chi tiết từng công trình ở bước sau)
    def landmark(key, name, g, extra=None):
        if g is None or g.is_empty:
            return None
        c = g.centroid
        fpts = [gp(x, y, 2) for x, y in (g.exterior.coords if isinstance(g, Polygon) else g.convex_hull.exterior.coords)]
        d = {'key': key, 'name': name, 'x': round(c.x, 2), 'z': round(-c.y, 2), 'area': round(g.area, 1), 'footprint': fpts}
        if extra:
            d.update(extra)
        return d

    marks = []
    want = {
        232454020: ('tram_huong', 'Tháp Trầm Hương'), 232454003: ('quang_truong_2_4', 'Quảng trường 2/4'),
        232457135: ('ga_nhatrang', 'Ga Nha Trang'),
        162818208: ('nha_tho_chinh_toa', 'Nhà thờ Chính tòa Nha Trang (Nhà thờ Núi)'), 196896036: ('chua_long_son', 'Chùa Long Sơn'),
        146780347: ('thap_po_nagar', 'Tháp Po Nagar'), 1423622839: ('cau_tran_phu', 'Cầu Trần Phú'),
        406136497: ('cong_vien_phu_dong', 'Công viên Phù Đổng'),
    }
    for wid, (key, nm) in want.items():
        g = osm.way_poly(wid)
        if g is not None:
            t = osm.ways[wid][1]
            m = landmark(key, nm, g, {'osm_way': wid, 'height': fnum(t.get('height')), 'levels': fnum(t.get('building:levels')),
                                      'in_bbox': bool(BB.contains(g.centroid))})
            if m:
                marks.append(m)
    cho_dam = osm.rel_multipolygon(21159862)
    if cho_dam is not None:
        marks.append(landmark('cho_dam', 'Chợ Đầm', polys(cho_dam)[0], {'osm_relation': 21159862}))
    for br in bridges:
        marks.append({'key': 'bridge_' + str(len(marks)), 'name': br['name'], 'x': round(float((br['a'][0] + br['b'][0]) / 2), 1),
                      'z': round(float(-(br['a'][1] + br['b'][1]) / 2), 1), 'length': round(br['L'], 1), 'deck_height_est': br['hmax']})

    # tên đường (đường chính), toạ độ rút gọn 2 m
    names = {}
    for r in plain:
        if r.hw in MAJOR and r.name:
            c = [gp(x, y) for x, y in r.line.simplify(2.0).coords]
            names.setdefault(r.name, []).append(c)

    # điểm xuất phát: Trần Phú, chiều đi lên phía bắc (lòng phía biển), làn phải, ~70 m phía nam tâm tháp
    spawn = None
    best = None
    probe = LineString([(-400, -70), (400, -70)])
    for r in tp_east:
        if not r.oneway:
            continue
        c = np.asarray(r.line.coords)
        if c[-1][1] - c[0][1] <= 0:
            continue  # chỉ lòng đi lên phía bắc
        ip = r.line.intersection(probe)
        if ip.is_empty or ip.geom_type != 'Point':
            continue
        if best is None or abs(ip.x) < abs(best[1].x):
            best = (r, ip)
    if best:
        r, ip = best
        s = r.line.project(ip)
        p2 = r.line.interpolate(s + 1.0)
        dx, dy = p2.x - ip.x, p2.y - ip.y
        n_ = math.hypot(dx, dy)
        dx, dy = dx / n_, dy / n_
        lanes = int(r.lanes) if r.lanes else 2
        off = r.width / 2 - r.width / (2 * lanes)  # tâm làn phải
        sx, sy = ip.x + dy * off, ip.y - dx * off
        yaw = math.degrees(math.atan2(-dx, dy))   # yaw game: 0 = hướng -Z (bắc), dương = quay sang tây
        spawn = {'x': round(sx, 2), 'y': 0.65, 'z': round(-sy, 2), 'yaw': round(yaw, 1), 'road': r.name, 'osm_way': r.wid,
                 'lane': 'phải (chiều đi lên phía bắc)'}
    log('Điểm xuất phát:', spawn)

    # tuyến kiểm thử: tim lòng Trần Phú chiều đi lên phía bắc, nối các way một chiều cùng tên theo nút chung,
    # từ ~100 m phía nam điểm xuất phát đi tiếp tới khi hết đường (≥ 2 km)
    route, route_info = [], {}
    if best:
        nb = [r for r in roads if r.name in ('Trần Phú', 'Cầu Trần Phú') and r.oneway and r.tags.get('oneway') != '-1']
        by_start = {}
        for r in nb:
            by_start.setdefault(r.nodes[0], []).append(r)
        r0 = best[0]
        # lùi về phía nam: tìm way kết thúc tại nút đầu của r0 (tối đa 3 bước)
        chain = [r0]
        by_end = {}
        for r in nb:
            by_end.setdefault(r.nodes[-1], []).append(r)
        for _ in range(3):
            prv = by_end.get(chain[0].nodes[0])
            if not prv:
                break
            chain.insert(0, prv[0])
        seen = {r.wid for r in chain}
        while True:
            nxt = [r for r in by_start.get(chain[-1].nodes[-1], []) if r.wid not in seen]
            if not nxt:
                break
            # chọn way đi thẳng nhất
            c_ = np.asarray(chain[-1].line.coords)
            d0 = c_[-1] - c_[-2]
            def ang(r):
                c2 = np.asarray(r.line.coords)
                d1 = c2[1] - c2[0]
                return abs(math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0 @ d1))
            nx_ = min(nxt, key=ang)
            chain.append(nx_)
            seen.add(nx_.wid)
        coords = []
        for r in chain:
            c_ = list(r.line.coords)
            coords += c_ if not coords else c_[1:]
        main_l = LineString(coords)
        sp = Point(best[1].x, best[1].y)
        s0 = main_l.project(sp)
        s_start = max(0, s0 - 100)
        for s_ in np.arange(s_start, main_l.length, 5.0):
            p = main_l.interpolate(s_)
            route.append(gp(p.x, p.y, 2))
        bl = [br for br in bridges if br['name'] == 'Cầu Trần Phú']
        s_bridge = None
        if bl:
            s_bridge = float(min(main_l.project(Point(*bl[0]['a'])), main_l.project(Point(*bl[0]['b']))) - s_start)
        route_info = {'bridge_start_m': round(s_bridge, 1) if s_bridge is not None else None, 'width': best[0].width, 'lanes': int(best[0].lanes or 2), 'start_index': int((s0 - s_start) // 5),
                      'length_m': round(main_l.length - s_start, 1), 'ways': [r.wid for r in chain]}
        log('Tuyến Trần Phú chiều bắc:', round(main_l.length - s0), 'm phía trước điểm xuất phát,', len(chain), 'way')

    # khoảng cách từ tim lòng phía biển tới giữa dải phân cách (bên trái) và bề rộng dải, theo từng điểm của route (0 = không có dải)
    route_median = []
    med_l = polys(median)
    mt_ = shapely.STRtree(med_l) if med_l else None
    for i, (x, z) in enumerate(route):
        j = min(i + 1, len(route) - 1)
        i0 = j - 1
        d_ = np.array([route[j][0] - route[i0][0], -(route[j][1] - route[i0][1])])
        d_ /= np.hypot(*d_) + 1e-9
        ray = LineString([(x, -z), (x - d_[1] * 14, -z + d_[0] * 14)])
        best_m = [0, 0]
        for q in (mt_.query(ray, predicate='intersects') if mt_ else []):
            I = ray.intersection(med_l[int(q)])
            if I.length > best_m[1]:
                best_m = [round(I.centroid.distance(Point(x, -z)), 2), round(I.length, 2)]
        route_median.append(best_m)

    # tuyến kiểm thử có rẽ: từ điểm xuất phát tới Nhà thờ Chính tòa theo đường ngắn nhất (tôn trọng một chiều),
    # bám làn phải (đường 2 chiều lệch phải 1/4 bề rộng)
    route_turns = []
    try:
        import heapq
        adj = {}
        for r in plain:
            if r.alley or r.hw in ('service', 'track'):
                continue
            n = [x for x in r.nodes if x in osm.xy]
            rev = r.tags.get('oneway') == '-1'
            for a_, b_ in zip(n[:-1], n[1:]):
                if rev:
                    a_, b_ = b_, a_
                L_ = math.dist(osm.xy[a_], osm.xy[b_])
                adj.setdefault(a_, []).append((b_, L_, r))
                if not r.oneway:
                    adj.setdefault(b_, []).append((a_, L_, r))
        if best:
            r0 = best[0]
            n0 = [x for x in r0.nodes if x in osm.xy]
            s_sp = r0.line.project(best[1])
            start = next((x for x in n0 if r0.line.project(Point(osm.xy[x])) > s_sp + 5), n0[-1])
            cat = osm.way_poly(162818208).centroid
            goal = min(adj.keys(), key=lambda x: math.dist(osm.xy[x], (cat.x, cat.y)))
            dist_ = {start: 0.0}
            prev = {}
            pq = [(0.0, start)]
            while pq:
                dcur, u_ = heapq.heappop(pq)
                if u_ == goal:
                    break
                if dcur > dist_.get(u_, 1e18):
                    continue
                for v_, L_, rr in adj.get(u_, ()):
                    nd = dcur + L_
                    if nd < dist_.get(v_, 1e18):
                        dist_[v_] = nd
                        prev[v_] = (u_, rr)
                        heapq.heappush(pq, (nd, v_))
            if goal in prev:
                path = [goal]
                while path[-1] != start:
                    path.append(prev[path[-1]][0])
                path.reverse()
                pts = [np.array((best[1].x, best[1].y))]
                for a_, b_ in zip(path[:-1], path[1:]):
                    rr = prev[b_][1]
                    A_, B_ = np.array(osm.xy[a_]), np.array(osm.xy[b_])
                    d_ = B_ - A_
                    Ln = np.hypot(*d_)
                    if Ln < 0.01:
                        continue
                    rn = np.array([d_[1], -d_[0]]) / Ln
                    off = 0.0 if rr.oneway else rr.width / 4
                    pts.append(A_ + rn * off)
                    pts.append(B_ + rn * off)
                line = LineString(pts).simplify(0.3)
                for s_ in np.arange(0, line.length, 4.0):
                    p_ = line.interpolate(s_)
                    route_turns.append(gp(p_.x, p_.y, 2))
                log('Tuyến có rẽ (tới Nhà thờ Chính tòa):', round(line.length), 'm,', len(path), 'nút')
    except Exception as e:  # không bắt buộc
        log('Không tạo được tuyến có rẽ:', e)

    meta = {
        'version': 1,
        'attribution': '© OpenStreetMap contributors (ODbL 1.0) — https://www.openstreetmap.org/copyright',
        'origin': {'lat': round(osm.lat0, 8), 'lon': round(osm.lon0, 8), 'note': 'tâm Tháp Trầm Hương (OSM way 232454020); X đông, Z nam, Y lên, mét'},
        'projection': 'Transverse Mercator k=1 tại gốc (WGS84)',
        'bbox': {'x0': round(x0, 1), 'x1': round(x1, 1), 'z0': round(-y1, 1), 'z1': round(-y0, 1), 'ring': RING},
        'heights': {'road': H_ROAD, 'ground': H_GROUND, 'water': H_WATER, 'bank': H_BANK, 'far_land': H_FAR},
        'tiles': tile_list, 'tile_size': TILE,
        'spawn': spawn, 'route_tran_phu_north': route, 'route_info': route_info, 'route_median': route_median, 'route_turns': route_turns,
        'trees': trees, 'trees_park': trees_park, 'palms': palms, 'signals': signals, 'lamps': lamps, 'bus_stops': bus_stops,
        'landmarks': marks, 'road_names': names,
        'bridges': [{'name': br['name'], 'a': gp(*br['a']), 'b': gp(*br['b']), 'length': round(br['L'], 1), 'hmax': br['hmax'], 'tile': list(br['tile']),
                     **({'lines': [[gp(x, y) for x, y in r.line.simplify(1.0).coords] for r in br['roads']]} if br['net'] else {})} for br in bridges],
        'stats': {
            'osm_buildings': len(osm_blds), 'osm_buildings_with_height': sum(1 for b in osm_blds if b['src'] != 'default'),
            'generated_houses': len(gen), 'road_km': round(sum(r.line.intersection(BB).length for r in roads) / 1000, 1),
            'road_area_ha': round(road_ground.area / 1e4, 1), 'tris': stats['tris'], 'tris_by': stats['tris_by'],
            'glb_bytes': stats['bytes'], 'tiles': stats['tiles'],
        },
        'generated_note': 'NT_Bld = nhà thật từ OSM (đùn theo height/levels hoặc mặc định); NT_Gen = nhà ống phát sinh (hạt giống cố định) để lấp chỗ OSM chưa vẽ — sẽ thay dần.',
    }
    with open(os.path.join(args.out, 'assets', 'data', 'nt_gen_houses.bin'), 'wb') as f:
        f.write(gen_bin)
    meta['gen_houses'] = {'file': 'nt_gen_houses.bin', 'count': len(gen), 'record_bytes': 24,
                          'format': 'magic NTGH, u16 version, u32 count, rồi mỗi căn: f32 ox, f32 oz (góc trước-trái mặt tiền), f32 ux, f32 uz (hướng mặt tiền), u16 w_cm, u16 d_cm, u16 h_cm, u8 màu (chỉ số palette), u8 số tầng; hướng chiều sâu (vào trong ô phố) = (uz, -ux)',
                          'palette_srgb': ['#%02x%02x%02x' % c for c in WALL_PALETTE]}
    with open(os.path.join(args.out, 'assets', 'data', 'nt_city.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, separators=(',', ':'))
    log('JSON:', os.path.getsize(os.path.join(args.out, 'assets', 'data', 'nt_city.json')) // 1024, 'KB')
    log('Thống kê:', json.dumps(meta['stats'], ensure_ascii=False))

    if args.plots:
        import pickle
        os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
        with open(os.path.join(HERE, 'out', 'layers.pkl'), 'wb') as f:
            pickle.dump({'road': road_ground, 'sidewalk': sidewalk, 'median': median, 'beach': beach_l, 'water': water, 'sea': sea_r,
                         'osm_bld': [b['g'] for b in osm_blds], 'gen': [g_['g'] for g_ in gen], 'green': green, 'paving': paving,
                         'bridges': [br['fp'] for br in bridges], 'BB': BB, 'tth': tth}, f)


if __name__ == '__main__':
    main()
