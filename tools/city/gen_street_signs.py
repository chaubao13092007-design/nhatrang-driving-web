"""
Generate authentic Nha Trang intersection street-name signs (`street_signs`)
into assets/data/nt_city.json using the FULL OpenStreetMap road network from
tools/city/data/ (primary, secondary, tertiary, unclassified, residential,
pedestrian — skipping alleys Hẻm/Ngõ and service roads) placed strictly on
real GLB sidewalk geometry (NT_Road, NT_Ground, NT_Bld + nt_gen_houses.bin).

Output entries in `nt_city.json['street_signs']`:
  - Intersection sign (2 stacked double-sided plates):
      [x, z, yawA, nameA, yawB, nameB]
  - Bridge approach sign (1 double-sided plate):
      [x, z, yaw, bridgeName]
"""
import glob
import json
import math
import os
import struct
import sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
PYDEPS = r'C:\Users\chaub\.gemini\antigravity\brain\1963eff0-98d7-441a-88a3-d412bb5778ef\scratch\pydeps'
if os.path.isdir(PYDEPS):
    sys.path.insert(0, PYDEPS)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import numpy as np
import osmdata
import shapely
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
DATA_JSON = os.path.join(ROOT, 'assets', 'data', 'nt_city.json')
GEN_BIN = os.path.join(ROOT, 'assets', 'data', 'nt_gen_houses.bin')
# Lưới ô trong assets/models đã nén Meshopt, script này không đọc được → trỏ NT_GLB_DIR vào bản chưa nén
# (kết quả thẳng của build_city.py, hoặc: git archive 41190dd assets/models).
MODELS_DIR = os.environ.get('NT_GLB_DIR') or os.path.join(ROOT, 'assets', 'models')

OK_HW = {
    'primary', 'secondary', 'tertiary',
    'primary_link', 'secondary_link', 'tertiary_link',
    'unclassified', 'residential', 'pedestrian',
}
MAJOR_HW = {'primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link'}


def norm_name(s):
    s = s.strip()
    if s.lower().startswith('đường ') and not s.lower().startswith('đường số '):
        return s[6:].strip()
    if s.startswith('Đường số '):
        return 'Đường Số ' + s[9:].strip()
    return s


def is_skip_name(nm):
    low = nm.lower()
    return low.startswith(('hẻm ', 'ngõ ', 'kiệt ', '#')) or len(nm) < 2


def read_glb_meshes(path):
    with open(path, 'rb') as f:
        magic, _ver, _length = struct.unpack('<III', f.read(12))
        if magic != 0x46546C67:
            return []
        jlen, _jtype = struct.unpack('<II', f.read(8))
        gltf = json.loads(f.read(jlen).decode('utf-8'))
        blen, _btype = struct.unpack('<II', f.read(8))
        blob = f.read(blen)

    def read_acc(idx):
        acc = gltf['accessors'][idx]
        bv = gltf['bufferViews'][acc['bufferView']]
        off = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
        cnt = acc['count']
        ct = acc['componentType']
        tp = acc['type']
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[tp]
        dt = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[ct]
        arr = np.frombuffer(blob, dtype=dt, count=cnt * k, offset=off)
        return arr.reshape(cnt, k) if k > 1 else arr

    out = []
    for node in gltf.get('nodes', []):
        if 'mesh' not in node:
            continue
        mesh = gltf['meshes'][node['mesh']]
        name = node.get('name') or mesh.get('name') or ''
        for prim in mesh.get('primitives', []):
            pos = read_acc(prim['attributes']['POSITION'])
            if 'indices' in prim:
                ind = read_acc(prim['indices']).astype(np.int64).reshape(-1, 3)
            else:
                ind = np.arange(len(pos), dtype=np.int64).reshape(-1, 3)
            out.append((name, pos, ind))
    return out


def tri_polys_2d(pos, ind, min_y=None, max_y=None):
    v = pos[ind]
    if min_y is not None or max_y is not None:
        ym = v[:, :, 1].mean(axis=1)
        mask = np.ones(len(ym), dtype=bool)
        if min_y is not None:
            mask &= ym >= min_y
        if max_y is not None:
            mask &= ym <= max_y
        v = v[mask]
    if len(v) == 0:
        return []
    xz = v[:, :, [0, 2]]
    a, b, c = xz[:, 0], xz[:, 1], xz[:, 2]
    area2 = np.abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]))
    xz = xz[area2 > 0.02]
    if len(xz) == 0:
        return []
    closed = np.concatenate([xz, xz[:, :1, :]], axis=1)
    return shapely.polygons(closed).tolist()


def read_gen_houses():
    with open(GEN_BIN, 'rb') as f:
        buf = f.read()
    assert buf[:4] == b'NTGH'
    count = struct.unpack_from('<I', buf, 6)[0]
    polys = []
    off = 10
    for _ in range(count):
        ox, oz, ux, uz, w_cm, d_cm, _h_cm, _ci, _fl = struct.unpack_from('<ffffHHHB B', buf, off)
        off += 24
        w, d = w_cm / 100.0, d_cm / 100.0
        nx, nz = uz, -ux
        polys.append(Polygon([
            (ox, oz),
            (ox + ux * w, oz + uz * w),
            (ox + ux * w + nx * d, oz + uz * w + nz * d),
            (ox + nx * d, oz + nz * d),
        ]))
    return polys


def canon_dir(dx, dz):
    L = math.hypot(dx, dz)
    if L < 1e-4:
        return None
    ux, uz = dx / L, dz / L
    if ux < 0 or (abs(ux) < 1e-6 and uz < 0):
        ux, uz = -ux, -uz
    return (ux, uz)


def avg_dir(dirs):
    c2 = sum(math.cos(2 * math.atan2(dz, dx)) for dx, dz in dirs)
    s2 = sum(math.sin(2 * math.atan2(dz, dx)) for dx, dz in dirs)
    ang = 0.5 * math.atan2(s2, c2)
    return (math.cos(ang), math.sin(ang))


def seg_int(a, b, c, d):
    ax, az = a
    bx, bz = b
    cx, cz = c
    dx, dz = d
    rx, rz = bx - ax, bz - az
    sx, sz = dx - cx, dz - cz
    denom = rx * sz - rz * sx
    if abs(denom) < 1e-6:
        return None
    t = ((cx - ax) * sz - (cz - az) * sx) / denom
    u = ((cx - ax) * rz - (cz - az) * rx) / denom
    if -0.02 <= t <= 1.02 and -0.02 <= u <= 1.02:
        return (ax + t * rx, az + t * rz, (rx, rz), (sx, sz))
    return None


def main():
    with open(DATA_JSON, encoding='utf-8') as f:
        data = json.load(f)
    bb = data['bbox']
    bx0, bx1, bz0, bz1 = bb['x0'], bb['x1'], bb['z0'], bb['z1']

    # 1. Load GLB road / ground / building 2D geometry
    road_polys, ground_polys, bld_polys = [], [], []
    tiles = sorted(glob.glob(os.path.join(MODELS_DIR, 'nt_city_[0-9][0-9]_[0-9][0-9].glb')))
    print(f'Loading {len(tiles)} GLB tiles...')
    for path in tiles:
        for name, pos, ind in read_glb_meshes(path):
            if name == 'NT_Road':
                road_polys.extend(tri_polys_2d(pos, ind, max_y=0.9))
            elif name == 'NT_Ground':
                ground_polys.extend(tri_polys_2d(pos, ind, min_y=0.05, max_y=0.9))
            elif name in ('NT_Bld', 'NT_Gen'):
                bld_polys.extend(tri_polys_2d(pos, ind))
    bld_polys.extend(read_gen_houses())
    print(f'  NT_Road: {len(road_polys)}, NT_Ground: {len(ground_polys)}, Bld: {len(bld_polys)}')

    road_tree = STRtree(road_polys)
    ground_tree = STRtree(ground_polys)
    bld_tree = STRtree(bld_polys)

    # 2. Existing obstacles
    obs = []
    for x, z, *_ in data.get('lamps', []):
        obs.append((x, z, 1.3))
    for x, z, yaw, w in data.get('signals', []):
        off = w / 2.0 + 1.0
        obs.append((x + math.cos(yaw) * off, z - math.sin(yaw) * off, 1.5))
    for x, z, *_ in data.get('bus_stops', []):
        obs.append((x, z, 2.6))
    for x, z, *_ in data.get('trees', []):
        obs.append((x, z, 1.3))
    for x, z, *_ in data.get('palms', []):
        obs.append((x, z, 1.2))
    obs_tree = STRtree(shapely.points([(o[0], o[1]) for o in obs]))

    def clear_of_obs(x, z, placed_pts, obs_scale=1.0, sign_gap=12.0):
        p = Point(x, z)
        for idx in obs_tree.query(p.buffer(3.0)):
            ox, oz, rr = obs[int(idx)]
            if math.hypot(x - ox, z - oz) < rr * obs_scale:
                return False
        for ox, oz in placed_pts:
            if math.hypot(x - ox, z - oz) < sign_gap:
                return False
        return True

    def is_good_sidewalk(x, z, road_clear=0.70, bld_clear=0.55):
        p = Point(x, z)
        if len(road_tree.query(p.buffer(road_clear), predicate='intersects')) > 0:
            return False
        if len(ground_tree.query(p, predicate='intersects')) == 0:
            return False
        if len(bld_tree.query(p.buffer(bld_clear), predicate='intersects')) > 0:
            return False
        return True

    # 3. Extract ALL named streets inside bbox from full OSM dump
    osm = osmdata.OSM()
    segments = []  # (ax, az, bx, bz, nm, is_major)
    node_dirs = defaultdict(lambda: defaultdict(list))  # nid -> {nm: [dir, ...]}
    node_major = defaultdict(set)
    road_polylines = defaultdict(list)

    for _wid, (nodes, tags) in osm.ways.items():
        hw = tags.get('highway')
        raw_nm = tags.get('name')
        if hw not in OK_HW or not raw_nm:
            continue
        nm = norm_name(raw_nm)
        if is_skip_name(nm):
            continue
        is_maj = hw in MAJOR_HW
        pts = []
        valid_nids = []
        for nid in nodes:
            if nid not in osm.xy:
                continue
            ox, oy = osm.xy[nid]
            gx, gz = ox, -oy
            pts.append((gx, gz))
            valid_nids.append(nid)
        if len(pts) < 2:
            continue
        # Check if any vertex is inside bbox
        if not any(bx0 <= px <= bx1 and bz0 <= pz <= bz1 for px, pz in pts):
            continue
        road_polylines[nm].append([[round(px, 1), round(pz, 1)] for px, pz in pts])
        for i in range(len(pts) - 1):
            ax, az = pts[i]
            bx, bz = pts[i + 1]
            u = canon_dir(bx - ax, bz - az)
            if not u:
                continue
            segments.append((ax, az, bx, bz, nm, is_maj))
            for nid in (valid_nids[i], valid_nids[i + 1]):
                if bx0 <= osm.xy[nid][0] <= bx1 and bz0 <= -osm.xy[nid][1] <= bz1:
                    node_dirs[nid][nm].append(u)
                    if is_maj:
                        node_major[nid].add(nm)

    print(f'Full OSM named streets in bbox: {len(road_polylines)}, segments: {len(segments)}')

    # Collect raw intersection hits from BOTH shared OSM nodes and segment crossings
    raw_hits = []
    for nid, nm_map in node_dirs.items():
        nms = sorted(nm_map.keys())
        if len(nms) < 2:
            continue
        ox, oy = osm.xy[nid]
        x, z = ox, -oy
        for i in range(len(nms)):
            for j in range(i + 1, len(nms)):
                n1, n2 = nms[i], nms[j]
                u1 = avg_dir(nm_map[n1])
                u2 = avg_dir(nm_map[n2])
                if abs(u1[0] * u2[0] + u1[1] * u2[1]) > 0.88:
                    continue
                is_maj = (n1 in node_major[nid]) or (n2 in node_major[nid])
                raw_hits.append((n1, n2, x, z, u1, u2, is_maj))

    # Segment crossings (catches dual carriageways & un-noded crossings)
    cell = 30.0
    seg_grid = defaultdict(list)
    for seg in segments:
        ax, az, bx, bz, nm, is_maj = seg
        mnx, mxx = int(math.floor(min(ax, bx) / cell)), int(math.floor(max(ax, bx) / cell))
        mnz, mxz = int(math.floor(min(az, bz) / cell)), int(math.floor(max(az, bz) / cell))
        for gx in range(mnx, mxx + 1):
            for gz in range(mnz, mxz + 1):
                seg_grid[(gx, gz)].append(seg)

    for _key, vals in seg_grid.items():
        n = len(vals)
        for i in range(n):
            a = vals[i]
            for j in range(i + 1, n):
                b = vals[j]
                if a[4] == b[4]:
                    continue
                hit = seg_int((a[0], a[1]), (a[2], a[3]), (b[0], b[1]), (b[2], b[3]))
                if not hit:
                    continue
                x, z, d1, d2 = hit
                if not (bx0 <= x <= bx1 and bz0 <= z <= bz1):
                    continue
                u1 = canon_dir(*d1)
                u2 = canon_dir(*d2)
                if not u1 or not u2 or abs(u1[0] * u2[0] + u1[1] * u2[1]) > 0.88:
                    continue
                is_maj = a[5] or b[5]
                if a[4] < b[4]:
                    raw_hits.append((a[4], b[4], x, z, u1, u2, is_maj))
                else:
                    raw_hits.append((b[4], a[4], x, z, u2, u1, is_maj))

    # Cluster same-pair intersections within 52 m (major dual carriageways merge cleanly)
    clusters = []
    for n1, n2, x, z, u1, u2, is_maj in raw_hits:
        matched = None
        for cl in clusters:
            if cl['n1'] == n1 and cl['n2'] == n2 and math.hypot(x - cl['cx'], z - cl['cz']) < 52.0:
                matched = cl
                break
        if matched is None:
            clusters.append({'n1': n1, 'n2': n2, 'pts': [(x, z)], 'u1': [u1], 'u2': [u2], 'cx': x, 'cz': z, 'major': is_maj})
        else:
            matched['pts'].append((x, z))
            matched['u1'].append(u1)
            matched['u2'].append(u2)
            matched['major'] = matched['major'] or is_maj
            matched['cx'] = sum(p[0] for p in matched['pts']) / len(matched['pts'])
            matched['cz'] = sum(p[1] for p in matched['pts']) / len(matched['pts'])

    # Prioritize major intersections first so they claim the best sidewalk corners
    clusters.sort(key=lambda cl: (0 if cl['major'] else 1, cl['n1'], cl['n2']))
    print(f'Unique clustered intersections: {len(clusters)} (from {len(raw_hits)} raw hits)')

    signs = []
    placed_pts = []  # (x, z)
    placed_inter = 0
    missed = []

    for cl in clusters:
        cx, cz = cl['cx'], cl['cz']
        u1 = avg_dir(cl['u1'])
        u2 = avg_dir(cl['u2'])
        yaw1 = math.atan2(-u1[1], u1[0])
        yaw2 = math.atan2(-u2[1], u2[0])
        want_max = 2 if cl['major'] else 1

        bis = []
        for s1 in (1, -1):
            for s2 in (1, -1):
                bx = s1 * u1[0] + s2 * u2[0]
                bz = s1 * u1[1] + s2 * u2[1]
                bl = math.hypot(bx, bz)
                if bl > 0.1:
                    bis.append((bx / bl, bz / bl, s1, s2))

        found_corners = []
        # Pass 1: clean sidewalk spacing; Pass 2 (only if 0 placed): tighter Old Town fallback
        for pass_idx, (rc, bc, obs_sc, s_gap, r_max) in enumerate([
            (0.70, 0.55, 1.0, 12.0, 34),
            (0.30, 0.20, 0.65, 5.5, 28),
        ]):
            if pass_idx == 1 and found_corners:
                break
            for bx, bz, s1, s2 in bis:
                if len(found_corners) == 1:
                    ps1, ps2 = found_corners[0][2], found_corners[0][3]
                    if not (s1 == -ps1 and s2 == -ps2):
                        continue
                best = None
                for rad in range(4, r_max):
                    for n1_off, n2_off in ((0, 0), (2.5, 0), (0, 2.5), (-2.5, 0), (0, -2.5), (5.0, 0), (0, 5.0)):
                        tx = cx + bx * rad + s1 * u1[0] * n1_off + s2 * u2[0] * n2_off
                        tz = cz + bz * rad + s1 * u1[1] * n1_off + s2 * u2[1] * n2_off
                        if math.hypot(tx - cx, tz - cz) > r_max + 4:
                            continue
                        if is_good_sidewalk(tx, tz, road_clear=rc, bld_clear=bc) and clear_of_obs(tx, tz, placed_pts, obs_scale=obs_sc, sign_gap=s_gap):
                            best = (tx, tz)
                            break
                    if best:
                        break
                if best:
                    found_corners.append((best[0], best[1], s1, s2))
                    placed_pts.append((best[0], best[1]))
                    signs.append([
                        round(best[0], 2),
                        round(best[1], 2),
                        round(yaw1, 3),
                        cl['n1'],
                        round(yaw2, 3),
                        cl['n2'],
                    ])
                    if len(found_corners) >= want_max:
                        break

        if not found_corners:
            missed.append((cl['n1'], cl['n2'], round(cx, 1), round(cz, 1)))
        else:
            placed_inter += 1

    # 4. Bridge approach signs (both ends)
    bridge_count = 0
    for br in data.get('bridges', []):
        bname = br.get('name', '').strip()
        if not bname or bname.startswith('#'):
            continue
        ax, az = br['a']
        bx, bz = br['b']
        dx, dz = bx - ax, bz - az
        L = math.hypot(dx, dz)
        if L < 10:
            continue
        ux, uz = dx / L, dz / L
        rx, rz = -uz, ux
        for ex, ez, sgn in ((ax, az, -1), (bx, bz, 1)):
            base_x = ex + sgn * ux * 6.0
            base_z = ez + sgn * uz * 6.0
            placed = False
            for along in (0.0, 5.0, 10.0, 15.0, -4.0):
                for side in (1, -1):
                    for off in range(6, 20):
                        tx = base_x + sgn * ux * along + side * rx * off
                        tz = base_z + sgn * uz * along + side * rz * off
                        if is_good_sidewalk(tx, tz, road_clear=0.70, bld_clear=0.55) and clear_of_obs(tx, tz, placed_pts, sign_gap=8.0):
                            yaw_perp = math.atan2(-rz, rx)
                            signs.append([round(tx, 2), round(tz, 2), round(yaw_perp, 3), bname])
                            placed_pts.append((tx, tz))
                            bridge_count += 1
                            placed = True
                            break
                    if placed:
                        break
                if placed:
                    break

    labels = sorted({s[3] for s in signs} | {s[5] for s in signs if len(s) >= 6})
    print(f'Placed {len(signs)} sign poles ({placed_inter}/{len(clusters)} intersections, {bridge_count} bridge approaches), {len(labels)} unique labels')
    print(f'Missed intersections ({len(missed)}): {missed[:12]}')
    bad_road = sum(1 for s in signs if len(road_tree.query(Point(s[0], s[1]), predicate='intersects')) > 0)
    bad_bld = sum(1 for s in signs if len(bld_tree.query(Point(s[0], s[1]), predicate='intersects')) > 0)
    print(f'Validation: on_road={bad_road}, inside_bld={bad_bld}')
    assert bad_road == 0 and bad_bld == 0

    sx, sz = data['spawn']['x'], data['spawn']['z']
    near = sorted(signs, key=lambda s: math.hypot(s[0] - sx, s[1] - sz))[:12]
    print('Nearest 12 signs to spawn:')
    for s in near:
        d = math.hypot(s[0] - sx, s[1] - sz)
        txt = f'{s[3]} x {s[5]}' if len(s) >= 6 else s[3]
        print(f'  d={d:5.1f}m | ({s[0]:6.1f}, {s[1]:6.1f}) | {txt}')

    # Check any suspicious names (ASCII-only all caps, very short, etc.)
    weird = [nm for nm in labels if (nm.isupper() and len(nm) > 4) or len(nm) <= 3]
    print('Short / ALLCAPS names to check:', weird)

    # Also update road_names for HUD so minor streets show their real names when driving on them
    data['street_signs'] = signs
    data['road_names'] = dict(sorted(road_polylines.items()))
    with open(DATA_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f'Saved nt_city.json ({os.path.getsize(DATA_JSON) // 1024} KB)')


if __name__ == '__main__':
    main()
