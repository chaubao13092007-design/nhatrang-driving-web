# -*- coding: utf-8 -*-
"""Dựng dữ liệu khu CHỢ ĐÊM ĐÀ LẠT (vòng xoay chợ, Nguyễn Thị Minh Khai, Khu Hòa Bình, Phan Bội Châu, Lê Thị Hồng Gấm).

    python3 tools/dalat/build_dalat.py [n11e108.tif]   → assets/data/dalat_cho.bin

Toạ độ: gốc = tâm vòng xoay chợ (11,94266° B; 108,43695° Đ), x = đông, z = nam, đơn vị mét, y = cao so với mặt vòng xoay.
Nguồn: hình nhà, tim đường: © OpenStreetMap contributors (ODbL), nha_osm.json. Nền xa: Copernicus DEM GLO-30 © DLR/Airbus, EU, ESA.
Cao độ khu phố đặt theo DEM + ảnh thực địa (DEM 30 m lẫn cả mái nhà nên không dùng thẳng được).
"""
import json, os, struct, sys
import numpy as np
import mapbox_earcut as earcut
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
from scipy.ndimage import gaussian_filter
from shapely.geometry import LineString, Polygon, Point, box, MultiPolygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'assets', 'data', 'dalat_cho.bin')
DEM = sys.argv[1] if len(sys.argv) > 1 else '/tmp/n11e108.tif'
rng = np.random.default_rng(1206)
X0, Z0, X1, Z1 = -216, -226, 264, 300          # khu dựng chi tiết
W = lambda pts: [((x / 3.2) - 230, (y / 3.2) - 235) for x, y in pts]   # điểm ảnh map.png → mét

# ---------------------------------------------------------------- tim đường: tên, nửa bề rộng, vỉa hè, điểm (px), cao độ tại từng điểm
R = {}
def road(name, hw, side, px, ys, yellow=False):
    p = np.array(W(px)); d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    ks = np.linspace(0, len(px) - 1, len(ys)) if len(ys) != len(px) else np.arange(len(px))
    y = np.interp(np.arange(len(px)), ks, ys)
    # bo cong (Chaikin) rồi lấy mẫu 2 m
    q = np.c_[p, y]
    for _ in range(3):
        a = q[:-1] * .75 + q[1:] * .25; b = q[:-1] * .25 + q[1:] * .75
        q = np.vstack([q[:1], np.stack([a, b], 1).reshape(-1, 3), q[-1:]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))]
    t = np.linspace(0, s[-1], max(2, int(s[-1] / 2) + 1))
    q = np.c_[np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1]), np.interp(t, s, q[:, 2])]
    R[name] = dict(hw=hw, side=side, q=q, line=LineString(q[:, :2]), yellow=yellow)

road('ntmk_nam', 4.2, 5.2, [(752, 800), (770, 855), (800, 985), (850, 1170), (895, 1350), (947, 1545)], [0, -.1, -.9, -2.2, -3.3, -4])
road('ntmk_tay', 4.0, 3.0, [(690, 715), (650, 692), (612, 662), (597, 615), (618, 568), (672, 523), (760, 458), (862, 374), (1000, 268)], [0, .1, .3, .5, .8, 1.1, 1.8, 2.8, 4.0])
road('ntmk_dong', 4.0, 3.0, [(1000, 268), (1050, 328), (1094, 386), (1058, 420), (908, 525), (815, 602), (772, 675), (757, 712)], [4.0, 3.9, 3.6, 3.2, 1.8, .7, .1, 0])
road('noi', 3.2, 2.0, [(822, 412), (865, 468), (908, 525)], [2.45, 2.2, 1.8])
road('ledaihanh', 5.0, 3.0, [(915, 1583), (860, 1545), (808, 1490), (770, 1390), (735, 1290), (690, 1180), (635, 1080), (540, 950), (470, 850), (425, 770), (405, 705), (412, 620), (440, 500), (475, 395), (500, 352)],
     [-4, -3.8, -3.2, -1.8, -.2, 1.6, 3.2, 5.4, 7.2, 8.6, 9.2, 9.4, 9.6, 9.8, 10], True)
road('phanboichau', 4.5, 3.0, [(500, 352), (575, 305), (700, 240), (790, 188), (880, 135), (960, 92), (1050, 75), (1130, 90), (1180, 130), (1240, 250), (1300, 350), (1398, 442)],
     [10, 10.4, 11.2, 12, 12.8, 13.4, 13.6, 13.4, 13, 12.4, 12, 11.6], True)
road('honggam', 4.2, 2.8, [(1398, 442), (1355, 515), (1280, 590), (1180, 680), (1110, 762), (1086, 830), (1095, 960), (1106, 1120), (1095, 1250), (1078, 1400), (1062, 1530)],
     [11.6, 10.8, 9.6, 7.8, 6.2, 5.2, 3.6, 1.6, 0, -2, -3.8], True)
road('khb_tay', 4.0, 3.0, [(500, 352), (440, 330), (372, 308), (342, 430), (314, 590), (355, 665), (425, 770)], [10, 10, 10, 9.9, 9.6, 9.3, 8.6])
road('khb_ngang', 3.4, 2.4, [(314, 590), (362, 600), (412, 620)], [9.6, 9.5, 9.4])
road('chithanh', 3.6, 2.4, [(425, 770), (424, 850), (490, 1000), (560, 1150), (640, 1310), (667, 1400), (660, 1500), (632, 1600), (610, 1680)], [8.6, 9.2, 10.4, 11.4, 12, 11.8, 11, 10, 9.4])
road('baThangHai', 3.8, 2.6, [(314, 590), (170, 650), (60, 700)], [9.6, 10.2, 11])
road('nvtroi', 3.6, 2.6, [(372, 308), (384, 130), (352, 30)], [10, 11.2, 12])
road('pbc_dong', 4.0, 2.6, [(1398, 442), (1455, 448), (1560, 425)], [11.6, 12.2, 13.5])
road('tranquoctoan', 6.0, 4.0, [(1015, 1573), (1060, 1545), (1130, 1480), (1250, 1330), (1350, 1190), (1430, 1090), (1500, 1010), (1572, 955)], [-4, -4, -4, -3.9, -3.7, -3.4, -3, -2.6], True)
road('nam', 6.0, 4.0, [(965, 1640), (955, 1712)], [-4, -4.2], True)

C = Point(0, 0)
HO = W([(965, 1600)])[0]                         # vòng xoay bờ hồ
bo_ho = Point(HO)
R_QT, R_DAO, R_VIEN = 33.0, 14.4, 18.6           # quảng trường, bồn hoa, viền lát
quangtruong = C.buffer(R_QT, 48)
nga_ho = bo_ho.buffer(20, 48)

roads = unary_union([r['line'].buffer(r['hw'], cap_style=2, join_style=1) for r in R.values()] + [quangtruong, nga_ho, Point(R['ledaihanh']['q'][-1][:2]).buffer(9), Point(R['phanboichau']['q'][-1][:2]).buffer(7)])
roads = roads.buffer(3.5, join_style=1).buffer(-3.5, join_style=1)   # bo góc giao lộ
dao = [C.buffer(R_VIEN, 48), bo_ho.buffer(9, 40)]
BOX = box(X0, Z0, X1, Z1)

# ---------------------------------------------------------------- nhà theo bản đồ
P = [Polygon(p).buffer(0) for _, p in json.load(open(os.path.join(HERE, 'nha_osm.json')))]
_m = P[23].exterior.coords[:-1]   # bỏ khối cổng phụ phía đông bắc chợ để lòng đường nối đủ rộng
P[23] = Polygon([(36.5, -78), (26, -90.5)] + [q for q in _m if not (q[0] > 22 and q[1] < -72.9)]).buffer(0)
_l = unary_union([r['line'].buffer(r['hw'] + .9, cap_style=2) for r in R.values()])
for _i, _p in enumerate(P):   # hình nhà trên bản đồ lấn lòng đường thì gọt bớt
    if _p.intersects(_l):
        q = _p.difference(_l).simplify(.5); P[_i] = max(getattr(q, 'geoms', [q]), key=lambda g: g.area)
roads = roads.difference(unary_union([P[23].buffer(1.6), P[17].buffer(1)]))
road_ground = roads.difference(unary_union(dao)).intersection(BOX)
via = unary_union([r['line'].buffer(r['hw'] + r['side'], cap_style=2, join_style=1) for r in R.values()] + [C.buffer(37.2, 48), bo_ho.buffer(24)]).difference(road_ground)

bac_thang = Polygon([(-75.3, 8.8), (-72.8, 26.4), (-31.5, 17), (-34.6, .6)])   # cầu thang lớn
congvien = Polygon(W([(700, 1132), (790, 1100), (886, 1468), (828, 1468)]))
goc_vuon = unary_union([Polygon(W([(880, 1440), (945, 1545), (905, 1568), (812, 1450)])), Polygon(W([(912, 1330), (1085, 1330), (1062, 1535), (955, 1535)]))])   # hai mảng cây sát vòng xoay bờ hồ
ho_nuoc = Polygon(W([(1120, 1700), (1112, 1595), (1185, 1475), (1255, 1400), (1365, 1300), (1392, 1210), (1500, 1112), (1700, 1112), (1700, 1800), (1120, 1800)])).buffer(3).buffer(-3)

# ---------------------------------------------------------------- cao độ: đường/quảng trường cố định, phần còn lại giãn đều (Laplace)
nx, nz = X1 - X0 + 1, Z1 - Z0 + 1
gx, gz = np.meshgrid(np.arange(X0, X1 + 1), np.arange(Z0, Z1 + 1))
H = np.zeros((nz, nx)); fix = np.zeros((nz, nx), bool)
num = np.zeros((nz, nx)); den = np.zeros((nz, nx))
pts = shapely.points(gx.ravel().astype(float), gz.ravel().astype(float))
for r in R.values():
    q = r['q']; d = shapely.distance(pts, r['line']).reshape(nz, nx); m = d < r['hw'] + r['side'] * .85
    s = shapely.line_locate_point(r['line'], pts[m.ravel()])
    sc = np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))]
    w = 1 / (d[m] + .35) ** 3
    num[m] += np.interp(s, sc, q[:, 2]) * w; den[m] += w; fix |= m
for c, rad, y in ((C, 37.2, 0.), (bo_ho, 24, -4.)):
    d = shapely.distance(pts, c).reshape(nz, nx); m = d < rad
    w = np.where(d < rad - 4, 1e4, 3.)[m]; num[m] += y * w; den[m] += w; fix |= m
H[fix] = num[fix] / den[fix]
def setpoly(g, y):
    m = shapely.contains(g, pts).reshape(nz, nx); m &= ~fix; H[m] = y(gx[m], gz[m]) if callable(y) else y; fix[m] = True
# trục cầu thang: chân (-33,8.5) → đỉnh (-74,17.6); cao 8,9 m
A, B = np.array([-33., 8.6]), np.array([-74.2, 17.6]); L = np.hypot(*(B - A)); D = (B - A) / L
setpoly(bac_thang, lambda x, z: np.clip(((x - A[0]) * D[0] + (z - A[1]) * D[1] - 6) / (L - 9), 0, 1) * 8.9 - .5)
setpoly(P[23].union(P[24]).buffer(1), lambda x, z: np.clip(np.hypot(x, z) - 45, 0, 200) * .026)
setpoly(P[30].union(P[33]), .2)
setpoly(ho_nuoc, -6.8)
# viền ngoài theo DEM (đã trừ mái nhà ~5 m)
import tifffile
dem = tifffile.imread(DEM).astype(float)
la0, lo0 = 11.942659, 108.436952
def demh(x, z):
    r = (12 - (la0 - z / 110574)) * 3600 - .5; c = (lo0 + x / (111320 * np.cos(np.radians(11.943))) - 108) * 3600 - .5
    i, j = r.astype(int), c.astype(int); f, g = r - i, c - j
    return dem[i, j] * (1 - f) * (1 - g) + dem[i + 1, j] * f * (1 - g) + dem[i, j + 1] * (1 - f) * g + dem[i + 1, j + 1] * f * g
FS = 40.; FX = np.arange(-1520, 1521, FS)
fgx, fgz = np.meshgrid(FX, FX); far = demh(fgx, fgz) - 1485.3
far = gaussian_filter(far, 1.1); far = np.where(far < -4.4, -6.8, far - np.clip((far + 4.4) / 6, 0, 1) * 4)
from scipy.interpolate import RegularGridInterpolator
farI = RegularGridInterpolator((FX, FX), far)
edge = np.zeros_like(fix); edge[0] = edge[-1] = True; edge[:, 0] = edge[:, -1] = True; edge &= ~fix
H[edge] = farI(np.c_[gz[edge], gx[edge]]); fix |= edge
free = np.flatnonzero(~fix.ravel()); idx = -np.ones(nx * nz, int); idx[free] = np.arange(len(free))
rows, cols, vals = [np.arange(len(free))], [np.arange(len(free))], [np.full(len(free), 4.)]; b = np.zeros(len(free)); Hf = H.ravel()
for o in (1, -1, nx, -nx):
    j = free + o; k = idx[j]; un = k >= 0
    rows.append(np.flatnonzero(un)); cols.append(k[un]); vals.append(np.full(un.sum(), -1.)); b[~un] += Hf[j[~un]]
Hf[free] = spsolve(sp.csc_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols)))), b)
H = gaussian_filter(Hf.reshape(nz, nx), .8)
HI = RegularGridInterpolator((np.arange(Z0, Z1 + 1), np.arange(X0, X1 + 1)), H, bounds_error=False, fill_value=None)
hy = lambda x, z: HI(np.c_[np.atleast_1d(z), np.atleast_1d(x)])

# ---------------------------------------------------------------- nhà ống
PAL = ['#e9e2d0', '#efe9dc', '#d9c9a3', '#e4d3b0', '#cfd6d2', '#dcd8cf', '#e8cfae', '#c9b18c', '#d6dfe0', '#e6dcc8', '#d8b79a', '#f0ece4', '#bfc8c0', '#e0c58e']
houses, used = [], []
KEEP = {10, 14, 23, 17, 26, 28, 30, 33, 34, 35, 37, 40, 42, 47, 48, 53, 60, 64, 46, 49, 41, 39, 25, 27, 52, 20}  # khối dựng riêng
KEEP -= {14}
ROW = {11, 14, 18, 24}
thanhbinh = Polygon([(24.3, -32.3), (37.2, -7.6), (57.5, -25.5), (45.4, -50.2)])
solid = unary_union([P[i] for i in KEEP] + [thanhbinh])
cam = unary_union([road_ground, via, bac_thang.buffer(1), congvien.buffer(2), goc_vuon, ho_nuoc.buffer(8), C.buffer(38), bo_ho.buffer(34),
                   Polygon([(-91, -124), (-104, -64), (-96, -20), (-84, -22), (-72, -98), (-78, -118)])]).union(solid.buffer(.6))
tree_h = []
cau = LineString([(-56, -113.5), (-15.5, -63.6)]).buffer(2.4)   # cầu bộ hành Khu Hòa Bình – chợ: không đặt nhà chắn ngang
def put(front, N, w, d, n, chk=True, y=None):
    """front = góc trái mặt tiền (nhìn từ trong nhà ra), N = pháp tuyến hướng ra đường"""
    ux, uz = N[1], -N[0]; o = front
    q = Polygon([o, (o[0] + ux * w, o[1] + uz * w), (o[0] + ux * w - N[0] * d, o[1] + uz * w - N[1] * d), (o[0] - N[0] * d, o[1] - N[1] * d)])
    s = q.buffer(-.12)
    if s.intersects(cau): return False
    if chk and (not BOX.buffer(-3).contains(q) or s.intersects(cam)): return False
    if any(s.intersects(u) for u in used[-400:]) or any(s.intersects(u) for u in used[:-400]): return False
    used.append(q)
    fy = hy([o[0], o[0] + ux * w], [o[1], o[1] + uz * w])
    houses.append([o[0], o[1], ux, uz, w, d, 4 + 3.3 * n, int(rng.integers(len(PAL))), float(min(fy)) + .13 if y is None else y])
    return True
def row(a, b, N, d, fl, w=(3.8, 5.4)):
    a, b = np.array(a, float), np.array(b, float); T = np.array([N[1], -N[0]])
    if (b - a) @ T < 0: a, b = b, a
    Lr = np.hypot(*(b - a)); s = 0
    while s < Lr - 3:
        ww = min(rng.uniform(*w), Lr - s); ww = Lr - s if Lr - s - ww < 3 else ww
        put(tuple(a + T * s), N, ww, d + rng.uniform(-.6, .4), int(rng.integers(fl[0], fl[1] + 1)), False); s += ww
def nrm(a, b, side):  # pháp tuyến đơn vị của đoạn a→b, side=+1: bên trái khi đi (x đông, z nam)
    t = np.array(b, float) - a; t /= np.hypot(*t); return (float(t[1] * side), float(-t[0] * side))
SE, NW = nrm((-35.6, -64.3), (14.9, -105), -1), None
row((-49, -52.8), (-35.6, -64.3), nrm((-49, -52.8), (-35.6, -64.3), -1), 11, (3, 4))
row((-32.7, -66.5), (13.6, -104), nrm((-32.7, -66.5), (13.6, -104), -1), 14, (3, 4))
row((22, -112.5), (90.5, -165), nrm((22, -112.5), (90.5, -165), -1), 14, (3, 4))
row((12, -126), (77, -178), nrm((12, -126), (77, -178), 1), 9, (2, 3))
row((37, -103), (78.5, -136), nrm((37, -103), (78.5, -136), 1), 12, (2, 3))
row((54, -85), (94, -117), nrm((54, -85), (94, -117), -1), 12, (2, 3))
row((47, -52), (112, -106), nrm((47, -52), (112, -106), 1), 13, (3, 4))
base_rows = len(houses)
def along(name, sides, fl, d=13, k=3, start=0, end=1, gap=0.0, w=(4.2, 6.2)):
    r = R[name]; L_ = r['line'].length
    for sd in sides:
        for j in range(k):
            off = r['hw'] + r['side'] + .05 + j * (d * 1.0 + (9 if j % 2 else 1.2)) ; s = L_ * start
            while s < L_ * end - 4:
                ww = rng.uniform(*w); a, b = r['line'].interpolate(s), r['line'].interpolate(min(L_, s + ww))
                t = np.array([b.x - a.x, b.y - a.y]); n_ = np.hypot(*t)
                if n_ < 2: break
                t /= n_; N = np.array([t[1], -t[0]]) * sd        # hướng từ nhà ra... đường nằm phía -off
                o = np.array([a.x, a.y]) + N * off
                face = tuple((-N) if j % 2 == 0 else N)
                back = d if j % 2 else 0
                p0 = o + N * back
                T = np.array([face[1], -face[0]])
                fr = p0 if T @ t > 0 else p0 + t * ww
                ok = put(tuple(fr), face, ww, d - rng.uniform(0, 1.5), int(rng.integers(fl[0], fl[1] + 1)))
                s += ww + (gap if ok else -ww + 1.5)
along('ledaihanh', (1, -1), (3, 5), end=.98)
along('phanboichau', (1, -1), (3, 5))
along('khb_tay', (1, -1), (3, 5))
along('khb_ngang', (1, -1), (2, 4), k=1)
along('chithanh', (1, -1), (3, 6), k=3)
along('honggam', (1, -1), (2, 5), k=3)
along('baThangHai', (1, -1), (3, 5))
along('nvtroi', (1, -1), (3, 4))
along('pbc_dong', (1, -1), (3, 5))
along('ntmk_nam', (1, -1), (1, 3), d=11, k=2, end=.86)
along('tranquoctoan', (1, -1), (2, 5), k=2, gap=4)
print('nhà ống', len(houses))

# nhà nền xa (ngoài khu lái): rải theo DEM, hướng theo sườn dốc, chỉ để có khối phố và ánh đèn cửa sổ
xa = []
fgrad = np.gradient(far, FS)
gzI, gxI = RegularGridInterpolator((FX, FX), fgrad[0]), RegularGridInterpolator((FX, FX), fgrad[1])
for _ in range(9000):
    if len(xa) >= 1500: break
    rr = 240 + 900 * rng.random() ** 1.5; an = rng.uniform(0, 2 * np.pi); x, z = rr * np.cos(an) + 24, rr * np.sin(an) + 37
    if X0 - 10 < x < X1 + 10 and Z0 - 10 < z < Z1 + 10: continue
    y = float(farI((z, x)))
    if y < -4 or min(float(farI((z + a, x + b))) for a, b in ((22, 0), (-22, 0), (0, 22), (0, -22))) < -4: continue
    if any((x - q[0]) ** 2 + (z - q[1]) ** 2 < 17 ** 2 for q in xa): continue
    g = np.array([gxI((z, x)), gzI((z, x))]); N = -g / (np.hypot(*g) + 1e-6)
    a = np.arctan2(N[1], N[0]) + rng.normal() * .25; N = (np.cos(a), np.sin(a))
    xa.append([x, z, N[1], -N[0], rng.uniform(6, 13), rng.uniform(9, 13), 4 + 3.3 * int(rng.integers(1, 5)), int(rng.integers(len(PAL))), y - 1.2])
print('nhà xa', len(xa))

# ---------------------------------------------------------------- lưới mặt đất
def cells(poly, s):
    out = []; minx, minz, maxx, maxz = poly.bounds; shapely.prepare(poly)
    for i in range(int(np.floor(minx / s)), int(np.ceil(maxx / s))):
        for j in range(int(np.floor(minz / s)), int(np.ceil(maxz / s))):
            b_ = box(i * s, j * s, i * s + s, j * s + s)
            if not poly.intersects(b_): continue
            c = b_ if poly.contains(b_) else poly.intersection(b_)
            for g in getattr(c, 'geoms', [c]):
                if g.geom_type == 'Polygon' and g.area > .004: out.append(g)
    return out
class Mesh:
    def __init__(s): s.p, s.c, s.i, s.n = [], [], [], 0
    def poly(s, g, col, dy, step=2.5):
        if g.is_empty: return
        for c in cells(g, step):
            rings = [np.array(c.exterior.coords)[:-1]] + [np.array(h.coords)[:-1] for h in c.interiors]
            v = np.vstack(rings); e = np.cumsum([len(r) for r in rings]).astype(np.uint32)
            t = earcut.triangulate_float64(v, e).reshape(-1, 3)
            a, b_, c_ = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
            cr = (b_[:, 0] - a[:, 0]) * (c_[:, 1] - a[:, 1]) - (b_[:, 1] - a[:, 1]) * (c_[:, 0] - a[:, 0])
            t[cr > 0] = t[cr > 0][:, ::-1]                                  # mặt quay lên (x đông, z nam)
            y = hy(v[:, 0], v[:, 1]) + dy
            s.p.append(np.c_[v[:, 0], y, v[:, 1]]); s.c.append(np.tile(col, (len(v), 1))); s.i.append(t + s.n); s.n += len(v)
    def quad(s, q, col):
        s.p.append(np.array(q)); s.c.append(np.tile(col, (4, 1))); s.i.append(np.array([[0, 1, 2], [0, 2, 3]]) + s.n); s.n += 4
    def curb(s, g, col, h=.15, step=2.5):
        for pl in getattr(g, 'geoms', [g]):
            pl = shapely.geometry.polygon.orient(pl, 1)
            for ring in [pl.exterior, *pl.interiors]:
                c = np.array(ring.coords)
                for a, b_ in zip(c[:-1], c[1:]):
                    n = max(1, int(np.ceil(np.hypot(*(b_ - a)) / step)))
                    for k in range(n):
                        u, v = a + (b_ - a) * k / n, a + (b_ - a) * (k + 1) / n; yu, yv = hy([u[0], v[0]], [u[1], v[1]])
                        s.quad([[u[0], yu - .05, u[1]], [v[0], yv - .05, v[1]], [v[0], yv + h, v[1]], [u[0], yu + h, u[1]]], col)
    def arrays(s, k=100): return np.round(np.vstack(s.p) * k).astype('<i2'), np.vstack(s.c).astype(np.uint8), np.vstack(s.i).astype('<u4')
lin = lambda h: [int(round(((int(h[k:k + 2], 16) / 255) ** 2.2) * 255)) for k in (1, 3, 5)] + [255]

# vạch sơn
wh, ye = [], []
for n, r in R.items():
    if not r['yellow']: continue
    s = 8
    while s < r['line'].length - 8:
        seg = shapely.ops.substring(r['line'], s, s + 2.4); ye.append(seg.buffer(.075, cap_style=2)); s += 6.4
def zebra(name, t):
    r = R[name]; a, b_ = r['line'].interpolate(t, normalized=True), r['line'].interpolate(min(1, t + .004), normalized=True); d = np.array([b_.x - a.x, b_.y - a.y]); d /= np.hypot(*d); n = np.array([-d[1], d[0]])
    k = -r['hw'] + .5
    while k < r['hw'] - .3:
        c = np.array([a.x, a.y]) + n * k; wh.append(LineString([c - d * 1.6, c + d * 1.6]).buffer(.22, cap_style=2)); k += .95
for n, t in (('ntmk_nam', .955), ('ledaihanh', .04), ('ledaihanh', .665), ('ledaihanh', .96), ('honggam', .97), ('tranquoctoan', .1), ('phanboichau', .04), ('khb_tay', .93)): zebra(n, t)
wh = unary_union(wh).intersection(road_ground); ye = unary_union(ye).intersection(road_ground).difference(wh.buffer(.5)).difference(nga_ho.buffer(3))
duong, dat = Mesh(), Mesh()
duong.poly(road_ground.difference(wh).difference(ye), [0, 0, 0, 0], 0); duong.poly(wh, lin('#e8e8e2'), 0); duong.poly(ye, lin('#e0b42e'), 0)
nha_rieng = unary_union([P[i] for i in KEEP] + [thanhbinh])
land = BOX.difference(road_ground).difference(ho_nuoc)
via_ = via.intersection(land); lat = unary_union(dao).difference(C.buffer(R_DAO)).difference(bo_ho.buffer(7.6))
co = congvien.union(goc_vuon).union(Polygon([(-104, 28), (-90, 24), (-62, 40), (-36, 72), (-18, 110), (0, 160), (8, 200), (-2, 200), (-40, 110), (-80, 60)])).difference(via_)
co = unary_union([co, ho_nuoc.buffer(9), box(-10, 262, 60, 300)]).intersection(land).difference(via_).difference(unary_union(used + [nha_rieng]).buffer(1.5)).difference(bac_thang.buffer(.5))
san = Polygon([(-91, -124), (-104, -64), (-96, -20), (-84, -22), (-72, -98), (-78, -118)]).intersection(land).difference(via_)
con = land.difference(unary_union([via_, lat, co, san] + dao)).difference(bac_thang)
dat.poly(via_.difference(bac_thang), lin('#a7a49c'), .15); dat.poly(lat, lin('#c9c2b2'), .15); dat.poly(co, [28, 52, 16, 255], .15); dat.poly(san, lin('#8d8a84'), .15)
dat.poly(con, lin('#77736b'), .13, 5); dat.poly(C.buffer(R_DAO), lin('#8f8b82'), .15)
dat.curb(road_ground, lin('#b9b6ae'))
# bờ hồ: kè đá
dat.curb(ho_nuoc.intersection(BOX), lin('#8b867c'), .15)

# nền xa
fm = Mesh(); keepc = []
for j in range(len(FX) - 1):
    for i in range(len(FX) - 1):
        x, z = FX[i], FX[j]
        if x >= X0 and x + FS <= X1 and z >= Z0 and z + FS <= Z1: continue
        y = [far[j, i], far[j, i + 1], far[j + 1, i + 1], far[j + 1, i]]
        if max(y) < -6.5: continue
        inside = x + FS > X0 and x < X1 and z + FS > Z0 and z < Z1
        o = 1.6 if inside else .3
        f = rng.uniform(.8, 1.15); col = [int(24 * f), int(38 * f), int(16 * f), 255]
        q = [[x, y[0] - o, z], [x, y[3] - o, z + FS], [x + FS, y[2] - o, z + FS], [x + FS, y[1] - o, z]]
        fm.quad(q, col)

# chân tường nhà ở chỗ đất thấp hơn nền nhà
def chan(poly, y):
    c = np.array(shapely.geometry.polygon.orient(poly, 1).exterior.coords)
    for a, b_ in zip(c[:-1], c[1:]):
        ya = min(hy([a[0], b_[0]], [a[1], b_[1]]))
        if ya + .13 < y - .03: dat.quad([[a[0], ya - .3, a[1]], [a[0], y, a[1]], [b_[0], y, b_[1]], [b_[0], ya - .3, b_[1]]], lin('#8a857b'))
for h_, u in zip(houses, used): chan(u, h_[8])
khoi = {}
for i in sorted(KEEP):
    g = P[i]; c = np.array(shapely.geometry.polygon.orient(g, 1).exterior.coords)[:-1]; y = float(np.min(hy(c[:, 0], c[:, 1]))) + .1
    khoi[str(i)] = dict(p=np.round(c, 2).tolist(), y=round(y, 2))

# ---------------------------------------------------------------- cây thông, đèn, tuyến đi bộ
cay = []
blk = unary_union([road_ground.buffer(1.2), unary_union(used + [nha_rieng]).buffer(2.2), bac_thang.buffer(1), ho_nuoc.buffer(1)])
def trees(g, n, dmin, sc):
    x0, z0, x1, z1 = g.bounds; t = 0; g = g.difference(blk)
    while n > 0 and t < 4000 and not g.is_empty:
        t += 1; x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
        if g.contains(Point(x, z)) and all((x - c[0]) ** 2 + (z - c[1]) ** 2 > dmin ** 2 for c in cay):
            cay.append([round(x, 2), round(float(hy(x, z)[0]) + .1, 2), round(z, 2), round(rng.uniform(*sc), 2)]); n -= 1
cay.append([-34.6, float(hy(-34.6, 23.4)[0]), 23.4, 1.45])                      # cây thông lớn cạnh cầu thang
trees(congvien, 22, 6, (.75, 1.15)); trees(goc_vuon, 16, 6, (.8, 1.2)); trees(co.difference(congvien), 45, 7, (.7, 1.2)); trees(con.intersection(box(-120, 20, 130, 260)), 30, 9, (.6, 1.)); trees(ho_nuoc.buffer(9).intersection(land), 24, 9, (.8, 1.2))
den = []
for n, r in R.items():
    if n in ('khb_ngang', 'noi'): continue
    s, k = 10, 0
    while s < r['line'].length - 6:
        a, b_ = r['line'].interpolate(s), r['line'].interpolate(s + .5); t = np.array([b_.x - a.x, b_.y - a.y]) * 2; sd = 1 if k % 2 else -1; m = np.array([-t[1], t[0]]) * sd
        q = np.array([a.x, a.y]) + m * (r['hw'] + .55)
        if q[0] ** 2 + q[1] ** 2 > 38 ** 2 and not road_ground.buffer(-.1).contains(Point(q)): den.append([round(q[0], 2), round(float(hy(*q)[0]) + .15, 2), round(q[1], 2), round(float(np.arctan2(m[0], m[1])), 3)])   # yaw: tay đèn vươn -m
        s += 27; k += 1
lines = {n: np.round(r['q'], 2).tolist() for n, r in R.items()}

# ---------------------------------------------------------------- ghi tệp: 'DLCH' + độ dài JSON + JSON + mảng
arrs = {}
for n, m in (('duong', duong), ('dat', dat), ('xa', fm)):
    arrs[n + '_p'], arrs[n + '_c'], arrs[n + '_i'] = m.arrays(20 if n == 'xa' else 100); print(n, len(arrs[n + '_p']), 'đỉnh', len(arrs[n + '_i']), 'tam giác')
arrs['f'] = np.round(far * 20).astype('<i2')
arrs['h'] = np.round(H[::2, ::2] * 100).astype('<i2')
hd = dict(nguon='© OpenStreetMap contributors (ODbL); Copernicus DEM GLO-30 © DLR/Airbus, EU, ESA', box=[X0, Z0, X1, Z1], h=dict(x0=X0, z0=Z0, s=2, nx=arrs['h'].shape[1], nz=arrs['h'].shape[0]), pal=PAL, hang=base_rows, f=dict(x0=FX[0], s=FS, n=len(FX)),
          nha=[[round(v, 3) for v in h_] for h_ in houses], xa=[[round(float(v), 3) for v in h_] for h_ in xa], khoi=khoi, cay=cay, den=den, tim=lines, hw={n: [r['hw'], r['side']] for n, r in R.items()},
          thang=dict(a=A.tolist(), b=B.tolist()), ho=np.round(np.array(ho_nuoc.exterior.coords), 1).tolist(), hoTam=[round(v, 2) for v in HO], arr={})
off = 0; blob = b''
for n, a in arrs.items():
    raw = a.tobytes(); raw += b'\0' * (-len(raw) % 4); hd['arr'][n] = [off, int(a.size)]; blob += raw; off += len(raw)
js = json.dumps(hd, ensure_ascii=False, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(OUT, 'wb').write(b'DLCH' + struct.pack('<I', len(js)) + js + blob); print(os.path.getsize(OUT) // 1024, 'KB')

if '--ve' in sys.argv:
    import cv2
    S = 3; im = np.full(((Z1 - Z0) * S, (X1 - X0) * S, 3), 235, np.uint8)
    def dr(g, c):
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type == 'Polygon': cv2.fillPoly(im, [((np.array(r_.coords) - [X0, Z0]) * S).astype(int) for r_ in [q.exterior, *q.interiors]], c)
    dr(via_, (200, 200, 200)); dr(co, (120, 200, 120)); dr(ho_nuoc.intersection(BOX), (230, 170, 90)); dr(road_ground, (90, 90, 90)); dr(lat, (180, 220, 240)); dr(nha_rieng, (60, 60, 200)); dr(bac_thang, (0, 160, 255))
    for u in used: dr(u, (180, 120, 60)); cv2.polylines(im, [((np.array(u.exterior.coords) - [X0, Z0]) * S).astype(int)], True, (255, 255, 255), 1)
    for c in cay: cv2.circle(im, (int((c[0] - X0) * S), int((c[2] - Z0) * S)), 4, (0, 90, 0), -1)
    for i in range(X0 + 16, X1, 50):
        for j in range(Z0 + 26, Z1, 50): cv2.putText(im, f'{hy(i, j)[0]:.1f}', ((i - X0) * S, (j - Z0) * S), 0, .4, (0, 0, 0), 1)
    cv2.imwrite('/tmp/dalat_plan.png', im)
