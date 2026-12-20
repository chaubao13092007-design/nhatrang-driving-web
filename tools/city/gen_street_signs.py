"""
Generate authentic Nha Trang intersection street-name signs (`street_signs`)
into assets/data/nt_city.json using the actual built GLB geometry (NT_Road,
NT_Ground, NT_Bld) + nt_gen_houses.bin so no pole sits on asphalt, water, or
inside a building, and poles clear lamps/signals/bus stops/trees.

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

PYDEPS = r'C:\Users\chaub\.gemini\antigravity\brain\1963eff0-98d7-441a-88a3-d412bb5778ef\scratch\pydeps'
if os.path.isdir(PYDEPS):
    sys.path.insert(0, PYDEPS)

import numpy as np
import shapely
from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DATA_JSON = os.path.join(ROOT, 'assets', 'data', 'nt_city.json')
GEN_BIN = os.path.join(ROOT, 'assets', 'data', 'nt_gen_houses.bin')
MODELS_DIR = os.path.join(ROOT, 'assets', 'models')


def norm_name(s):
    s = s.strip()
    if s.lower().startswith('đường ') and not s.lower().startswith('đường số '):
        return s[6:].strip()
    if s.startswith('Đường số '):
        return 'Đường Số ' + s[9:].strip()
    return s


def read_glb_meshes(path):
    """Return list of (name, positions_Nx3_float32, indices_Mx3_uint32)."""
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
    v = pos[ind]  # (M, 3, 3)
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
    xz = v[:, :, [0, 2]]  # (M, 3, 2) -> (x, z)
    # filter degenerate/vertical quads (walls have near-zero 2D area)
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
    if -0.05 <= t <= 1.05 and -0.05 <= u <= 1.05:
        return (ax + t * rx, az + t * rz, (rx, rz), (sx, sz))
    return None


def main():
    with open(DATA_JSON, encoding='utf-8') as f:
        data = json.load(f)

    # 1. Load GLB road / ground / building 2D geometry
    road_polys = []
    ground_polys = []
    bld_polys = []
    tiles = sorted(glob.glob(os.path.join(MODELS_DIR, 'nt_city_[0-9][0-9]_[0-9][0-9].glb')))
    print(f'Loading {len(tiles)} GLB tiles for exact sidewalk placement...')
    for path in tiles:
        for name, pos, ind in read_glb_meshes(path):
            if name == 'NT_Road':
                road_polys.extend(tri_polys_2d(pos, ind, max_y=0.9))
            elif name == 'NT_Ground':
                # Sidewalk / park ground surface (y ~ 0.15 m); skip underwater sand (y < -0.1) & vertical walls
                ground_polys.extend(tri_polys_2d(pos, ind, min_y=0.05, max_y=0.9))
            elif name in ('NT_Bld', 'NT_Gen'):
                bld_polys.extend(tri_polys_2d(pos, ind))
    gen_polys = read_gen_houses()
    bld_polys.extend(gen_polys)
    print(f'  NT_Road tris: {len(road_polys)}, NT_Ground flat tris: {len(ground_polys)}, Bld footprints/tris: {len(bld_polys)}')

    road_tree = STRtree(road_polys)
    ground_tree = STRtree(ground_polys)
    bld_tree = STRtree(bld_polys)

    # 2. Existing obstacles (avoid overlapping lamps, signals, bus stops, trees, palms)
    obs = []
    for x, z, *_ in data.get('lamps', []):
        obs.append((x, z, 1.4))
    for x, z, yaw, w in data.get('signals', []):
        off = w / 2.0 + 1.0
        obs.append((x + math.cos(yaw) * off, z - math.sin(yaw) * off, 1.6))
    for x, z, *_ in data.get('bus_stops', []):
        obs.append((x, z, 2.8))
    for x, z, *_ in data.get('trees', []):
        obs.append((x, z, 1.5))
    for x, z, *_ in data.get('palms', []):
        obs.append((x, z, 1.4))
    obs_pts = shapely.points([(o[0], o[1]) for o in obs])
    obs_tree = STRtree(obs_pts)

    def clear_of_obs(x, z, extra_pts=()):
        p = Point(x, z)
        for idx in obs_tree.query(p.buffer(3.2)):
            ox, oz, rr = obs[int(idx)]
            if math.hypot(x - ox, z - oz) < rr:
                return False
        for ox, oz, rr in extra_pts:
            if math.hypot(x - ox, z - oz) < rr:
                return False
        return True

    def is_good_sidewalk(x, z, road_clear=0.75, bld_clear=0.75):
        p = Point(x, z)
        # Must NOT be on road asphalt or too close to curb edge
        r_hits = road_tree.query(p.buffer(road_clear), predicate='intersects')
        if len(r_hits) > 0:
            return False
        # Must be on valid flat ground (sidewalk/park/paving, not sea/river/void)
        g_hits = ground_tree.query(p, predicate='intersects')
        if len(g_hits) == 0:
            return False
        # Must NOT be inside or right against a building
        b_hits = bld_tree.query(p.buffer(bld_clear), predicate='intersects')
        if len(b_hits) > 0:
            return False
        return True

    # 3. Find unique normalized named road intersections (merge dual carriageways within 50 m)
    rn = data['road_names']
    cell = 30.0
    seg_grid = defaultdict(list)
    for raw_name, lines in rn.items():
        nm = norm_name(raw_name)
        if nm.lower().startswith('hẻm '):
            continue
        for pts in lines:
            for i in range(len(pts) - 1):
                ax, az = pts[i]
                bx, bz = pts[i + 1]
                mnx, mxx = int(math.floor(min(ax, bx) / cell)), int(math.floor(max(ax, bx) / cell))
                mnz, mxz = int(math.floor(min(az, bz) / cell)), int(math.floor(max(az, bz) / cell))
                for gx in range(mnx, mxx + 1):
                    for gz in range(mnz, mxz + 1):
                        seg_grid[(gx, gz)].append((ax, az, bx, bz, nm))

    raw_hits = []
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
                l1, l2 = math.hypot(*d1), math.hypot(*d2)
                if l1 < 1.0 or l2 < 1.0:
                    continue
                u1 = (d1[0] / l1, d1[1] / l1)
                u2 = (d2[0] / l2, d2[1] / l2)
                # Canonicalize direction sign so dual segments average cleanly
                if u1[0] < 0 or (abs(u1[0]) < 1e-6 and u1[1] < 0):
                    u1 = (-u1[0], -u1[1])
                if u2[0] < 0 or (abs(u2[0]) < 1e-6 and u2[1] < 0):
                    u2 = (-u2[0], -u2[1])
                if abs(u1[0] * u2[0] + u1[1] * u2[1]) > 0.85:
                    continue
                if a[4] < b[4]:
                    raw_hits.append((a[4], b[4], x, z, u1, u2))
                else:
                    raw_hits.append((b[4], a[4], x, z, u2, u1))

    # Cluster same-pair hits within 55 m
    clusters = []
    for n1, n2, x, z, u1, u2 in raw_hits:
        matched = None
        for cl in clusters:
            if cl['n1'] == n1 and cl['n2'] == n2 and math.hypot(x - cl['cx'], z - cl['cz']) < 55.0:
                matched = cl
                break
        if matched is None:
            clusters.append({'n1': n1, 'n2': n2, 'pts': [(x, z)], 'u1': [u1], 'u2': [u2], 'cx': x, 'cz': z})
        else:
            matched['pts'].append((x, z))
            matched['u1'].append(u1)
            matched['u2'].append(u2)
            matched['cx'] = sum(p[0] for p in matched['pts']) / len(matched['pts'])
            matched['cz'] = sum(p[1] for p in matched['pts']) / len(matched['pts'])

    print(f'Unique clustered intersections: {len(clusters)} (from {len(raw_hits)} raw hits)')

    def avg_dir(dirs):
        # Double-angle mean (invariant to ±180°)
        c2 = sum(math.cos(2 * math.atan2(dz, dx)) for dx, dz in dirs)
        s2 = sum(math.sin(2 * math.atan2(dz, dx)) for dx, dz in dirs)
        ang = 0.5 * math.atan2(s2, c2)
        return (math.cos(ang), math.sin(ang))

    signs = []
    placed_pts = []  # (x, z, r)
    placed_inter = 0
    missed = []

    for cl in clusters:
        cx, cz = cl['cx'], cl['cz']
        u1 = avg_dir(cl['u1'])
        u2 = avg_dir(cl['u2'])
        # Compute 4 quadrant bisectors between ±u1 and ±u2
        bis = []
        for s1 in (1, -1):
            for s2 in (1, -1):
                bx = s1 * u1[0] + s2 * u2[0]
                bz = s1 * u1[1] + s2 * u2[1]
                bl = math.hypot(bx, bz)
                if bl > 0.1:
                    bis.append((bx / bl, bz / bl, s1, s2))
        # Prefer diagonally opposite quadrants (0 and 3 -> e.g. (+,+), (-,-))
        yaw1 = math.atan2(-u1[1], u1[0])
        yaw2 = math.atan2(-u2[1], u2[0])

        found_corners = []
        for bx, bz, s1, s2 in bis:
            # Try opposite pair first after placing 1st sign
            if len(found_corners) == 1:
                ps1, ps2 = found_corners[0][2], found_corners[0][3]
                if not (s1 == -ps1 and s2 == -ps2):
                    continue
            best = None
            for rad in range(5, 36):
                # Also nudge along both roads to hug the corner tightly
                for n1_off, n2_off in ((0, 0), (2.5, 0), (0, 2.5), (-2.5, 0), (0, -2.5), (5.0, 0), (0, 5.0)):
                    tx = cx + bx * rad + s1 * u1[0] * n1_off + s2 * u2[0] * n2_off
                    tz = cz + bz * rad + s1 * u1[1] * n1_off + s2 * u2[1] * n2_off
                    if math.hypot(tx - cx, tz - cz) > 38.0:
                        continue
                    if is_good_sidewalk(tx, tz, road_clear=0.80, bld_clear=0.65) and clear_of_obs(tx, tz, placed_pts):
                        best = (tx, tz)
                        break
                if best:
                    break
            if best:
                found_corners.append((best[0], best[1], s1, s2))
                placed_pts.append((best[0], best[1], 14.0))  # don't cluster signs within 14 m of each other
                signs.append([
                    round(best[0], 2),
                    round(best[1], 2),
                    round(yaw1, 3),
                    cl['n1'],
                    round(yaw2, 3),
                    cl['n2'],
                ])
                if len(found_corners) >= 2:
                    break

        if not found_corners:
            # Fallback: try any quadrant including non-diagonal if diagonal was blocked
            missed.append((cl['n1'], cl['n2'], round(cx, 1), round(cz, 1)))
        else:
            placed_inter += 1

    # 4. Bridge approach signs (both ends, right sidewalk)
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
        # Perpendicular right side when moving from a -> b: (-uz, ux) or (uz, -ux)
        for ex, ez, sgn in ((ax, az, -1), (bx, bz, 1)):
            # Step slightly back off the bridge ramp onto flat sidewalk
            base_x = ex + sgn * ux * 6.0
            base_z = ez + sgn * uz * 6.0
            rx, rz = -uz, ux
            placed = False
            for along in (0.0, 5.0, 10.0, 15.0, -4.0):
                for side in (1, -1):
                    for off in range(6, 20):
                        tx = base_x + sgn * ux * along + side * rx * off
                        tz = base_z + sgn * uz * along + side * rz * off
                        if is_good_sidewalk(tx, tz, road_clear=0.80, bld_clear=0.65) and clear_of_obs(tx, tz, placed_pts):
                            # Face drivers approaching the bridge (plate runs perpendicular to bridge axis)
                            yaw_perp = math.atan2(-rz, rx)
                            signs.append([round(tx, 2), round(tz, 2), round(yaw_perp, 3), bname])
                            placed_pts.append((tx, tz, 8.0))
                            bridge_count += 1
                            placed = True
                            break
                    if placed:
                        break
                if placed:
                    break

    # Summary & verification
    labels = set()
    for s in signs:
        labels.add(s[3])
        if len(s) >= 6:
            labels.add(s[5])
    print(f'Placed {len(signs)} sign poles ({placed_inter}/{len(clusters)} intersections, {bridge_count} bridge approaches), {len(labels)} unique labels')
    print(f'Missed intersections ({len(missed)}): {missed[:10]}')

    # Check zero signs inside NT_Road
    bad_road = sum(1 for s in signs if len(road_tree.query(Point(s[0], s[1]), predicate='intersects')) > 0)
    bad_bld = sum(1 for s in signs if len(bld_tree.query(Point(s[0], s[1]), predicate='intersects')) > 0)
    print(f'Validation: on_road={bad_road}, inside_bld={bad_bld}')
    assert bad_road == 0 and bad_bld == 0

    sx, sz = data['spawn']['x'], data['spawn']['z']
    near = sorted(signs, key=lambda s: math.hypot(s[0] - sx, s[1] - sz))[:10]
    print('Nearest 10 signs to spawn:')
    for s in near:
        d = math.hypot(s[0] - sx, s[1] - sz)
        txt = f'{s[3]} x {s[5]}' if len(s) >= 6 else s[3]
        print(f'  d={d:5.1f}m | ({s[0]:6.1f}, {s[1]:6.1f}) | {txt}')

    # Write into nt_city.json
    data['street_signs'] = signs
    with open(DATA_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f'Saved nt_city.json ({os.path.getsize(DATA_JSON) // 1024} KB)')


if __name__ == '__main__':
    main()
