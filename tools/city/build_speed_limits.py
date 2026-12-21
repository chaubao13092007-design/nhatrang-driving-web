# -*- coding: utf-8 -*-
"""[PHASE 8] Giới hạn tốc độ cho từng đoạn đường Nha Trang + vị trí cắm biển P.127.

Đọc tools/city/data/osm_nhatrang.json.gz (cùng nguồn với build_city.py), ghi
assets/data/nt_speed_limits.json để src/vn_signage.js dùng:
  - HUD góc bản đồ nhỏ hiện tốc độ tối đa của đoạn đường xe đang chạy;
  - biển P.127 "Tốc độ tối đa cho phép" (QCVN 41:2024/BGTVT) cắm ở đầu các đoạn có biển thật.

Cách lấy tốc độ cho mỗi đoạn (đối với xe ô tô con như Vios):
  1. OSM có `maxspeed:motorcar` (riêng ô tô) → dùng số đó; không thì `maxspeed`.
     `maxspeed:advisory` chỉ là tốc độ KHUYẾN NGHỊ, không phải giới hạn luật → bỏ qua.
  2. Không có thẻ → mặc định trong khu vực đông dân cư theo Thông tư 38/2024/TT-BGTVT,
     Điều 6 khoản 1, Bảng 1 (hiệu lực 01/01/2025, đã đối chiếu bản gốc đăng trên
     datafiles.chinhphu.vn/cpp/files/vbpq/2024/11/38-bgtvt.pdf):
        60 km/h: đường đôi (có dải phân cách giữa); đường một chiều có từ 2 làn xe cơ giới trở lên
        50 km/h: đường hai chiều (không dải phân cách); đường một chiều có 1 làn xe cơ giới
     Toàn bộ vùng dữ liệu là nội thành TP. Nha Trang nên coi là khu vực đông dân cư.

Biển vật lý chỉ cắm ở đoạn có thẻ OSM thật (luật mặc định không cần biển), mỗi chiều xe chạy:
ở đầu chuỗi đoạn cùng tốc độ, và cắm lại sau nút giao với đường lớn nếu cách biển trước ≥ 250 m.

Chạy (Windows, theo Quy tắc 1):  uv run --with shapely --with pyproj --with numpy python tools/city/build_speed_limits.py
Linux/macOS:                      python3 tools/city/build_speed_limits.py   (cần shapely, pyproj, numpy)
build_city.py cũng tự gọi script này ở cuối, nên dựng lại cả thành phố là dữ liệu tốc độ cập nhật theo.
Không sửa GLB hay nt_city.json. Dữ liệu © OpenStreetMap contributors, ODbL.
"""
import json
import math
import os
import struct
import sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from shapely.geometry import LineString, Point, Polygon, box  # noqa: E402
from shapely.ops import unary_union  # noqa: E402
from shapely.prepared import prep  # noqa: E402
from shapely.strtree import STRtree  # noqa: E402

from osmdata import OSM  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
CITY_JSON = os.path.join(ROOT, 'assets', 'data', 'nt_city.json')
GEN_BIN = os.path.join(ROOT, 'assets', 'data', 'nt_gen_houses.bin')
OUT_JSON = os.path.join(ROOT, 'assets', 'data', 'nt_speed_limits.json')

# Thông tư 38/2024/TT-BGTVT, Điều 6 khoản 1, Bảng 1 — trong khu vực đông dân cư
TT38_DONG_DAN_CU = {'doi_hoac_1chieu_2lan': 60, 'hai_chieu_hoac_1chieu_1lan': 50}

# Loại đường ô tô chạy được (giống build_city.DRIVE, chép lại để không phải nạp cả build_city)
DRIVE = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street',
         'service', 'track', 'road', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link'}
MAJOR = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary'}
# Đường dịch vụ không phải "đường" đúng nghĩa (lối vào nhà, lối trong bãi xe) → không đưa vào HUD
SKIP_SERVICE = {'parking_aisle', 'driveway', 'drive-through'}
# Bề rộng lòng đường mặc định (m) — CÙNG bảng với build_city.py (W1 một chiều, W2 hai chiều)
W2 = {'motorway': 22, 'trunk': 16, 'primary': 15, 'secondary': 12, 'tertiary': 9, 'unclassified': 7, 'residential': 6,
      'living_street': 5, 'service': 4.0, 'track': 3.5, 'road': 6}
W1 = {'motorway': 11, 'trunk': 9, 'primary': 8, 'secondary': 7, 'tertiary': 6, 'unclassified': 5, 'residential': 4.5,
      'living_street': 4, 'service': 3.5, 'track': 3.5, 'road': 4.5}
LANE_W = 3.25        # bề rộng 1 làn xe cơ giới đô thị (m) để suy số làn khi OSM thiếu `lanes`
SIGN_GAP = 250.0     # khoảng cách tối thiểu giữa 2 biển liên tiếp cùng chiều (m)
SIGN_FILL = 600.0    # đoạn dài không có nút giao lớn (vd. làn bờ biển Trần Phú): nhắc lại biển sau ~600 m
SIGN_IN = 12.0       # biển đặt cách điểm bắt đầu đoạn (nút giao) bao nhiêu mét
SIGN_OUT = 1.1       # biển đặt cách mép lòng đường bao nhiêu mét (trên vỉa hè)
SIMPLIFY = 0.4       # sai số đơn giản hoá đường (m) cho file JSON gọn


def log(*a):
    print('[speed]', *a, flush=True)


def fnum(s):
    if s is None:
        return None
    try:
        return float(str(s).replace(',', '.').split(';')[0].strip().split(' ')[0].replace('m', ''))
    except ValueError:
        return None


def parse_kmh(s):
    """'60' → 60; '30 mph' → 48; 'signals'/'none'/rác → None."""
    if s is None:
        return None
    s = str(s).strip().lower().split(';')[0]
    mph = 'mph' in s
    try:
        v = float(s.replace('mph', '').replace('km/h', '').strip())
    except ValueError:
        return None
    if mph:
        v *= 1.609344
    v = int(round(v))
    return v if 3 <= v <= 130 else None


def road_width(t, base, oneway, lanes):
    w = fnum(t.get('width'))
    if w is not None and 1.5 <= w <= 40:
        return w
    if lanes and base in ('trunk', 'primary', 'secondary', 'tertiary'):
        return lanes * 3.5 + (0.5 if lanes <= 3 else 0.0)
    if lanes:
        return lanes * 3.0
    w = (W1 if oneway else W2).get(base, 5.0)
    if t.get('highway', '').endswith('_link'):
        w = 5.5 if oneway else 7.0
    return w


def read_gen_houses():
    """Mặt bằng các nhà ống phát sinh (toạ độ game x, z) từ nt_gen_houses.bin (định dạng ghi trong nt_city.json)."""
    out = []
    if not os.path.isfile(GEN_BIN):
        return out
    with open(GEN_BIN, 'rb') as f:
        b = f.read()
    if b[:4] != b'NTGH':
        return out
    _ver, cnt = struct.unpack('<HI', b[4:10])
    off = 10
    for _ in range(cnt):
        ox, oz, ux, uz, w, d, _h, _c, _fl = struct.unpack('<ffffHHHBB', b[off:off + 24])
        off += 24
        w /= 100.0
        d /= 100.0
        dx, dz = uz, -ux  # hướng chiều sâu (vào trong ô phố)
        out.append([(ox, oz), (ox + ux * w, oz + uz * w), (ox + ux * w + dx * d, oz + uz * w + dz * d), (ox + dx * d, oz + dz * d)])
    return out


class Way:
    __slots__ = ('wid', 'nodes', 'tags', 'hw', 'name', 'oneway', 'rev', 'lanes', 'width', 'line',
                 'limit', 'src', 'dual', 'lanes_used', 'bridge')


def main():
    osm = OSM()
    with open(CITY_JSON, encoding='utf-8') as f:
        city = json.load(f)
    bb = city['bbox']
    # Vùng dữ liệu theo toạ độ OSM phẳng (y bắc = -Z game)
    BBR = box(bb['x0'] - bb['ring'], -bb['z1'] - bb['ring'], bb['x1'] + bb['ring'], -bb['z0'] + bb['ring'])

    ways = []
    for wid, (nds, t) in osm.ways.items():
        hw = t.get('highway')
        if hw not in DRIVE or t.get('area') == 'yes' or t.get('tunnel') not in (None, 'no'):
            continue
        if hw == 'service' and t.get('service') in SKIP_SERVICE:
            continue
        if t.get('access') in ('private', 'no') or t.get('motor_vehicle') == 'no' or t.get('motorcar') == 'no':
            continue
        ln = osm.way_line(wid)
        if ln is None or not ln.intersects(BBR):
            continue
        w = Way()
        w.wid, w.nodes, w.tags, w.line = wid, [n for n in nds if n in osm.xy], t, ln
        w.hw = hw.replace('_link', '')
        w.name = t.get('name', '')
        ow = t.get('oneway')
        w.oneway = ow in ('yes', '1', '-1', 'true') or t.get('junction') in ('roundabout', 'circular')
        w.rev = ow == '-1'
        w.lanes = fnum(t.get('lanes'))
        w.width = road_width(t, w.hw, w.oneway, w.lanes)
        w.bridge = t.get('bridge') not in (None, 'no')
        w.dual = False
        ways.append(w)
    log('Đoạn đường ô tô trong vùng:', len(ways))

    # ---- Đường đôi: đoạn một chiều có một đoạn một chiều khác cùng tên chạy ngược chiều, cách ≤ 40 m ----
    by_name = defaultdict(list)
    for w in ways:
        if w.oneway and w.name and not w.tags.get('junction'):
            by_name[w.name.strip().lower()].append(w)

    def heading(w, frac=0.5):
        L = w.line.length
        a = w.line.interpolate(max(0.0, frac * L - 3))
        b = w.line.interpolate(min(L, frac * L + 3))
        dx, dy = b.x - a.x, b.y - a.y
        n = math.hypot(dx, dy) or 1.0
        s = -1.0 if w.rev else 1.0
        return dx / n * s, dy / n * s

    for nm, ws in by_name.items():
        if len(ws) < 2:
            continue
        tree = STRtree([w.line for w in ws])
        for w in ws:
            mid = w.line.interpolate(0.5, normalized=True)
            hx, hy = heading(w)
            for j in tree.query(mid.buffer(40.0)):
                o = ws[int(j)]
                if o is w:
                    continue
                d = o.line.project(mid)
                p = o.line.interpolate(d)
                if p.distance(mid) > 40.0:
                    continue
                L = o.line.length
                frac = d / L if L > 0 else 0.5
                ox, oy = heading(o, frac)
                if hx * ox + hy * oy < -0.7:
                    w.dual = True
                    break

    # ---- Gán tốc độ ----
    src_count = Counter()
    for w in ways:
        t = w.tags
        v = parse_kmh(t.get('maxspeed:motorcar')) or parse_kmh(t.get('maxspeed'))
        if w.oneway:
            # số làn suy từ bề rộng: 5,5 m (nhánh rẽ) → 1 làn; 6 m trở lên → 2 làn
            w.lanes_used = int(w.lanes) if w.lanes else max(1, int(w.width / LANE_W + 0.25))
        else:
            w.lanes_used = int(w.lanes) if w.lanes else 0
        if v is not None:
            w.limit, w.src = v, 'osm'
        elif w.dual or (w.oneway and w.lanes_used >= 2):
            w.limit, w.src = TT38_DONG_DAN_CU['doi_hoac_1chieu_2lan'], 'tt38'
        else:
            w.limit, w.src = TT38_DONG_DAN_CU['hai_chieu_hoac_1chieu_1lan'], 'tt38'
        src_count[(w.src, w.limit)] += 1
    log('Tốc độ theo nguồn:', dict(sorted(src_count.items())))
    # Vì sao 94 chứ không phải 105 (số way có thẻ `maxspeed` trong file OSM, đếm lại 2026-12-21):
    #   105 way có `maxspeed` − 14 là đường ray tàu hoả (railway, không có highway: tốc độ tàu) − 1 cấm ô tô
    #   (access/motorcar) = 90, cộng 4 way chỉ có `maxspeed:motorcar` = 94. Ngoài ra 8 way chỉ có `maxspeed:advisory`
    #   (tốc độ khuyến nghị, không phải giới hạn luật) bị bỏ qua có chủ ý.
    log('Đoạn có maxspeed OSM:', sum(1 for w in ways if w.src == 'osm'),
        '— đường đôi phát hiện:', sum(1 for w in ways if w.dual))

    # ---- Biển P.127 vật lý ----
    node_ways = defaultdict(list)
    for w in ways:
        for n in w.nodes:
            node_ways[n].append(w)

    # mặt đường để tránh cắm biển giữa lòng đường khác
    road_area = unary_union([w.line.buffer(w.width / 2, quad_segs=2) for w in ways if w.hw != 'service'])
    road_area_p = prep(road_area)

    # vật cản: nhà OSM + nhà ống phát sinh (nt_gen_houses.bin) — biển không được mọc trong nhà
    obstacles = [g for _, g, _t in osm.areas(lambda t: 'building' in t)]
    obstacles = [Polygon([(x, -z) for x, z in P]) for P in read_gen_houses()] + obstacles
    obs_tree = STRtree(obstacles)

    def blocked(pt):
        return any(obstacles[int(j)].distance(pt) < 0.5 for j in obs_tree.query(pt.buffer(0.6)))

    # gần cầu cao (dốc lên cầu) mặt đất không còn ở độ cao vỉa hè → không cắm biển
    bridge_lines = [LineString([(b['a'][0], -b['a'][1]), (b['b'][0], -b['b'][1])]) for b in city.get('bridges', [])]

    def near_bridge(pt):
        return any(bl.distance(pt) < 70.0 for bl in bridge_lines)

    skipped = [0]

    def directed_runs():
        """Các chiều xe chạy của đoạn có thẻ OSM: (way, nodes theo chiều chạy)."""
        for w in ways:
            if w.src != 'osm' or len(w.nodes) < 2:
                continue
            seq = list(reversed(w.nodes)) if w.rev else list(w.nodes)
            yield w, seq
            if not w.oneway:
                yield w, list(reversed(seq))

    def is_major_junction(n, w):
        others = [o for o in node_ways[n] if o is not w]
        return any(o.hw in MAJOR and o.name != w.name for o in others)

    def upstream_limit(n, w, seq_first_dir):
        """Tốc độ của đoạn đổ vào nút n theo cùng hướng (đường cùng tên/nối tiếp)."""
        best = None
        for o in node_ways[n]:
            if o is w:
                continue
            # o phải đi VÀO n: n là nút cuối theo chiều chạy của o (hoặc o hai chiều)
            oseq = list(reversed(o.nodes)) if o.rev else o.nodes
            enters = oseq[-1] == n or (not o.oneway and oseq[0] == n)
            if not enters:
                continue
            same = (o.name and o.name == w.name) or o.tags.get('ref') and o.tags.get('ref') == w.tags.get('ref')
            if same:
                return o.limit
            if best is None:
                best = o.limit
        return None if best is None else -best  # âm = chỉ có đường khác tên đổ vào

    signs = []
    placed = []  # (x, y, hx, hy) để giữ khoảng cách SIGN_GAP theo cùng hướng

    def too_close(x, y, hx, hy, limit, gap=SIGN_GAP):
        for (px, py, qx, qy, lim) in placed:
            if lim == limit and hx * qx + hy * qy > 0.7 and math.hypot(px - x, py - y) < gap:
                return True
        return False

    def point_at(pts, dist):
        """Điểm và hướng chạy (đơn vị) cách đầu đường gấp khúc `dist` mét."""
        acc = 0.0
        for i in range(len(pts) - 1):
            (ax, ay), (bx, by) = pts[i], pts[i + 1]
            L = math.hypot(bx - ax, by - ay)
            if L < 1e-6:
                continue
            if acc + L >= dist:
                tt = (dist - acc) / L
                return ax + (bx - ax) * tt, ay + (by - ay) * tt, (bx - ax) / L, (by - ay) / L
            acc += L
        return None

    def place(w, seq, start_idx, alongs=None, gap=SIGN_GAP):
        """Cắm biển cách nút seq[start_idx] ~SIGN_IN m theo chiều chạy, ở lề phải, không đè nhà / lòng đường khác."""
        pts = [osm.xy[n] for n in seq[start_idx:]]
        for along in (alongs or (SIGN_IN, SIGN_IN + 6, SIGN_IN + 12, SIGN_IN - 5, SIGN_IN + 20)):
            r = point_at(pts, along)
            if r is None:
                continue
            px, py, hx, hy = r
            # lề phải theo chiều chạy: pháp tuyến (hy, -hx) trong hệ (x đông, y bắc)
            nx, ny = hy, -hx
            for out in (SIGN_OUT, 0.6, 1.8, 2.6):
                off = w.width / 2 + out
                sx, sy = px + nx * off, py + ny * off
                pt = Point(sx, sy)
                if road_area_p.contains(pt) or blocked(pt) or near_bridge(pt):
                    continue
                if too_close(sx, sy, hx, hy, w.limit, gap):
                    return False
                placed.append((sx, sy, hx, hy, w.limit))
                # Game: X = x, Z = -y. Mặt biển quay về phía xe đang tới = ngược hướng chạy.
                fx, fz = -hx, hy
                yaw = math.atan2(fx, fz)
                signs.append([round(sx, 2), round(-sy, 2), round(yaw, 3), int(w.limit), 'P.127'])
                return True
        skipped[0] += 1
        return False

    for w, seq in directed_runs():
        if w.bridge or w.line.length < SIGN_IN + 4:
            continue
        up = upstream_limit(seq[0], w, True)
        start_of_run = up is None or up != w.limit   # đầu chuỗi / đổi tốc độ / đường khác tên đổ vào
        if start_of_run or is_major_junction(seq[0], w):
            place(w, seq, 0)
        # nút giao lớn ở giữa đoạn dài
        for k in range(1, len(seq) - 1):
            if is_major_junction(seq[k], w):
                place(w, seq, k)
    # lượt 2: lấp chỗ trống trên chuỗi đoạn dài (mỗi chiều) — nhắc lại biển nếu ~600 m chưa có biển nào cùng chiều
    for w, seq in directed_runs():
        if w.bridge:
            continue
        L = sum(math.hypot(osm.xy[b][0] - osm.xy[a][0], osm.xy[b][1] - osm.xy[a][1]) for a, b in zip(seq[:-1], seq[1:]))
        d = SIGN_IN
        while d < L - 4:
            place(w, seq, 0, alongs=(d, d + 8, d + 16), gap=SIGN_FILL)
            d += 150.0

    log('Biển P.127 cắm:', len(signs), Counter(s[3] for s in signs), '— bỏ vì không có chỗ đứng:', skipped[0])

    # ---- Xuất ----
    out_ways = []
    for w in ways:
        g = w.line.simplify(SIMPLIFY)
        coords = list(g.coords)
        if w.rev:
            coords.reverse()  # luôn lưu theo chiều được phép chạy
        flat = []
        for x, y in coords:
            flat += [round(x, 1), round(-y, 1)]
        src = 0 if w.src == 'osm' else 1
        flags = (1 if w.oneway else 0) | (2 if w.dual else 0)
        out_ways.append([w.limit, src, flags, round(w.width, 1), w.name, flat])

    out = {
        'version': 1,
        'attribution': '© OpenStreetMap contributors (ODbL 1.0) — https://www.openstreetmap.org/copyright',
        'law': {
            'default': 'Thông tư 38/2024/TT-BGTVT, Điều 6 khoản 1, Bảng 1 (khu vực đông dân cư), hiệu lực 01/01/2025',
            'dual_or_oneway_2plus_lanes_kmh': TT38_DONG_DAN_CU['doi_hoac_1chieu_2lan'],
            'two_way_or_oneway_1_lane_kmh': TT38_DONG_DAN_CU['hai_chieu_hoac_1chieu_1lan'],
            'signs': 'QCVN 41:2024/BGTVT — P.127 "Tốc độ tối đa cho phép" (biển tròn nền trắng viền đỏ, số đen)',
            'zone_note': 'Toàn vùng dữ liệu = nội thành TP. Nha Trang → khu vực đông dân cư',
        },
        'format': {
            'ways': '[limit_kmh, source (0 = OSM maxspeed, 1 = mặc định TT38), flags (1 = một chiều, 2 = đường đôi), '
                    'bề rộng lòng đường m, tên, [x0, z0, x1, z1, ...] toạ độ game theo chiều được phép chạy]',
            'signs': '[x, z, yaw (rad, mặt biển nhìn về hướng +Z cục bộ), limit_kmh, mã biển]',
        },
        'stats': {
            'ways': len(out_ways),
            'osm_maxspeed_ways': sum(1 for w in ways if w.src == 'osm'),
            'default_ways': sum(1 for w in ways if w.src == 'tt38'),
            'dual_carriageway_ways': sum(1 for w in ways if w.dual),
            'by_limit': {str(k): v for k, v in sorted(Counter(w.limit for w in ways).items())},
            'signs': len(signs),
        },
        'ways': out_ways,
        'signs': signs,
    }
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    log('Ghi', os.path.relpath(OUT_JSON, ROOT), os.path.getsize(OUT_JSON) // 1024, 'KB')
    return out


if __name__ == '__main__':
    main()
