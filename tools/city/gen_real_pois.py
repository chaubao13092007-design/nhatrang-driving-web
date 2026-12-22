# -*- coding: utf-8 -*-
"""Generate real-world Nha Trang POI signboards, zone mask, and custom 3D landmark specs
directly from tools/city/data/osm_nhatrang.json.gz (© OpenStreetMap contributors, ODbL).

Outputs:
  - assets/textures/NT_ZoneMask.png   (256x256 RGBA PNG: R=shopfront corridor, G=hotel/glass podium, B=institutional/suppress)
  - assets/data/nt_real_pois.json     (bounds, real OSM signboards snapped to roads, exact 3D landmark footprints)
"""
import json
import math
import os
import re
import struct
import sys
import zlib
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
PYDEPS = r'C:\Users\chaub\.gemini\antigravity\brain\1963eff0-98d7-441a-88a3-d412bb5778ef\scratch\pydeps'
if os.path.isdir(PYDEPS) and PYDEPS not in sys.path:
    sys.path.append(PYDEPS)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import numpy as np
from osmdata import OSM
from build_city import road_from_tags
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree

REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_JSON = os.path.join(REPO, 'assets', 'data', 'nt_real_pois.json')
OUT_MASK = os.path.join(REPO, 'assets', 'textures', 'NT_ZoneMask.png')

BBOX_LL = (12.215, 109.160, 12.272, 109.215)
MASK_W = 256
MASK_H = 256

DRIVE_MAJOR = {'trunk', 'primary', 'secondary', 'tertiary'}
DRIVE_ALL = DRIVE_MAJOR | {'unclassified', 'residential', 'living_street', 'pedestrian'}

# Custom 3D landmark specs: (key, type, osm_id, label, height_m, floors, style)
LANDMARK_SPECS = [
    ('nha_tho_chinh_toa', 'way', 162818208, 'NHÀ THỜ NÚI', 38.0, 1, 'cathedral'),
    ('thap_po_nagar', 'way', 146780347, 'THÁP BÀ PO NAGAR', 23.0, 1, 'ponagar'),
    ('chua_long_son', 'way', 196896036, 'CHÙA LONG SƠN', 24.0, 1, 'longson'),
    ('cho_dam', 'rel', 21159862, 'CHỢ ĐẦM', 14.5, 2, 'chodam'),
    ('muong_thanh_luxury', 'way', 232453953, 'MƯỜNG THANH LUXURY', 166.1, 48, 'muongthanh'),
    ('panorama_nt', 'way', 776807565, 'PANORAMA NHA TRANG', 156.6, 39, 'panorama'),
    ('havana_nt', 'way', 650959856, 'HAVANA NHA TRANG', 146.0, 41, 'havana'),
    ('citadines_nt', 'way', 232453945, 'CITADINES BAYFRONT', 78.0, 22, 'citadines'),
    ('sheraton_nt', 'way', 206245067, 'SHERATON NHA TRANG', 115.1, 30, 'sheraton'),
    ('intercontinental_nt', 'way', 267171701, 'INTERCONTINENTAL', 74.0, 19, 'intercon'),
    ('nhatrang_center', 'way', 650959852, 'NHA TRANG CENTER', 72.0, 19, 'ntcenter'),
    ('vinpearl_bf', 'way', 650939315, 'VINPEARL BEACHFRONT', 120.0, 41, 'vinpearl'),
    ('vincom_tn', 'way', 776810945, 'VINCOM PLAZA', 20.0, 4, 'vincom'),
    ('lotte_mart', 'way', 753496267, 'LOTTE MART', 14.5, 2, 'lottemart'),
    # 5 công trình mặt đường Trần Phú xác nhận trực tiếp từ 9 video TikTok
    ('novotel_nt', 'way', 232453983, 'NOVOTEL', 68.0, 18, 'novotel'),
    ('starcity_nt', 'way', 473947870, 'STARCITY', 78.0, 21, 'starcity'),
    ('the_costa_nt', 'way', 208414282, 'THE COSTA', 104.0, 29, 'thecosta'),
    ('nt_lodge', 'way', 207742944, 'NHA TRANG LODGE', 52.0, 14, 'ntlodge'),
    ('muong_thanh_kh', 'way', 776829600, 'MƯỜNG THANH KHÁNH HÒA', 138.0, 40, 'muongthanh'),
]

EXCLUDE_BLD_IDS = {
    162818208, -21159862, 146780347, 196896036, 232453953, 776807565, 650959856,
    232453945, 206245067, 267171701, 650959852, 650939315,
    776810945, 753496267,
    232453983, 473947870, 208414282, 207742944, 776829600,
}


def write_png_rgba(path, rgba_u8):
    h, w, c = rgba_u8.shape
    assert c == 4
    raw = b''.join(b'\x00' + rgba_u8[y].tobytes() for y in range(h))
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xffffffff
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', crc)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(png)


def clean_label(name):
    s = re.sub(r'\s+', ' ', (name or '').strip())
    s = re.sub(r'^(CÔNG TY|CTY|CHI NHÁNH|VĂN PHÒNG|HỆ THỐNG)\s+(TNHH|CỔ PHẦN|CP)?\s*', '', s, flags=re.I)
    s = s.replace('Thế Giới Di Động', 'THẾ GIỚI DI ĐỘNG')
    if len(s) > 26:
        for sep in (' - ', ' – ', ' | ', ', '):
            if sep in s:
                s = s.split(sep)[0].strip()
                break
    if len(s) > 26:
        s = s[:25].rstrip() + '…'
    return s


def classify_poi(tags):
    name = (tags.get('name') or '').strip()
    brand = (tags.get('brand') or '').strip()
    low = (name + ' ' + brand).lower()
    shop = (tags.get('shop') or '').lower()
    am = (tags.get('amenity') or '').lower()
    tou = (tags.get('tourism') or '').lower()
    bld = (tags.get('building') or '').lower()
    off = (tags.get('office') or '').lower()
    his = (tags.get('historic') or '').lower()

    # Specific real brands first (authentic corporate colors)
    brand_rules = [
        (('highlands',), 'highlands', 100),
        (('phúc long', 'phuc long'), 'phuclong', 100),
        (('the coffee house',), 'tch', 95),
        (('trung nguyên', 'trung nguyen'), 'trungnguyen', 95),
        (('starbucks',), 'starbucks', 95),
        (('circle k',), 'circlek', 98),
        (('winmart', 'vinmart'), 'winmart', 98),
        (('gs25',), 'gs25', 96),
        (('bách hóa xanh', 'bach hoa xanh'), 'bhx', 96),
        (('lotte mart', 'lottemart'), 'lottemart', 105),
        (('vincom',), 'vincom', 105),
        (('thế giới di động', 'the gioi di dong', 'tgdd'), 'tgdd', 96),
        (('fpt shop', 'fptshop'), 'fpt', 95),
        (('điện máy xanh', 'dien may xanh'), 'dmx', 95),
        (('vietcombank', 'vcb'), 'vcb', 98),
        (('techcombank',), 'tcb', 96),
        (('bidv',), 'bidv', 96),
        (('mb bank', 'mbbank', 'ngân hàng quân đội'), 'mb', 94),
        (('agribank',), 'agri', 95),
        (('acb', 'á châu'), 'acb', 94),
        (('sacombank',), 'sacom', 94),
        (('vietinbank',), 'vietin', 94),
        (('pharmacity',), 'pharmacity', 94),
        (('long châu', 'long chau'), 'longchau', 94),
        (('kfc', 'lotteria', 'jollibee', 'pizza hut', 'domino'), 'fastfood', 92),
        (('coopmart', 'co.opmart', 'go!', 'big c'), 'supermarket', 98),
    ]
    for kws, key, prio in brand_rules:
        if any(k in low for k in kws):
            return key, prio

    if am == 'bank' or 'ngân hàng' in low or 'bank' in low:
        return 'bank', 82
    if am == 'pharmacy' or shop == 'chemist' or 'nhà thuốc' in low:
        return 'pharmacy', 76
    if am in ('hospital', 'clinic') or bld == 'hospital' or 'bệnh viện' in low:
        return 'hospital', 92
    if am in ('university', 'college', 'school', 'kindergarten') or bld in ('university', 'school', 'college'):
        return 'school', 78
    if am == 'place_of_worship' or bld in ('church', 'temple', 'pagoda') or his:
        return 'religious', 86
    if am == 'marketplace' or shop == 'mall' or bld == 'mall':
        return 'mall', 90
    if tou in ('hotel', 'resort') or bld == 'hotel' or 'hotel' in low or 'khách sạn' in low:
        return 'hotel', 80
    if am == 'cafe' or 'coffee' in low or 'cà phê' in low or 'cafe' in low or 'trà sữa' in low:
        return 'cafe', 74
    if am in ('restaurant', 'fast_food', 'food_court', 'bar', 'pub') or 'phở' in low or 'hải sản' in low or 'bún' in low or 'quán' in low:
        return 'food', 72
    if shop in ('supermarket', 'convenience'):
        return 'supermarket', 75
    if shop in ('clothes', 'fashion', 'shoes', 'jewelry', 'beauty', 'hairdresser', 'spa') or 'spa' in low:
        return 'fashion', 65
    if shop in ('electronics', 'mobile_phone', 'computer'):
        return 'electronics', 68
    if shop:
        return 'shop', 55
    if off or am in ('police', 'townhall', 'courthouse', 'post_office'):
        return 'office', 70
    if tou in ('attraction', 'museum', 'viewpoint'):
        return 'tourism', 82
    return None, 0


def paint_disc(arr, ch, px, py, radius_px, val):
    h, w, _ = arr.shape
    r = max(1, int(math.ceil(radius_px)))
    x0, x1 = max(0, px - r), min(w - 1, px + r)
    y0, y1 = max(0, py - r), min(h - 1, py + r)
    r2 = radius_px * radius_px
    for yy in range(y0, y1 + 1):
        dy2 = (yy - py) * (yy - py)
        for xx in range(x0, x1 + 1):
            d2 = (xx - px) * (xx - px) + dy2
            if d2 <= r2:
                fall = 1.0 - math.sqrt(d2) / max(radius_px, 0.5) * 0.35
                nv = int(min(255, val * fall))
                if nv > arr[yy, xx, ch]:
                    arr[yy, xx, ch] = nv


def orient_rect(poly):
    mrr = poly.minimum_rotated_rectangle
    if mrr.is_empty or mrr.geom_type != 'Polygon':
        bx0, by0, bx1, by1 = poly.bounds
        return bx1 - bx0, by1 - by0, 0.0
    cs = list(mrr.exterior.coords)[:4]
    e0 = (cs[1][0] - cs[0][0], cs[1][1] - cs[0][1])
    e1 = (cs[2][0] - cs[1][0], cs[2][1] - cs[1][1])
    l0 = math.hypot(*e0)
    l1 = math.hypot(*e1)
    if l0 >= l1:
        w, d = l0, l1
        vx, vy = e0
    else:
        w, d = l1, l0
        vx, vy = e1
    # In game coords: X=east, Z=-y (south). Rotate local +X along (vx, -vy)
    yaw = math.atan2(vy, vx)
    return w, d, yaw


def main():
    osm = OSM()
    x0, y0 = osm.latlon_to_xy(BBOX_LL[0], BBOX_LL[1])
    x1, y1 = osm.latlon_to_xy(BBOX_LL[2], BBOX_LL[3])
    min_x, max_x = min(x0, x1), max(x0, x1)
    min_z, max_z = min(-y0, -y1), max(-y0, -y1)
    span_x, span_z = max_x - min_x, max_z - min_z
    print(f'[pois] bounds X=[{min_x:.1f}, {max_x:.1f}] Z=[{min_z:.1f}, {max_z:.1f}]')

    def to_px(gx, gz):
        # PNG row 0 = top (v=1 in Three.js if flipY=true? We set maskTex.flipY=false in JS -> row 0 = v=0 = min_z!)
        px = int((gx - min_x) / span_x * (MASK_W - 1))
        py = int((gz - min_z) / span_z * (MASK_H - 1))
        return max(0, min(MASK_W - 1, px)), max(0, min(MASK_H - 1, py))

    # Build road index for snapping signboards to nearest road edge facing the road
    road_lines = []
    road_meta = []
    for wid, (nds, t) in osm.ways.items():
        hw = (t.get('highway') or '').replace('_link', '')
        if hw in DRIVE_ALL:
            ln = osm.way_line(wid)
            if ln and ln.length >= 4.0:
                road_lines.append(ln)
                road_meta.append((hw, t.get('name', ''), t.get('oneway') in ('yes', '1', '-1', 'true'), road_from_tags(wid, ln, nds, t).width))
    road_tree = STRtree(road_lines)

    # 1. Build NT_ZoneMask.png (256x256 RGBA)
    # R = commercial shopfront allowed (0 = residential plain walls / alleys, 255 = real commercial street)
    # G = hotel / luxury tower / glass podium
    # B = institutional / religious / mall / landmark (suppress fake repeating shops!)
    mask = np.zeros((MASK_H, MASK_W, 4), dtype=np.uint8)
    mask[:, :, 3] = 255

    # Paint faint R ONLY along major road corridors near real OSM shops/amenities
    shop_pts = []
    for nid, (lat, lon, t) in osm.nodes.items():
        if not t:
            continue
        if any(k in t for k in ('shop', 'amenity', 'tourism', 'office', 'historic', 'building')):
            x, y = osm.xy[nid]
            gx, gz = x, -y
            if not (min_x <= gx <= max_x and min_z <= gz <= max_z):
                continue
            px, py = to_px(gx, gz)
            shop_k = t.get('shop') or ''
            am_k = t.get('amenity') or ''
            tou_k = t.get('tourism') or ''
            if shop_k or am_k in ('cafe', 'restaurant', 'fast_food', 'bank', 'pharmacy', 'food_court', 'bar', 'pub'):
                paint_disc(mask, 0, px, py, 2.2, 230)
                shop_pts.append((gx, gz))
            elif tou_k in ('hotel', 'resort', 'guest_house', 'apartment'):
                paint_disc(mask, 1, px, py, 1.9, 255)
            elif am_k in ('hospital', 'clinic', 'school', 'university', 'college', 'kindergarten', 'place_of_worship', 'marketplace', 'police', 'townhall', 'courthouse') or t.get('historic'):
                paint_disc(mask, 2, px, py, 2.6, 255)

    # Paint building footprints (ways & rels) into G (hotels/towers) and B (institutional/religious/malls)
    for wid, (nds, t) in osm.ways.items():
        if 'building' not in t and 'amenity' not in t and 'tourism' not in t and 'historic' not in t:
            continue
        poly = osm.way_poly(wid)
        if not poly:
            continue
        c = poly.centroid
        gx, gz = c.x, -c.y
        if not (min_x <= gx <= max_x and min_z <= gz <= max_z):
            continue
        b = (t.get('building') or '').lower()
        am = (t.get('amenity') or '').lower()
        tou = (t.get('tourism') or '').lower()
        lv = 0
        try:
            lv = float(str(t.get('building:levels', 0)).split(';')[0])
        except ValueError:
            lv = 0
        rad_m = max(18.0, min(140.0, math.sqrt(max(poly.area, 1.0)) * 0.75))
        rad_px = rad_m / (span_x / MASK_W)
        px, py = to_px(gx, gz)
        if wid in EXCLUDE_BLD_IDS or am in ('hospital', 'clinic', 'school', 'university', 'college', 'kindergarten', 'place_of_worship', 'marketplace', 'police', 'townhall', 'courthouse', 'bus_station') or b in ('hospital', 'school', 'university', 'college', 'church', 'temple', 'pagoda', 'train_station', 'mall', 'stadium', 'sports_hall', 'hangar') or 'historic' in t:
            paint_disc(mask, 2, px, py, rad_px, 255)
        elif tou in ('hotel', 'resort') or b in ('hotel', 'apartments', 'commercial', 'office') or lv >= 6:
            paint_disc(mask, 1, px, py, rad_px, 255)
        elif b in ('retail',) or 'shop' in t:
            paint_disc(mask, 0, px, py, max(1.6, rad_px), 220)

    # Also suppress fake shops around Thap Tram Huong, Ga Nha Trang, and Cho Dam
    for extra_x, extra_z, extra_r in [(0, 0, 120), (-1386, -878, 120), (-571, -1627, 130), (-192, -2733, 140), (-1780, -1182, 110)]:
        px, py = to_px(extra_x, extra_z)
        paint_disc(mask, 2, px, py, extra_r / (span_x / MASK_W), 255)

    write_png_rgba(OUT_MASK, mask)
    print(f'[pois] wrote {OUT_MASK} ({os.path.getsize(OUT_MASK)/1024:.1f} KB) active px: R={(mask[:,:,0]>20).sum()} G={(mask[:,:,1]>20).sum()} B={(mask[:,:,2]>20).sum()}')

    # 2. Extract real named POI signboards snapped to nearest road edge
    raw_pois = []
    # Nodes
    for nid, (lat, lon, t) in osm.nodes.items():
        nm = (t.get('name') or '').strip()
        if not nm or len(nm) < 2:
            continue
        cat, prio = classify_poi(t)
        if not cat:
            continue
        x, y = osm.xy[nid]
        gx, gz = x, -y
        if not (min_x + 40 <= gx <= max_x - 40 and min_z + 40 <= gz <= max_z - 40):
            continue
        raw_pois.append((prio, gx, gz, x, y, clean_label(nm), cat))

    # Named building ways (skip custom 3D landmarks since they have their own built-in signs)
    for wid, (nds, t) in osm.ways.items():
        if wid in EXCLUDE_BLD_IDS or wid in (232454020, 232457135, 196896036, 146780347):
            continue
        nm = (t.get('name') or '').strip()
        if not nm or len(nm) < 2:
            continue
        cat, prio = classify_poi(t)
        if not cat:
            continue
        poly = osm.way_poly(wid)
        if not poly:
            continue
        c = poly.centroid
        gx, gz = c.x, -c.y
        if not (min_x + 40 <= gx <= max_x - 40 and min_z + 40 <= gz <= max_z - 40):
            continue
        raw_pois.append((prio + 4, gx, gz, c.x, c.y, clean_label(nm), cat))

    raw_pois.sort(key=lambda r: -r[0])

    # Deduplicate same name within 45 m, and avoid crowding ANY two signboards closer than 12 m
    placed = []
    name_locs = {}
    cat_counts = Counter()
    for prio, gx, gz, ox, oy, label, cat in raw_pois:
        low_l = label.lower()
        if any((gx - px) ** 2 + (gz - pz) ** 2 < 45 * 45 for px, pz in name_locs.get(low_l, ())):
            continue
        # Find nearest road segment within 45 m so sign sits neatly along the street facing drivers!
        pt = Point(ox, oy)
        idxs = road_tree.query(pt.buffer(45.0))
        if len(idxs) == 0:
            continue
        best_d = 1e9
        best_ln = None
        best_meta = None
        for idx in idxs:
            ln = road_lines[idx]
            d = pt.distance(ln)
            if d < best_d:
                best_d = d
                best_ln = ln
                best_meta = road_meta[idx]
        if best_ln is None or best_d > 40.0 or best_d < 1.8:
            continue
        proj = best_ln.interpolate(best_ln.project(pt))
        dx, dy = ox - proj.x, oy - proj.y
        ln_len = max(1e-4, math.hypot(dx, dy))
        nx, ny = dx / ln_len, dy / ln_len  # unit vector from road centerline toward building
        # Place signboard near the sidewalk curb edge so it is cleanly visible to drivers (never buried inside a wall)
        half_w = best_meta[3] / 2 + 0.3  # mép lòng đường thật (build_city.road_from_tags)
        place_d = min(max(half_w + 1.8, best_d - 1.6), half_w + 5.6)
        sx = proj.x + nx * place_d
        sz = -(proj.y + ny * place_d)
        if any((sx - p[0]) ** 2 + (sz - p[1]) ** 2 < 12.5 * 12.5 for p in placed):
            continue
        # Face normal toward the road: (-nx, +ny) in game (X, Z) coords -> yaw where +Z faces (-nx, +ny)
        yaw = math.atan2(-nx, ny)
        # Sizing by category
        if cat in ('lottemart', 'vincom', 'supermarket', 'mall', 'hospital'):
            sw, sh, yb = 5.4, 1.35, 5.2
        elif cat in ('hotel', 'school', 'religious', 'bank', 'vcb', 'tcb', 'bidv', 'mb', 'agri', 'acb', 'sacom', 'vietin'):
            sw, sh, yb = 4.2, 1.05, 4.4
        else:
            sw, sh, yb = 3.4, 0.88, 3.85
        placed.append([round(sx, 2), round(sz, 2), round(yaw, 3), yb, label, cat, sw, sh])
        name_locs.setdefault(low_l, []).append((gx, gz))
        cat_counts[cat] += 1
        if len(placed) >= 420:
            break

    print(f'[pois] placed {len(placed)} real OSM signboards:', dict(cat_counts.most_common(12)))

    # 3. Extract exact specs for the 14 custom 3D Nha Trang landmarks
    landmarks = []
    for key, typ, oid, label, h_def, fl_def, style in LANDMARK_SPECS:
        poly = osm.way_poly(oid) if typ == 'way' else osm.rel_multipolygon(oid)
        if poly is None or poly.is_empty:
            continue
        if poly.geom_type == 'MultiPolygon':
            poly = max(poly.geoms, key=lambda g: g.area)
        c = poly.centroid
        w, d, yaw = orient_rect(poly)
        # Simplified local footprint vertices relative to centroid (unrotated in game X,Z for exact footprints!)
        simp = poly.simplify(1.5, preserve_topology=True)
        pts = [[round(px - c.x, 2), round(-(py - c.y), 2)] for px, py in list(simp.exterior.coords)[:-1]]
        if len(pts) > 36:
            simp = poly.simplify(3.5, preserve_topology=True)
            pts = [[round(px - c.x, 2), round(-(py - c.y), 2)] for px, py in list(simp.exterior.coords)[:-1]]
        landmarks.append({
            'key': key,
            'style': style,
            'name': label,
            'x': round(c.x, 2),
            'z': round(-c.y, 2),
            'w': round(w, 2),
            'd': round(d, 2),
            'yaw': round(yaw, 4),
            'h': h_def,
            'floors': fl_def,
            'area': round(poly.area, 1),
            'pts': pts,
        })
    print(f'[pois] extracted {len(landmarks)} landmark specs')

    out = {
        'bounds': [round(min_x, 2), round(max_x, 2), round(min_z, 2), round(max_z, 2)],
        'pois': placed,
        'landmarks': landmarks,
        'exclude_bld_ids': sorted(EXCLUDE_BLD_IDS),
    }
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f'[pois] wrote {OUT_JSON} ({os.path.getsize(OUT_JSON)/1024:.1f} KB)')


if __name__ == '__main__':
    main()
