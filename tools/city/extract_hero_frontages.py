"""Extract exact 1:1 street-facing building frontages along Tran Phu (west side),
Nguyen Thien Thuat, Hung Vuong, and Le Thanh Ton from both real OSM NT_Bld GLB tiles
and nt_gen_houses.bin.

Output: assets/data/nt_hero_facades.json
  Records: [x, z, yaw, w, h, style, shopSlot, colorIdx]
    style: 0=Vietnamese Shophouse, 1=Coastal Cafe/Boutique, 2=Coastal Hotel/Modern Tower
"""
import hashlib
import json
import math
import os
import struct

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
CITY_JSON = os.path.join(ROOT, "assets", "data", "nt_city.json")
POI_JSON = os.path.join(ROOT, "assets", "data", "nt_real_pois.json")
GEN_BIN = os.path.join(ROOT, "assets", "data", "nt_gen_houses.bin")
MODELS_DIR = os.environ.get("NT_GLB_DIR") or os.path.join(ROOT, "assets", "models")  # cần lưới CHƯA nén
OUT_JSON = os.path.join(ROOT, "assets", "data", "nt_hero_facades.json")

city = json.load(open(CITY_JSON, encoding="utf-8"))
poi_data = json.load(open(POI_JSON, encoding="utf-8"))
rn = city["road_names"]
tp_route = city["route_tran_phu_north"]

# Build Tran Phu centerline segments (use route_tran_phu_north + Trần Phú south of z=169)
tp_segs = []
for i in range(len(tp_route) - 1):
    tp_segs.append((tp_route[i][0], tp_route[i][1], tp_route[i + 1][0], tp_route[i + 1][1]))
for poly in rn.get("Trần Phú", []):
    for i in range(len(poly) - 1):
        ax, az = poly[i]
        bx, bz = poly[i + 1]
        if max(az, bz) > 150:
            tp_segs.append((ax, az, bx, bz))

def segs_of(name):
    out = []
    for poly in rn.get(name, []):
        for i in range(len(poly) - 1):
            out.append((poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]))
    return out

corridors = [
    ("Trần Phú", tp_segs, 13.0, 30.0, True),
    ("Lê Thánh Tôn", segs_of("Lê Thánh Tôn"), 8.0, 21.0, False),
    ("Nguyễn Thiện Thuật", segs_of("Nguyễn Thiện Thuật"), 5.5, 16.0, False),
    ("Hùng Vương", segs_of("Hùng Vương"), 5.5, 16.0, False),
]

# Precompute landmark exclusions (avoid covering custom 3D hero landmarks, 2/4 Square, Tháp Trầm Hương)
exclusions = [
    (0.0, 0.0, 48.0), (15.2, 140.0, 52.0),  # Tháp Trầm Hương & Quảng trường 2/4
    (-960.58, -689.19, 36.0),                # Nhà Thờ Núi & bậc thang
    (-192.23, -2732.70, 54.0),               # Tháp Bà Po Nagar
    (-1779.73, -1182.34, 30.0),              # Chùa Long Sơn
    (-571.41, -1626.56, 52.0),               # Chợ Đầm
]
for lm in poi_data.get("landmarks", []):
    r = max(lm.get("w", 20.0), lm.get("d", 20.0)) * 0.65 + 10.0
    exclusions.append((lm["x"], lm["z"], r))
for lm in city.get("landmarks", []):
    key = lm.get("key", "")
    if key in ("tram_huong", "ga_nhatrang", "cathedral", "ponagar", "longson", "chodam"):
        exclusions.append((lm["x"], lm["z"], 42.0))

def is_excluded(x, z):
    for ex, ez, er in exclusions:
        if (x - ex) ** 2 + (z - ez) ** 2 < er * er:
            return True
    # Exclude Nga 6 roundabout interior
    if (x + 845.8) ** 2 + (z + 734.5) ** 2 < 36.0 ** 2:
        return True
    return False

def tp_center_x(z):
    best_x = None
    best_d = 1e9
    for ax, az, bx, bz in tp_segs:
        dz = bz - az
        if abs(dz) < 1e-3:
            continue
        if min(az, bz) - 10 <= z <= max(az, bz) + 10:
            t = max(0.0, min(1.0, (z - az) / dz))
            px = ax + (bx - ax) * t
            d = abs(az + dz * t - z)
            if d < best_d:
                best_d = d
                best_x = px
    return best_x

def nearest_seg(segs, x, z):
    best_d = 1e9
    best_vx = 0.0
    best_vz = 0.0
    for ax, az, bx, bz in segs:
        dx, dz = bx - ax, bz - az
        l2 = dx * dx + dz * dz or 1.0
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / l2))
        px, pz = ax + dx * t, az + dz * t
        vx, vz = px - x, pz - z
        d = math.hypot(vx, vz)
        if d < best_d:
            best_d = d
            best_vx, best_vz = vx / (d or 1.0), vz / (d or 1.0)
    return best_d, best_vx, best_vz

def hash01(seed_str):
    h = int(hashlib.md5(seed_str.encode("utf-8")).hexdigest()[:8], 16)
    return h / 4294967295.0

def load_glb_nt_bld(glb_path):
    """Return list of (mx, mz, nx, nz, w, h) street-level vertical wall quads from NT_Bld."""
    raw = open(glb_path, "rb").read()
    jlen = struct.unpack_from("<I", raw, 12)[0]
    gj = json.loads(raw[20:20 + jlen])
    bin_off = 20 + jlen + 8
    bin_data = raw[bin_off:]

    walls = {}
    for mesh in gj.get("meshes", []):
        if mesh.get("name") != "NT_Bld":
            continue
        for prim in mesh.get("primitives", []):
            pos_acc = gj["accessors"][prim["attributes"]["POSITION"]]
            bv = gj["bufferViews"][pos_acc["bufferView"]]
            po = bv.get("byteOffset", 0) + pos_acc.get("byteOffset", 0)
            cnt = pos_acc["count"]
            verts = struct.unpack_from(f"<{cnt * 3}f", bin_data, po)

            idx_acc = gj["accessors"][prim["indices"]]
            ibv = gj["bufferViews"][idx_acc["bufferView"]]
            io = ibv.get("byteOffset", 0) + idx_acc.get("byteOffset", 0)
            icnt = idx_acc["count"]
            ctype = idx_acc["componentType"]
            fmt_c = "I" if ctype == 5125 else "H"
            idxs = struct.unpack_from(f"<{icnt}{fmt_c}", bin_data, io)

            for ti in range(0, icnt, 3):
                i0, i1, i2 = idxs[ti], idxs[ti + 1], idxs[ti + 2]
                p0 = verts[i0 * 3:i0 * 3 + 3]
                p1 = verts[i1 * 3:i1 * 3 + 3]
                p2 = verts[i2 * 3:i2 * 3 + 3]
                min_y = min(p0[1], p1[1], p2[1])
                max_y = max(p0[1], p1[1], p2[1])
                if min_y > 0.8 or max_y < 4.0:
                    continue
                ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
                vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
                nx = uy * vz - uz * vy
                ny = uz * vx - ux * vz
                nz = ux * vy - uy * vx
                nl = math.sqrt(nx * nx + ny * ny + nz * nz)
                if nl < 1e-4:
                    continue
                nx /= nl
                ny /= nl
                nz /= nl
                if abs(ny) > 0.15:
                    continue
                nxl = math.hypot(nx, nz)
                if nxl < 1e-4:
                    continue
                nx /= nxl
                nz /= nxl
                # Find horizontal edge near ground or widest horizontal span along tangent (-nz, nx)
                tx, tz = -nz, nx
                pts = [p0, p1, p2]
                ts = [p[0] * tx + p[2] * tz for p in pts]
                t_min, t_max = min(ts), max(ts)
                w = t_max - t_min
                if w < 3.5:
                    continue
                t_mid = (t_min + t_max) * 0.5
                p_n = pts[0][0] * nx + pts[0][2] * nz
                mx = tx * t_mid + nx * p_n
                mz = tz * t_mid + nz * p_n
                key = (round(mx, 0), round(mz, 0), round(nx, 1), round(nz, 1))
                prev = walls.get(key)
                h = max_y - 0.15
                if prev is None or h > prev[5] or w > prev[4]:
                    walls[key] = (mx, mz, nx, nz, w, h, tx, tz)
    return list(walls.values())

# Identify GLB tiles intersecting target bbox (x in [-880, 120], z in [-1600, 1450])
T = city["tile_size"]
bx0 = city["bbox"]["x0"] - city["bbox"]["ring"]
bz1 = city["bbox"]["z1"] + city["bbox"]["ring"]
tile_files = set()
for x in range(-880, 160, 250):
    for z in range(-1600, 1500, 250):
        ix = int(math.floor((x - bx0) / T))
        iz = int(math.floor((bz1 - z) / T))
        fn = f"nt_city_{ix:02d}_{iz:02d}.glb"
        if os.path.exists(os.path.join(MODELS_DIR, fn)):
            tile_files.add(fn)

print("Scanning GLB tiles:", sorted(tile_files))

candidates = []  # (priority, road_name, mx, mz, nx, nz, w, h, tx, tz, src)

def consider_wall(mx, mz, nx, nz, w, h, tx, tz, src):
    if w < 3.8 or h < 4.0 or mx < -880 or mx > 120 or mz < -1600 or mz > 1450:
        return
    if is_excluded(mx, mz):
        return
    for rname, segs, dmin, dmax, west_only in corridors:
        if west_only:
            tpx = tp_center_x(mz)
            if tpx is None or mx > tpx - 6.0:
                continue
        dist, to_rx, to_rz = nearest_seg(segs, mx, mz)
        if dmin <= dist <= dmax:
            if nx * to_rx + nz * to_rz > 0.72:
                # Prioritize central core z in [-650, 1300] and Tran Phu / NTT first
                r_prio = 0 if rname == "Trần Phú" else (1 if rname == "Nguyễn Thiện Thuật" else (2 if rname == "Hùng Vương" else 3))
                z_pen = 0.0 if (-650 <= mz <= 1300) else abs(mz + 650) * 0.002
                src_prio = 0 if src == "osm" else 0.5
                candidates.append((r_prio + z_pen + src_prio, rname, mx, mz, nx, nz, w, h, tx, tz))
                return

for fn in sorted(tile_files):
    for (mx, mz, nx, nz, w, h, tx, tz) in load_glb_nt_bld(os.path.join(MODELS_DIR, fn)):
        consider_wall(mx, mz, nx, nz, w, h, tx, tz, "osm")

# Also scan nt_gen_houses.bin
gb = open(GEN_BIN, "rb").read()
gn = struct.unpack_from("<I", gb, 6)[0]
off = 10
for _ in range(gn):
    ox, oz, ux, uz = struct.unpack_from("<ffff", gb, off)
    wi, di, hi = struct.unpack_from("<HHH", gb, off + 16)
    off += 24
    w, h = wi / 100.0, hi / 100.0
    mx, mz = ox + ux * w * 0.5, oz + uz * w * 0.5
    if -880 < mx < 120 and -1600 < mz < 1450:
        # Outward normal points toward street: (-uz, ux)
        nx, nz = -uz, ux
        consider_wall(mx, mz, nx, nz, w, h, ux, uz, "gen")

print(f"Raw street-facing wall candidates: {len(candidates)}")

# Sort by priority so OSM real walls & prime corridors claim spots first
candidates.sort(key=lambda c: c[0])

OPEN_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
ALL_SLOTS = list(range(16))

occupied = {}  # spatial hash grid 2.8 m
bays = []
counts = {"Trần Phú": 0, "Nguyễn Thiện Thuật": 0, "Hùng Vương": 0, "Lê Thánh Tôn": 0}
CAP = 720
CORRIDOR_CAPS = {"Trần Phú": 220, "Nguyễn Thiện Thuật": 220, "Hùng Vương": 140, "Lê Thánh Tôn": 160}

def is_occ(x, z, nx, nz):
    gx, gz = int(math.floor(x / 2.8)), int(math.floor(z / 2.8))
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            for (ox, oz, onx, onz) in occupied.get((gx + dx, gz + dz), ()):
                if (x - ox) ** 2 + (z - oz) ** 2 < 3.4 ** 2 and (nx * onx + nz * onz) > 0.65:
                    return True
    return False

def mark_occ(x, z, nx, nz):
    key = (int(math.floor(x / 2.8)), int(math.floor(z / 2.8)))
    occupied.setdefault(key, []).append((x, z, nx, nz))

for (_prio, rname, mx, mz, nx, nz, w, h, tx, tz) in candidates:
    if len(bays) >= CAP:
        break
    if counts[rname] >= CORRIDOR_CAPS.get(rname, 200):
        continue
    # Subdivide wide walls (>7.5 m) into tidy architectural bays (~5.0..6.0 m)
    if w > 7.5:
        n_bays = max(2, min(8, int(round(w / 5.4))))
        bay_w = w / n_bays
    else:
        n_bays = 1
        bay_w = min(6.4, max(3.9, w))
    for bi in range(n_bays):
        if len(bays) >= CAP or counts[rname] >= CORRIDOR_CAPS.get(rname, 200):
            break
        u = (bi + 0.5 - n_bays * 0.5) * bay_w
        bx = mx + tx * u + nx * 0.08  # +0.08 m outward prevents Z-fighting with OSM wall!
        bz = mz + tz * u + nz * 0.08
        if is_excluded(bx, bz) or is_occ(bx, bz, nx, nz):
            continue
        mark_occ(bx, bz, nx, nz)
        yaw = math.atan2(nx, nz)
        r = hash01(f"{bx:.1f}_{bz:.1f}_{rname}")
        r2 = hash01(f"s_{bx:.1f}_{bz:.1f}")
        r3 = hash01(f"c_{bx:.1f}_{bz:.1f}")
        # Style: 0=Shophouse, 1=Cafe/Boutique, 2=Coastal Hotel/Modern Tower
        if h >= 14.0 or (rname == "Trần Phú" and r > 0.42):
            style = 2
        elif r < 0.38 or rname == "Nguyễn Thiện Thuật" and r < 0.48:
            style = 1
        else:
            style = 0
        # Shop slot biased toward open commercial storefronts on premier tourist streets
        if rname in ("Trần Phú", "Nguyễn Thiện Thuật", "Hùng Vương") or r2 < 0.85:
            slot = OPEN_SLOTS[int(r2 * len(OPEN_SLOTS)) % len(OPEN_SLOTS)]
        else:
            slot = ALL_SLOTS[int(r2 * len(ALL_SLOTS)) % len(ALL_SLOTS)]
        color_idx = int(r3 * 8) % 8
        bays.append([
            round(bx, 2), round(bz, 2), round(yaw, 3),
            round(bay_w, 2), round(min(28.0, h), 2),
            style, slot, color_idx
        ])
        counts[rname] += 1

out_obj = {"version": 1, "bays": bays, "counts": counts}
with open(OUT_JSON, "w", encoding="utf-8") as f:
    json.dump(out_obj, f, separators=(",", ":"))

print("DONE extract_hero_frontages:")
print("  Total bays:", len(bays), "Per corridor:", counts)
print("  File size:", round(os.path.getsize(OUT_JSON) / 1024.0, 1), "KB")
