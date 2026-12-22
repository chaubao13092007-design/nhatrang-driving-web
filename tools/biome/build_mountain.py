"""Dựng dữ liệu một khu đèo từ địa hình vệ tinh thật (Copernicus DEM 30 m) → assets/data/mt_<khu>.bin + .json

    pip install tifffile imagecodecs scipy numba matplotlib
    python3 tools/biome/build_mountain.py khanhle [--preview /tmp/x.png]

Địa hình: độ cao thật, tỉ lệ 1:1 (đã làm mượt ngọn cây ~1 điểm ảnh vì Copernicus đo cả tán rừng).
Tim đường: nếu có tools/biome/data/road_<khu>.json ({"points": [[kinh độ, vĩ độ], ...]}) thì dùng đúng tuyến đó; chưa có thì
tự vạch tuyến bám sườn núi theo cách làm đường đèo: dốc ≤ ~8 %, ưu tiên men theo đường đồng mức, cua tay áo khi buộc phải leo.
Toạ độ ra: mét, gốc ở tâm khu, X đông, Z nam, Y = độ cao thật − y0.
"""
import argparse, heapq, json, math, os, struct, sys, urllib.request
import numpy as np
from numba import njit
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CACHE = os.path.join(ROOT, 'tools', 'city', 'data', 'cache')
URL = 'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N{a:02d}_00_E{o:03d}_00_DEM/Copernicus_DSM_COG_10_N{a:02d}_00_E{o:03d}_00_DEM.tif'

SITES = {
    # tâm khu (kinh, vĩ), nửa cạnh lưới gần, đầu đường (thấp), đích (cao)
    'khanhle': dict(lon=108.7690, lat=12.2225, half=3600, start=(108.7815, 12.2215), goal=(108.7425, 12.2075), name='Đèo Khánh Lê'),
    'honba': dict(lon=108.9880, lat=12.1212, half=5700, start=(109.03132, 12.13023), goal=(108.94493, 12.11251), sg=(1.6, 1.2), rmin=10.5, gmax=0.12, ys=9, halfW=3.0, pad=26, name='Đường lên Hòn Bà'),
}
CELL, FAR_CELL, FAR_HALF = 15.0, 150.0, 24000.0


def tile(lat, lon):
    import tifffile
    p = os.path.join(CACHE, f'n{lat:02d}e{lon:03d}.tif')
    if not os.path.exists(p):
        os.makedirs(CACHE, exist_ok=True)
        print('Tải', p); urllib.request.urlretrieve(URL.format(a=lat, o=lon), p)
    return tifffile.imread(p).astype(np.float32)


class Dem:
    def __init__(self, lat0, lon0):
        self.kx = 111320.0 * math.cos(math.radians(lat0)); self.kz = 110600.0
        self.lat0, self.lon0, self.t = lat0, lon0, {}

    def grid(self, half, cell):
        n = int(round(2 * half / cell)) + 1
        v = np.arange(n) * cell - half
        X, Z = np.meshgrid(v, v)
        lon, lat = self.lon0 + X / self.kx, self.lat0 - Z / self.kz
        # ghép các ô 1° thành một tấm rồi mới làm mượt, để không hở mép ở kinh tuyến / vĩ tuyến chẵn
        a0, a1, o0, o1 = (int(math.floor(v)) for v in (lat.min(), lat.max(), lon.min(), lon.max()))
        row0, col0 = int((a1 + 1 - lat.max()) * 3600) - 12, int((lon.min() - o0) * 3600) - 12
        row1, col1 = int((a1 + 1 - lat.min()) * 3600) + 12, int((lon.max() - o0) * 3600) + 12
        big = np.concatenate([np.concatenate([tile(a, o) for o in range(o0, o1 + 1)], 1) for a in range(a1, a0 - 1, -1)], 0)
        row0, col0 = max(0, row0), max(0, col0)
        big = gaussian_filter(big[row0:row1, col0:col1], 0.9)
        return map_coordinates(big, [(a1 + 1 - lat) * 3600 - 0.5 - row0, (lon - o0) * 3600 - 0.5 - col0], order=3, mode='nearest').astype(np.float32)

    def xz(self, lon, lat):
        return (lon - self.lon0) * self.kx, -(lat - self.lat0) * self.kz


# ---------------------------------------------------------------- vạch tuyến
@njit(cache=True)
def route(H, step, sx, sz, gx, gz, moves, gmax):
    n = H.shape[0]; D = moves.shape[0]
    INF = 1e18
    dist = np.full(n * n * D, INF); prev = np.full(n * n * D, -1, np.int64)
    heap = [(0.0, np.int64(0))]; heap.pop()
    for d in range(D):
        k = (sz * n + sx) * D + d; dist[k] = 0.0; heapq.heappush(heap, (0.0, np.int64(k)))
    ang = np.arctan2(moves[:, 1].astype(np.float64), moves[:, 0].astype(np.float64))
    while heap:
        c, k = heapq.heappop(heap)
        if c > dist[k]: continue
        d = k % D; q = k // D; x = q % n; z = q // n
        if x == gx and z == gz: return prev, k
        h0 = H[z, x]
        for e in range(D):
            da = abs(ang[e] - ang[d]); da = min(da, 2 * math.pi - da)
            if da > 1.2 and c > 0: continue
            X = x + moves[e, 0]; Z = z + moves[e, 1]
            if X < 3 or Z < 3 or X >= n - 3 or Z >= n - 3: continue
            L = math.hypot(moves[e, 0], moves[e, 1]) * step
            # đi qua giữa chặng cũng phải bám mặt đất (tránh nhảy qua khe sâu)
            hm = H[z + moves[e, 1] // 2, x + moves[e, 0] // 2]
            h1 = H[Z, X]; g = (h1 - h0) / L
            bump = abs(hm - (h0 + h1) * 0.5) / L
            over = max(0.0, abs(g) - gmax)
            down = max(0.0, -g)
            gxn = (H[Z, X + 1] - H[Z, X - 1]) / (2 * step); gzn = (H[Z + 1, X] - H[Z - 1, X]) / (2 * step)
            side = min(1.6, math.hypot(gxn, gzn))
            w = L * (1 + 420 * over * over + 26 * over + 2.2 * down + 5.0 * bump + 0.55 * side * side) + 34 * da * da * (1.0 if da < 0.7 else 2.2)
            nk = (Z * n + X) * D + e
            if c + w < dist[nk]:
                dist[nk] = c + w; prev[nk] = k; heapq.heappush(heap, (c + w, np.int64(nk)))
    return prev, -1


def resample(P, ds):
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    n = max(2, int(round(s[-1] / ds)) + 1); t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])], 1)


def radius(P):
    a, b = P[1:-1] - P[:-2], P[2:] - P[1:-1]
    da = np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1))
    return np.r_[1e4, np.hypot(*a.T) / np.maximum(np.abs(da), 1e-5), 1e4]


def smooth_line(P, rmin, sgs=(5.0, 3.0, 2.0)):
    P = resample(P, 4.0); A, B = P[0].copy(), P[-1].copy()
    for sg in sgs:
        Q = np.stack([gaussian_filter1d(P[:, i], sg, mode='nearest') for i in (0, 1)], 1); P = resample(Q, 4.0)
    for _ in range(2500):  # chỗ nào còn gắt hơn rmin thì nới riêng chỗ đó
        R = radius(P); bad = R < rmin
        if not bad.any(): break
        w = gaussian_filter1d(bad.astype(float), 3) ; w = np.minimum(1, w * 3)[:, None]
        L = P.copy(); L[1:-1] = (P[:-2] + P[2:]) / 2
        P = P + (L - P) * w * 0.9
        # giữ khoảng cách điểm đều, và đẩy cua phình ra để không bị rút ngắn mất
        if _ % 10 == 9: P = resample(P, 4.0)
    return resample(P, 4.0)


GMAX = 0.10  # dốc lớn nhất cho đường đèo


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('site'); ap.add_argument('--preview'); a = ap.parse_args()
    S = SITES[a.site]; dem = Dem(S['lat'], S['lon'])
    H = dem.grid(S['half'], CELL); far = dem.grid(FAR_HALF, FAR_CELL); n = H.shape[0]
    road_file = os.path.join(HERE, 'data', f'road_{a.site}.json')
    at = lambda P, G=H: map_coordinates(G, [(P[:, 1] + S['half']) / CELL, (P[:, 0] + S['half']) / CELL], order=1, mode='nearest')
    if os.path.exists(road_file):
        src = json.load(open(road_file)); P = np.array([dem.xz(*q) for q in src['points']]); source = src.get('source', 'tuyến thật')
        P = smooth_line(P, S.get('rmin', 11.0), S.get('sg', (5.0, 3.0, 2.0)))
    else:
        step = 20.0; G = dem.grid(S['half'], step)
        mv = [(i, j) for i in range(-3, 4) for j in range(-3, 4) if (i or j) and math.gcd(i, j) == 1 and max(abs(i), abs(j)) >= 2] + [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]
        mv = np.array(mv, np.int64); q = lambda p: [int(round((v + S['half']) / step)) for v in dem.xz(*p)]
        (sx, sz), (gx, gz) = q(S['start']), q(S['goal'])
        prev, k = route(G.astype(np.float64), step, sx, sz, gx, gz, mv, 0.070)
        if k < 0: sys.exit('Không vạch được tuyến')
        pts, m = [], G.shape[0]
        while k >= 0: c = k // len(mv); pts.append((c % m * step - S['half'], c // m * step - S['half'])); k = prev[k]
        P = smooth_line(np.array(pts[::-1], float), 15.0); source = 'tự vạch theo địa hình thật'
    # trắc dọc: nền đường thật cắt qua mũi núi và đắp qua khe, nên làm mượt dài ~100 m rồi khóa dốc.
    # Trung bình của hai bao Lipschitz (trên/dưới) cho dốc ĐÚNG không quá GMAX trên cả tuyến, không cần lặp.
    g = at(P); y = gaussian_filter1d(g, S.get('ys', 24), mode='nearest'); lim = S.get('gmax', GMAX) * 4.0; k = np.arange(len(y)) * lim
    up = np.minimum(np.minimum.accumulate(y - k) + k, np.minimum.accumulate((y + k)[::-1])[::-1] - k)
    dn = np.maximum(np.maximum.accumulate(y + k) - k, np.maximum.accumulate((y - k)[::-1])[::-1] + k)
    y = gaussian_filter1d((up + dn) / 2, min(7, S.get('ys', 24) / 2.5), mode='nearest')
    y0 = math.floor(y.min() - 12)
    R = radius(P); grade = np.gradient(y, 4.0)
    ln = (len(P) - 1) * 4.0
    print(f'{S["name"]}: {source}; dài {ln/1000:.2f} km, cao {y[0]:.0f}→{y[-1]:.0f} m, dốc TB {abs(y[-1]-y[0])/ln*100:.1f} %, lớn nhất {np.abs(grade).max()*100:.1f} %, R nhỏ nhất {R.min():.0f} m, đào/đắp lớn nhất {np.abs(y-g).max():.0f} m; y0 {y0}; lệch >8 m: {(np.abs(y - g) > 8).mean()*100:.1f} % tuyến')

    q16 = lambda A, lo, hi: np.clip(np.round((A - lo) / (hi - lo) * 65535), 0, 65535).astype('<u2')
    delta = lambda A: np.diff(A.astype(np.int32), axis=1, prepend=0).astype('<i4')
    lo, hi, flo, fhi = float(H.min()), float(H.max()), float(far.min()), float(far.max())
    out = os.path.join(ROOT, 'assets', 'data', f'mt_{a.site}.bin')
    with open(out, 'wb') as f:
        f.write(q16(H, lo, hi).tobytes()); f.write(q16(far, flo, fhi).tobytes())
        f.write(np.stack([P[:, 0], y - y0, P[:, 1]], 1).astype('<f4').tobytes())
    pads = []
    if 'pad' in S:  # sân bằng ở cuối đường: [x, z, bán kính, cao độ]
        T = P[-1] - P[-4]; T /= np.hypot(*T); c = P[-1] + T * S['pad']; pads = [[round(float(c[0]), 2), round(float(c[1]), 2), S['pad'] + 6.0, round(float(y[-1] - y0), 2)]]
    meta = dict(version=1, name=S['name'], source=source, attribution='Độ cao: Copernicus DEM GLO-30 © DLR e.V. 2010–2014, © Airbus Defence and Space GmbH 2014–2018, do EU và ESA cung cấp',
                lon=S['lon'], lat=S['lat'], y0=y0, near=dict(n=n, cell=CELL, half=S['half'], lo=lo, hi=hi), far=dict(n=far.shape[0], cell=FAR_CELL, half=FAR_HALF, lo=flo, hi=fhi),
                road=dict(n=len(P), ds=round(ln / (len(P) - 1), 4), **({'halfW': S['halfW']} if 'halfW' in S else {})), **({'pads': pads} if pads else {}))
    json.dump(meta, open(out.replace('.bin', '.json'), 'w'), ensure_ascii=False)
    print(out, os.path.getsize(out) // 1024, 'KB')
    if a.preview:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        gz, gx = np.gradient(H, CELL); sh = np.clip((gx * .7 + gz * .7 + 1) / np.sqrt(1 + gx * gx + gz * gz) / 1.4, 0, 1)
        fig, ax = plt.subplots(1, 2, figsize=(17, 9), gridspec_kw=dict(width_ratios=[1.3, 1])); h = S['half']
        ax[0].imshow(sh, cmap='gray', extent=[-h, h, h, -h]); ax[0].imshow(H, cmap='terrain', alpha=.5, extent=[-h, h, h, -h]); ax[0].plot(P[:, 0], P[:, 1], 'r', lw=1.6)
        m = 300; ax[0].set_xlim(P[:, 0].min() - m, P[:, 0].max() + m); ax[0].set_ylim(P[:, 1].max() + m, P[:, 1].min() - m)
        s = np.arange(len(P)) * 4; ax[1].plot(s, y, 'r'); ax[1].plot(s, g, 'g', lw=.6); plt.tight_layout(); plt.savefig(a.preview, dpi=75)


main()
