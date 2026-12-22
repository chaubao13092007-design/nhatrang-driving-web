#!/usr/bin/env python3
"""Dựng assets/models/supercar_gt.glb bằng cách ghép nhiều nguồn (giấy phép: docs/ASSETS_LICENSES.md mục 2b):
  * thân, kính, đèn, khoang lái, vô lăng, lốp, đĩa + cùm phanh: CarConcept (Khronos glTF-Sample-Assets, CC BY 4.0)
  * mâm 5 chấu carbon: CarbonFiberWheel (BabylonJS/Assets, CC BY 4.0)
  * cánh gió, khuếch tán, mép chia gió, hốc gió hông, nan thoát nhiệt, ống xả: dựng bằng mã ở đây

  python3 tools/vehicles/prepare_supercar.py [--src CarConcept.glb] [--wheel CarbonFiberWheel.glb] [--gltfpack đường/dẫn]

Cần: numpy, pillow, pygltflib, meshoptimizer (pip); gltfpack 1.3 để nén (tools/bin/, PATH, $GLTFPACK
hoặc --gltfpack). Không có --src/--wheel thì tải từ GitHub vào một thư mục tạm mới; tệp nguồn được kiểm
sha256 và chỉ được đọc như dữ liệu.

Hệ trục đầu ra (giống vios_15emt.glb): mét, +Z đầu xe, +X bên trái, +Y lên, gốc ở giữa hai cầu trên mặt đất.
Việc làm: co về chiều dài cơ sở 2,60 m; nắn hai bánh trước về thẳng; đổi khoang 4 ghế kim cương (lái giữa)
thành lái bên trái; gỡ mọi logo/chữ (ảnh logo, chữ nổi trên hông lốp, huy hiệu vô lăng); thêm dải đèn,
gương trong xe, bệ tỳ tay; gộp lưới theo vật liệu; ghi số đo vào extras của nút GT_Body.

Mã loại bề mặt của vật liệu dùng chung (GT_M_Surf) nằm ở kênh alpha của COLOR_0: a = mã / 15.
Bảng độ nhám/kim loại tương ứng ở src/car_materials.js (SURF).
"""
import argparse
import hashlib
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

import meshoptimizer
import numpy as np
import pygltflib
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/models/supercar_gt.glb"
SRC_URL = "https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb"
SRC_SHA256 = "c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b"
TARGET_WHEELBASE = 2.60
WHEEL_URL = "https://raw.githubusercontent.com/BabylonJS/Assets/45ed004fdd76b7291b6ce89c511554ecd1ca1eb5/meshes/CarbonFiberWheel.glb"
WHEEL_SHA256 = "3a504b34621a3cf87c4b2b7753a0af827fc42f9625a5a6afa1f94d3353838aac"
RIM_RADIUS = 0.292               # bán kính mâm trong lốp, đơn vị gốc

# mã bề mặt (khớp SURF trong src/car_materials.js)
GLOSS_BLACK, MATTE_BLACK, DARK_METAL, POLISHED, ALLOY, RIM_DARK, RUBBER, DISC, CALIPER, LEATHER, ALCANTARA, PLASTIC, TREAD = range(13)

DRIVER_DX = 0.45                 # dời cụm lái (mô hình gốc ngồi giữa) sang trái, đơn vị gốc
SIDE_SEAT_DZ = 0.65              # hai ghế bên lùi sau -> dời lên đúng hàng ghế lái
SIDE_SEAT_DX = -0.06
# gương ngoài đưa ra vè trước (dựng thêm cuống); vị trí chọn bằng cách bắn tia từ mắt người lái
# để trụ A và gương trong không che. Đơn vị gốc, 1 = trái.
MIRROR_MOVE = {1: np.array([-0.124, 0.056, 0.795]), -1: np.array([0.120, -0.020, 0.905])}
MIRROR_YAW = {1: -0.56, -1: 0.34}            # xoay theo vị trí mới (rad)
EYE_SRC = np.array([DRIVER_DX, 0.955, 0.36])  # mắt người lái, toạ độ gốc


# ---------------------------------------------------------------- đọc nguồn
def load_source(path):
    g = pygltflib.GLTF2().load(str(path))
    blob = g.binary_blob()
    ctype = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}

    def acc(i):
        a = g.accessors[i]
        bv = g.bufferViews[a.bufferView]
        t = ctype[a.componentType]
        size = t().itemsize * ncomp[a.type]
        stride = bv.byteStride or size
        off = (bv.byteOffset or 0) + (a.byteOffset or 0)
        raw = np.frombuffer(blob, np.uint8, count=stride * (a.count - 1) + size, offset=off)
        out = np.lib.stride_tricks.as_strided(raw, (a.count, size), (stride, 1)).copy()
        return out.view(t).reshape(a.count, ncomp[a.type])

    def matrix(n):
        if n.matrix:
            return np.array(n.matrix).reshape(4, 4).T
        T, R, S = np.eye(4), np.eye(4), np.eye(4)
        if n.translation:
            T[:3, 3] = n.translation
        if n.rotation:
            x, y, z, w = n.rotation
            R[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        if n.scale:
            S[:3, :3] = np.diag(n.scale)
        return T @ R @ S

    prims = []

    def walk(i, parent, chain):
        n = g.nodes[i]
        W = parent @ matrix(n)
        name = n.name or (chain[-1] + "_Tyre")
        if n.mesh is not None:
            for p in g.meshes[n.mesh].primitives:
                v = acc(p.attributes.POSITION).astype(np.float64) @ W[:3, :3].T + W[:3, 3]
                nm = acc(p.attributes.NORMAL).astype(np.float64) @ np.linalg.inv(W[:3, :3])
                nm /= np.linalg.norm(nm, axis=1, keepdims=True) + 1e-12
                idx = acc(p.indices).reshape(-1, 3).astype(np.int64)
                if np.linalg.det(W[:3, :3]) < 0:
                    idx = idx[:, ::-1]
                uv = acc(p.attributes.TEXCOORD_0).astype(np.float64) if p.attributes.TEXCOORD_0 is not None else np.zeros((len(v), 2))
                uv1 = acc(p.attributes.TEXCOORD_1).astype(np.float64) if p.attributes.TEXCOORD_1 is not None else None
                mat = g.materials[p.material].name or f"mat{p.material}"
                prims.append(dict(node=name, chain=chain + [name], mat=mat, v=v, n=nm, i=idx, uv=uv, uv1=uv1))
        for c in n.children or []:
            walk(c, W, chain + [name])

    for r in g.scenes[g.scene or 0].nodes:
        walk(r, np.eye(4), [])

    def image(i):
        bv = g.bufferViews[g.images[i].bufferView]
        return Image.open(io.BytesIO(blob[bv.byteOffset:bv.byteOffset + bv.byteLength]))

    return prims, image


# ---------------------------------------------------------------- tiện ích lưới
def part(v, n, i, uv=None, uv1=None):
    return dict(v=v, n=n, i=i, uv=uv if uv is not None else np.zeros((len(v), 2)), uv1=uv1)


def take(p, mask):
    """Chỉ giữ các tam giác theo mask, dồn lại đỉnh."""
    idx = p["i"][mask]
    used, inv = np.unique(idx, return_inverse=True)
    q = dict(p)
    for k in ("v", "n", "uv", "uv1"):
        q[k] = None if p[k] is None else p[k][used]
    q["i"] = inv.reshape(-1, 3)
    return q


def components(p):
    """Thành phần liên thông (hàn đỉnh trùng vị trí) -> nhãn cho từng tam giác."""
    _, weld = np.unique(np.round(p["v"], 4), axis=0, return_inverse=True)
    weld = weld.reshape(-1)
    parent = np.arange(weld.max() + 1)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    tri = weld[p["i"]]
    for a, b, c in tri:
        ra, rb, rc = find(a), find(b), find(c)
        parent[rb] = ra
        parent[find(rc)] = ra
    return np.array([find(a) for a in tri[:, 0]])


def face_normals(p):
    t = p["v"][p["i"]]
    fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    a = np.linalg.norm(fn, axis=1)
    return fn / (a[:, None] + 1e-12), a * 0.5


def simplify(p, ratio, error=0.02):
    idx = p["i"].astype(np.uint32).reshape(-1)
    dst = np.zeros_like(idx)
    n = meshoptimizer.simplify(dst, idx, p["v"].astype(np.float32), target_index_count=int(len(idx) * ratio) // 3 * 3,
                               target_error=error)
    q = dict(p)
    q["i"] = dst[:n].astype(np.int64).reshape(-1, 3)
    return take(q, np.ones(len(q["i"]), bool))


def flat_mesh(quads):
    """Danh sách tứ giác (4 đỉnh, CCW nhìn từ ngoài) -> lưới pháp tuyến phẳng."""
    v, n, i, uv = [], [], [], []
    for q in quads:
        q = np.asarray(q, float)
        nn = np.cross(q[1] - q[0], q[2] - q[0])
        if np.linalg.norm(nn) < 1e-10:
            nn = np.cross(q[2] - q[0], q[3] - q[0])
        nn /= np.linalg.norm(nn) + 1e-12
        b = len(v)
        v.extend(q)
        n.extend([nn] * 4)
        uv.extend([[0, 0], [1, 0], [1, 1], [0, 1]])
        i.extend([[b, b + 1, b + 2], [b, b + 2, b + 3]])
    return part(np.array(v), np.array(n), np.array(i), np.array(uv, float))


def prism(profile, x0, x1):
    """Lăng trụ: biên dạng [(z, y)] (ngược chiều kim đồng hồ trong mặt z-y) kéo từ x0 đến x1."""
    quads = []
    m = len(profile)
    c = np.mean(profile, axis=0)
    for k in range(m):
        (z0, y0), (z1, y1) = profile[k], profile[(k + 1) % m]
        q = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)]
        nn = np.cross(np.subtract(q[1], q[0]), np.subtract(q[2], q[0]))
        out = np.array([0, (y0 + y1) / 2 - c[1], (z0 + z1) / 2 - c[0]])
        quads.append(q if np.dot(nn, out) > 0 else q[::-1])
        for x, s in ((x0, -1), (x1, 1)):
            cap = [(x, c[1], c[0]), (x, y0, z0), (x, y1, z1), (x, c[1], c[0])]
            nn = np.cross(np.subtract(cap[1], cap[0]), np.subtract(cap[2], cap[0]))
            quads.append(cap if nn[0] * s > 0 else cap[::-1])
    return flat_mesh(quads)


def raycast(tris, o, d):
    """Möller–Trumbore trên mọi tam giác; trả (khoảng cách nhỏ nhất, pháp tuyến) hoặc None."""
    a = tris[:, 0]
    e1, e2 = tris[:, 1] - a, tris[:, 2] - a
    h = np.cross(d, e2)
    det = np.einsum("ij,ij->i", e1, h)
    ok = np.abs(det) > 1e-12
    inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
    s = o - a
    u = np.einsum("ij,ij->i", s, h) * inv
    q = np.cross(s, e1)
    v = (q @ d) * inv
    t = np.einsum("ij,ij->i", e2, q) * inv
    ok &= (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (t > 1e-4)
    if not ok.any():
        return None
    k = np.where(ok)[0][np.argmin(t[ok])]
    nn = np.cross(e1[k], e2[k])
    nn /= np.linalg.norm(nn)
    return t[k], (nn if np.dot(nn, d) < 0 else -nn)


def surface_strip(tris, xs, y_of_x, half, from_z, lift=0.012):
    """Dải đèn bám theo vỏ xe: bắn tia dọc trục z từ from_z vào thân."""
    d = np.array([0, 0, -np.sign(from_z)], float)
    rows = []
    for x in np.linspace(xs[0], xs[-1], max(len(xs), 36)):
        row = []
        for y in y_of_x(x) + half(x) * np.linspace(-1, 1, 5):
            hit = raycast(tris, np.array([x, y, from_z]), d)
            if hit is None:
                raise SystemExit(f"dải đèn trượt khỏi thân xe tại x={x:.2f} y={y:.2f}")
            row.append(np.array([x, y, from_z]) + d * hit[0] - d * lift)
        rows.append(row)
    quads = []
    for k in range(len(rows) - 1):
        for j in range(4):
            q = [rows[k][j], rows[k + 1][j], rows[k + 1][j + 1], rows[k][j + 1]]
            nn = np.cross(q[1] - q[0], q[2] - q[0])
            quads.append(q if nn[2] * np.sign(from_z) > 0 else q[::-1])
    return flat_mesh(quads)


def rot_y(a):
    return np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])


def center_of(prims):
    v = np.concatenate([p["v"] for p in prims])
    return (v.min(0) + v.max(0)) / 2


def planar_uv(p):
    """UV theo mét (chiếu theo trục pháp tuyến chính) cho chi tiết carbon tự dựng."""
    axis = np.argmax(np.abs(p["n"]), axis=1)
    cols = np.array([[2, 1], [0, 2], [0, 1]])[axis]
    return dict(p, uv=np.take_along_axis(p["v"], cols, 1) * TARGET_SCALE_HINT)


def weld(p):
    key = np.round(p["v"] * 4000)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    q = dict(p)
    for k in ("v", "n", "uv"):
        q[k] = p[k][first]
    q["uv1"] = None
    q["i"] = inv.reshape(-1)[p["i"]]
    return q


def ring_tube(center, axis_z, r_out, r_in, depth, seg=24):
    """Ống ngắn dọc trục z (ống xả): mặt ngoài, mặt trong, vành miệng. axis_z = chiều miệng ống."""
    a = np.linspace(0, 2 * np.pi, seg + 1)
    pt = lambda r, k, z: np.array([center[0] + r * np.cos(a[k]), center[1] + r * np.sin(a[k]), center[2] + z * axis_z])
    out, inner, lip = [], [], []
    for k in range(seg):
        for quads, q, want in ((out, [pt(r_out, k, -depth), pt(r_out, k + 1, -depth), pt(r_out, k + 1, 0), pt(r_out, k, 0)], 1),
                               (inner, [pt(r_in, k, -depth), pt(r_in, k + 1, -depth), pt(r_in, k + 1, 0), pt(r_in, k, 0)], -1),
                               (lip, [pt(r_in, k, 0), pt(r_out, k, 0), pt(r_out, k + 1, 0), pt(r_in, k + 1, 0)], 0)):
            nn = np.cross(q[1] - q[0], q[2] - q[0])
            ref = np.array([0, 0, axis_z]) if want == 0 else (np.mean(q, axis=0) - center) * [1, 1, 0] * want
            quads.append(q if np.dot(nn, ref) > 0 else q[::-1])
    hub = center + [0, 0, -depth * 0.6 * axis_z]
    cap = []
    for k in range(seg):
        q = [hub, pt(r_in, k, -depth * 0.6), pt(r_in, k + 1, -depth * 0.6), hub]
        nn = np.cross(q[1] - q[0], q[2] - q[0])
        cap.append(q if nn[2] * axis_z > 0 else q[::-1])
    return flat_mesh(out + lip), flat_mesh(inner + cap)


def add_rims(car, wheel_path, tyre_centers):
    """Mâm CarbonFiberWheel (trục gốc +Z, mặt ngoài phía +Z) thay mâm cũ; bỏ ảnh (có huy hiệu glTF)."""
    src, _ = load_source(wheel_path)
    rim = crease_normals(simplify(weld(src[0]), 0.24, 0.006))
    k = RIM_RADIUS / np.hypot(src[0]["v"][:, 0], src[0]["v"][:, 1]).max()
    r = np.hypot(rim["v"][:, 0], rim["v"][:, 1]) * k
    col = np.tile([0.22, 0.22, 0.235, RIM_DARK / 15.0], (len(r), 1))
    col[r > RIM_RADIUS - 0.045] = [0.66, 0.67, 0.69, ALLOY / 15.0]   # vành ngoài phay bóng
    col[r < 0.062] = [0.20, 0.20, 0.21, POLISHED / 15.0]             # nắp trục
    for tag, c in tyre_centers.items():
        side = 1 if c[0] > 0 else -1
        R = rot_y(side * np.pi / 2)
        x_face = abs(c[0]) + 0.122
        off = np.array([side * (x_face - 0.039 * k), c[1], c[2]])
        q = dict(rim, v=(rim["v"] * k) @ R.T + off, n=rim["n"] @ R.T)
        car.add(f"GT_Wheel_{tag}", "GT_M_Surf", q)
        car.groups[(f"GT_Wheel_{tag}", "GT_M_Surf")][-1]["col"] = col
        # lòng mâm tối phía sau chấu
        a = np.linspace(0, 2 * np.pi, 33)
        x0, x1 = side * (abs(c[0]) - 0.11), side * (x_face - 0.07)
        pt = lambda x, t: np.array([x, c[1] + 0.287 * np.sin(t), c[2] + 0.287 * np.cos(t)])
        barrel = [[pt(x0, a[j]), pt(x1, a[j]), pt(x1, a[j + 1]), pt(x0, a[j + 1])] for j in range(32)]
        car.add(f"GT_Wheel_{tag}", "GT_M_Surf", flat_mesh(barrel), (0.02, 0.02, 0.022), DARK_METAL)


def add_aero(car, body_tris, rear_glass):
    carbon = lambda p: car.add("GT_Body", "GT_M_Carbon", planar_uv(p))
    black = lambda p: car.add("GT_Body", "GT_M_Surf", p, (0.006, 0.006, 0.007), MATTE_BLACK)

    def hit(o, d, tris=body_tris):
        o, d = np.array(o, float), np.array(d, float)
        # tia rơi đúng khe giữa hai tấm vỏ thì nhích sang bên vài mm
        for nudge in (0.0, 0.006, -0.006, 0.014, -0.014):
            h = raycast(tris, o + [0, 0, nudge] if d[2] == 0 else o + [0, nudge, 0], d)
            if h is not None and (best := o + d * h[0]) is not None and (d[0] == 0 or abs(best[0]) > 0.9):
                return best
        raise SystemExit(f"tia trượt thân xe từ {o} theo {d}")

    # cánh gió sau: tiết diện cánh máy bay lật ngược + hai tấm đầu cánh + hai trụ
    wing = [(-1.55, 1.092), (-1.585, 1.108), (-1.66, 1.114), (-1.76, 1.126), (-1.85, 1.150), (-1.845, 1.138),
            (-1.76, 1.098), (-1.66, 1.078), (-1.585, 1.078)]
    carbon(prism(wing, -0.80, 0.80))
    for s in (-1, 1):
        carbon(prism([(-1.54, 1.06), (-1.86, 1.08), (-1.87, 1.17), (-1.60, 1.13)], *sorted((s * 0.80, s * 0.815))))
        foot = hit([s * 0.40, 3, -1.70], [0, -1, 0])[1] - 0.02
        carbon(prism([(-1.66, foot), (-1.73, foot), (-1.78, 1.10), (-1.68, 1.09)], *sorted((s * 0.388, s * 0.412))))

    # khuếch tán gió: tấm đáy vát lên + 4 gân
    plate = [[(-0.66, 0.095, -1.45), (0.66, 0.095, -1.45), (0.66, 0.215, -1.93), (-0.66, 0.215, -1.93)]]
    carbon(flat_mesh(plate))
    for x in (-0.54, -0.19, 0.19, 0.54):
        carbon(prism([(-1.46, 0.10), (-1.93, 0.075), (-1.955, 0.235), (-1.90, 0.24)], x - 0.011, x + 0.011))

    # mép chia gió trước, chạy theo đường viền mũi xe
    rows = []
    for x in np.linspace(-0.80, 0.80, 17):
        z = hit([x, 0.17, 4], [0, 0, -1])[2]
        rows.append((x, z - 0.10, z + 0.045))
    quads = []
    for (xa, za0, za1), (xb, zb0, zb1) in zip(rows, rows[1:]):
        for y, up in ((0.118, True), (0.096, False)):
            q = [(xa, y, za1), (xb, y, zb1), (xb, y, zb0), (xa, y, za0)]
            quads.append(q if up else q[::-1])
        quads.append([(xa, 0.096, za1), (xb, 0.096, zb1), (xb, 0.118, zb1), (xa, 0.118, za1)])
    carbon(flat_mesh(quads))

    # hốc gió hông trước bánh sau (báo hiệu máy đặt sau)
    for s in (-1, 1):
        def band(z0, z1, lo, hi, lift, n=10):
            rows = []
            for z in np.linspace(z0, z1, n):
                t = (z - z0) / (z1 - z0)
                ya, yb = lo[0] + (lo[1] - lo[0]) * t, hi[0] + (hi[1] - hi[0]) * t
                rows.append([hit([s * 3, y, z], [-s, 0, 0]) + [s * lift, 0, 0] for y in np.linspace(ya, yb, 4)])
            quads = []
            for a, b in zip(rows, rows[1:]):
                for j in range(3):
                    q = [a[j], b[j], b[j + 1], a[j + 1]]
                    quads.append(q if np.cross(q[1] - q[0], q[2] - q[0])[0] * s > 0 else q[::-1])
            return flat_mesh(quads)

        black(band(-0.80, -0.49, (0.575, 0.47), (0.665, 0.77), 0.006))
        for f in (0.30, 0.68):   # hai nan cùng màu sơn
            lo = (0.575 + 0.09 * f - 0.012, 0.47 + 0.30 * f - 0.018)
            car.add("GT_Body", "GT_M_Paint", band(-0.80, -0.475, lo, (lo[0] + 0.022, lo[1] + 0.034), 0.022))

    # nan thoát nhiệt khoang máy trên kính sau
    deck = np.concatenate([rear_glass, body_tris])
    for z in (-1.36, -1.20, -1.04, -0.88):
        xs = np.linspace(-0.40, 0.40, 9)
        back = [hit([x, 3, z - 0.035], [0, -1, 0], deck) + [0, 0.006, 0] for x in xs]
        front = [hit([x, 3, z + 0.035], [0, -1, 0], deck) + [0, 0.030, 0] for x in xs]
        quads = [[back[j], front[j], front[j + 1], back[j + 1]] for j in range(8)]
        black(flat_mesh([q if np.cross(q[1] - q[0], q[2] - q[0])[1] > 0 else q[::-1] for q in quads]))

    # ống xả đôi giữa đuôi
    for x in (-0.115, 0.115):
        z = hit([x, 0.575, -4], [0, 0, 1])[2]
        metal, dark = ring_tube(np.array([x, 0.575, z - 0.035]), -1, 0.072, 0.056, 0.09)
        car.add("GT_Body", "GT_M_Surf", metal, (0.75, 0.74, 0.72), POLISHED)
        car.add("GT_Body", "GT_M_Surf", dark, (0.004, 0.004, 0.004), MATTE_BLACK)


def add_mirror_stalk(car, body_tris, c, side):
    """Cuống gương: thanh vát từ mặt vè trước lên đáy vỏ gương."""
    x = c[0]
    h = raycast(body_tris, np.array([x, 2.0, c[2] + 0.03]), np.array([0, -1.0, 0]))
    base = 2.0 - h[0] - 0.015
    foot = [np.array([x + dx, base, c[2] + 0.03 + dz]) for dx, dz in ((-0.022, -0.045), (0.022, -0.045), (0.022, 0.045), (-0.022, 0.045))]
    head = [np.array([c[0] - side * 0.04 + dx, c[1] - 0.012, c[2] + 0.015 + dz]) for dx, dz in ((-0.018, -0.022), (0.018, -0.022), (0.018, 0.022), (-0.018, 0.022))]
    mid = np.mean(foot + head, axis=0)
    quads = []
    for k in range(4):
        q = [foot[k], foot[(k + 1) % 4], head[(k + 1) % 4], head[k]]
        out = np.mean(q, axis=0) - mid
        quads.append(q if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), out) > 0 else q[::-1])
    car.add("GT_Body", "GT_M_Carbon", planar_uv(flat_mesh(quads)))


def crease_normals(p, angle=38.0):
    """Tách đỉnh theo góc gấp rồi tính lại pháp tuyến (sau khi giản lưới)."""
    t = p["v"][p["i"]]
    fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    fu = fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12)
    around = {}
    for f, tri in enumerate(p["i"]):
        for v in tri:
            around.setdefault(int(v), []).append(f)
    lim = np.cos(np.radians(angle))
    v, n, idx, seen = [], [], np.zeros_like(p["i"]), {}
    for f, tri in enumerate(p["i"]):
        for k, vert in enumerate(tri):
            group = tuple(g for g in around[int(vert)] if fu[g] @ fu[f] > lim) or (f,)
            key = (int(vert), group)
            if key not in seen:
                nn = fn[list(group)].sum(0)
                seen[key] = len(v)
                v.append(p["v"][vert])
                n.append(nn / (np.linalg.norm(nn) + 1e-12))
            idx[f, k] = seen[key]
    return part(np.array(v), np.array(n), idx)


# ---------------------------------------------------------------- dựng xe
class Car:
    def __init__(self):
        self.groups = {}   # (nút, vật liệu) -> [phần]

    def add(self, node, mat, p, color=None, surf=None):
        p = dict(p)
        if color is not None:
            p["col"] = np.tile([*color, surf / 15.0], (len(p["v"]), 1))
        self.groups.setdefault((node, mat), []).append(p)


def build(src_path, wheel_path):
    prims, image = load_source(src_path)
    by_node = {}
    for p in prims:
        by_node.setdefault(p["node"], []).append(p)

    # 1. Bánh trước đang đánh lái trong mô hình gốc -> quay về thẳng quanh tâm lốp
    for side in ("L", "R"):
        root = f"WheelFront{side}"
        group = [p for p in prims if root in p["chain"]]
        disc = by_node[root + "BrakeDisc"][0]["v"]
        w, e = np.linalg.eigh(np.cov((disc - disc.mean(0)).T))
        axis = e[:, 0] * np.sign(e[0, 0])
        R = rot_y(np.arctan2(axis[2], axis[0]))
        c = center_of([p for p in group if p["mat"].startswith("Tire")])
        for p in group:
            p["v"] = (p["v"] - c) @ R.T + c
            p["n"] = p["n"] @ R.T

    # 2. Ghế: bỏ ghế lái giữa, đưa hai ghế bên lên hàng trước
    for p in prims:
        if not p["node"].startswith("InteriorSeats"):
            continue
        lab = components(p)
        keep = np.ones(len(p["i"]), bool)
        moved = np.zeros(len(p["v"]), int)
        for c in np.unique(lab):
            m = lab == c
            v = p["v"][p["i"][m]].reshape(-1, 3)
            mid = (v.min(0) + v.max(0)) / 2
            if abs(mid[0]) > 0.3:
                moved[p["i"][m]] = 1 if mid[0] > 0 else -1
            elif mid[2] > 0:
                keep[m] = False
        p["v"] = p["v"] + np.stack([moved * SIDE_SEAT_DX, moved * 0, np.abs(moved) * SIDE_SEAT_DZ], 1)
        p.update(take(p, keep))

    # 3. Cụm lái sang trái; gương cửa về trước
    drive = ("InteriorSteering", "InteriorPedal")
    for p in prims:
        if p["node"].startswith(drive):
            p["v"] = p["v"] + [DRIVER_DX, 0, 0]

    for side, tag in ((1, "L"), (-1, "R")):
        group = [p for p in prims if p["node"].startswith(f"BodyDoor{tag}Mirror")]
        c = center_of(group)
        R = rot_y(MIRROR_YAW[side])
        for p in group:
            p["v"] = (p["v"] - c) @ R.T + c + MIRROR_MOVE[side]
            p["n"] = p["n"] @ R.T

    car = Car()
    body_tris = []
    dash_screen = None
    steer_rim = None

    # màu tuyến tính của từng vật liệu dùng chung
    interior = {
        "Interior 1": ((0.022, 0.022, 0.024), PLASTIC),
        "Interior 2": ((0.028, 0.027, 0.028), ALCANTARA),
        "Interior 3 Carmine": ((0.16, 0.006, 0.012), LEATHER),
        "Floormat": ((0.016, 0.016, 0.017), ALCANTARA),
        "Hardware": ((0.30, 0.30, 0.31), POLISHED),
        "Dashboard": ((0.018, 0.018, 0.02), PLASTIC),
        "Panel Sides": ((0.020, 0.019, 0.019), LEATHER),
        "Mechanical": ((0.045, 0.045, 0.048), DARK_METAL),
        "mat2": ((0.014, 0.014, 0.015), GLOSS_BLACK),
    }

    for p in prims:
        node, mat, chain = p["node"], p["mat"], p["chain"]
        wheel = next((c for c in chain if c.startswith("Wheel") and len(c) <= 11), None)
        if wheel:
            tag = ("F" if "Front" in wheel else "R") + wheel[-1]
            if mat == "Brake":
                car.add(f"GT_Caliper_{tag}", "GT_M_Surf", simplify(p, 0.4), (0.78, 0.45, 0.02), CALIPER)
                continue
            if mat.startswith("Rim"):
                continue   # thay bằng mâm CarbonFiberWheel (add_rims)
            color, surf = {"Disc": ((0.28, 0.27, 0.26), DISC), "Tireside": ((0.014, 0.014, 0.015), RUBBER),
                           "Tiretread": ((0.012, 0.012, 0.013), TREAD)}[mat]
            if mat == "Tiretread":
                p = dict(p, uv=p["uv"] * [1, 4] + [0, 1.5])
            elif mat == "Tireside":
                p = dict(p, uv=np.zeros_like(p["uv"]))   # bỏ ảnh logo và chữ nổi hông lốp
            car.add(f"GT_Wheel_{tag}", "GT_M_Surf", p, color, surf)
            continue

        if node == "InteriorSteeringEmblem":
            continue
        if node.startswith("InteriorSteeringWheel"):
            if node.endswith("02"):
                steer_rim = p["v"].copy()
            color, surf = interior[mat] if mat != "mat2" else ((0.012, 0.012, 0.013), ALCANTARA)
            car.add("GT_SteeringWheel", "GT_M_Surf", p, color, surf)
            continue
        if node.startswith("Interior"):
            if node == "InteriorSteeringDash":
                fn, area = face_normals(p)
                screen = (fn[:, 2] < -0.7) & (fn[:, 1] > 0) & (p["uv"][p["i"]].max((1, 2)) > 0.5)
                dash_screen = take(p, screen)
                car.add("GT_Interior_Cluster", "GT_M_Cluster", dash_screen)
                p = take(p, ~screen)
            color, surf = interior[mat]
            car.add("GT_Interior", "GT_M_Surf", p, color, surf)
            continue

        if mat == "Glass":
            car.add("GT_Glass", "GT_M_Glass", p)
            continue
        if mat == "Mirror":
            fn, area = face_normals(p)
            big = np.round(fn, 1)
            keys, inv = np.unique(big, axis=0, return_inverse=True)
            main = keys[np.argmax(np.bincount(inv.reshape(-1), weights=area))]
            face = fn @ (main / np.linalg.norm(main)) > 0.9
            side = "L" if node == "BodyDoorLMirror" else "R"
            car.add(f"GT_MirrorGlass_{side}", f"GT_M_Mirror{side}", take(p, face))
            if (~face).any():
                car.add("GT_Body", "GT_M_Surf", take(p, ~face), (0.012, 0.012, 0.013), GLOSS_BLACK)
            continue
        if mat == "Headlight":
            car.add("GT_Lights_Head", "GT_M_Head", p)
            continue
        if mat == "Brakelight":
            car.add("GT_Lights_TailBrake", "GT_M_Tail", p)
            continue
        if mat == "Signallight":
            mx = p["v"][p["i"]][:, :, 0].mean(1)
            car.add("GT_Lights_TurnL", "GT_M_TurnL", take(p, mx > 0))
            car.add("GT_Lights_TurnR", "GT_M_TurnR", take(p, mx < 0))
            continue
        if mat == "License":
            uv = p["uv"] - p["uv"].min(0)
            car.add("GT_Body", "GT_M_Plate", dict(p, uv=uv / uv.max(0), uv1=None))
            continue

        body_tris.append(p["v"][p["i"]])
        if mat == "Paint 1 Carmine":
            car.add("GT_Body", "GT_M_Paint", p)
        elif mat == "Paint 2 Carmine":
            # carbon: đổi UV sang mét để vân sợi đều trên mọi tấm
            t, u = p["v"][p["i"]], p["uv"][p["i"]]
            a3 = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum()
            du, dv = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]
            a2 = np.abs(du[:, 0] * dv[:, 1] - du[:, 1] * dv[:, 0]).sum()
            car.add("GT_Body", "GT_M_Carbon", dict(p, uv=p["uv"] * np.sqrt(a3 / max(a2, 1e-9)) * TARGET_SCALE_HINT))
        else:
            q = p
            if node == "BodyWindshieldWipers":
                q = simplify(p, 0.14, 0.05)
            color, surf = {"Mechanical": ((0.035, 0.035, 0.038), DARK_METAL)}.get(mat, ((0.006, 0.006, 0.007), MATTE_BLACK))
            if "Gasket" in node or "Wiper" in node or "Handle" in node:
                surf = GLOSS_BLACK
            car.add("GT_Body", "GT_M_Surf", q, color, surf)

    # 4. Mâm thay thế và phần dựng thêm
    body_tris = np.concatenate(body_tris)
    tyre_c = {}
    for tag, root in (("FL", "WheelFrontL"), ("FR", "WheelFrontR"), ("RL", "WheelRearL"), ("RR", "WheelRearR")):
        tyre_c[tag] = center_of([p for p in prims if root in p["chain"] and p["mat"].startswith("Tire")])
    add_rims(car, wheel_path, tyre_c)
    for side, tag in ((1, "L"), (-1, "R")):
        add_mirror_stalk(car, body_tris, center_of([p for p in prims if p["node"].startswith(f"BodyDoor{tag}Mirror")]), side)
    add_aero(car, body_tris, np.concatenate([p["v"][p["i"]] for p in by_node["BodyRearwindow"]]))
    # 4a. đèn hậu chạy ngang + xi-nhan, đèn lùi, xi-nhan trước
    bar_y = lambda x: 0.80 + 0.035 * (abs(x) / 0.86) ** 3
    bar_h = lambda x: 0.011 + 0.010 * (abs(x) / 0.86) ** 2
    car.add("GT_Lights_TailBrake", "GT_M_Tail", surface_strip(body_tris, np.linspace(-0.66, 0.66, 45), bar_y, bar_h, -3))
    for side, name, mat in ((1, "GT_Lights_TurnL", "GT_M_TurnL"), (-1, "GT_Lights_TurnR", "GT_M_TurnR")):
        xs = np.sort(side * np.linspace(0.675, 0.87, 9))
        car.add(name, mat, surface_strip(body_tris, xs, bar_y, bar_h, -3))
        xs = np.sort(side * np.linspace(0.60, 0.84, 10))
        car.add(name, mat, surface_strip(body_tris, xs, lambda x: 0.47 + 0.12 * (abs(x) - 0.60), lambda x: 0.011, 4))
        xs = np.sort(side * np.linspace(0.26, 0.42, 5))
        car.add("GT_Lights_Reverse", "GT_M_Rev", surface_strip(body_tris, xs, lambda x: 0.41, lambda x: 0.014, -3))

    # 4b. bệ giữa (chỗ ghế lái cũ) + cần số
    console = prism([(-0.30, 0.10), (1.14, 0.10), (1.14, 0.41), (0.78, 0.38), (0.30, 0.36), (-0.30, 0.36)], -0.11, 0.11)
    car.add("GT_Interior", "GT_M_Surf", console, (0.016, 0.016, 0.017), LEATHER)
    top = prism([(0.45, 0.365), (0.86, 0.386), (0.86, 0.400), (0.45, 0.378)], -0.075, 0.075)
    car.add("GT_Interior", "GT_M_Surf", top, (0.012, 0.012, 0.013), GLOSS_BLACK)
    knob = prism([(0.70, 0.38), (0.75, 0.38), (0.755, 0.47), (0.705, 0.475)], -0.025, 0.025)
    car.add("GT_Interior", "GT_M_Surf", knob, (0.30, 0.30, 0.31), POLISHED)

    # 4c. gương trong xe: treo dưới mép trên kính lái
    glass_tris = np.concatenate([p["v"][p["i"]] for p in by_node["BodyWindshield"]])
    z_m = 0.56
    hit = raycast(glass_tris, np.array([0.0, 3.0, z_m]), np.array([0, -1.0, 0]))
    roof_y = 3.0 - hit[0]
    mc = np.array([0.0, roof_y - 0.075, z_m])
    to_eye = EYE_SRC - mc
    nrm = to_eye / np.linalg.norm(to_eye) + [0, 0, -1]
    nrm /= np.linalg.norm(nrm)
    right = np.cross([0, 1, 0], nrm)
    right /= np.linalg.norm(right)
    up = np.cross(nrm, right)

    def plate(c, w, h, cut):
        pts = [(-w + cut, -h), (w - cut, -h), (w, -h + cut), (w, h - cut), (w - cut, h), (-w + cut, h), (-w, h - cut), (-w, -h + cut)]
        v = np.array([c + right * x + up * y for x, y in pts])
        uv = np.array([[0.5 - x / (2 * w), 0.5 + y / (2 * h)] for x, y in pts])
        tri = np.array([[0, k, k + 1] for k in range(1, 7)])
        if np.dot(np.cross(v[1] - v[0], v[2] - v[0]), nrm) < 0:
            tri = tri[:, ::-1]
        return part(v, np.tile(nrm, (8, 1)), tri, uv), v

    face, _ = plate(mc + nrm * 0.012, 0.105, 0.034, 0.016)
    car.add("GT_MirrorGlass_C", "GT_M_MirrorC", face)
    _, rim_f = plate(mc + nrm * 0.010, 0.113, 0.042, 0.019)
    _, rim_b = plate(mc - nrm * 0.014, 0.092, 0.030, 0.016)
    shell = []
    for k in range(8):
        q = [rim_f[k], rim_b[k], rim_b[(k + 1) % 8], rim_f[(k + 1) % 8]]
        mid = np.mean(q, axis=0) - mc
        shell.append(q if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), mid) > 0 else q[::-1])
    for ring, sgn in ((rim_f, 1), (rim_b, -1)):
        for k in range(1, 7, 2):
            q = [ring[0], ring[k], ring[k + 1], ring[(k + 2) % 8]]
            shell.append(q if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), nrm) * sgn > 0 else q[::-1])
    car.add("GT_Interior", "GT_M_Surf", flat_mesh(shell), (0.012, 0.012, 0.013), GLOSS_BLACK)
    stem = prism([(z_m + 0.012, mc[1] + 0.02), (z_m + 0.032, mc[1] + 0.02), (z_m + 0.045, roof_y), (z_m + 0.025, roof_y)], -0.009, 0.009)
    car.add("GT_Interior", "GT_M_Surf", stem, (0.012, 0.012, 0.013), GLOSS_BLACK)

    return car, dash_screen, steer_rim, image


TARGET_SCALE_HINT = TARGET_WHEELBASE / 2.799


# ---------------------------------------------------------------- chuyển hệ trục, đo, ghi
def finalize(car, dash_screen, steer_rim):
    allp = {k: merge(v) for k, v in car.groups.items()}
    wheel_c = {t: center_of([p for (n, _), p in allp.items() if n == f"GT_Wheel_{t}"]) for t in ("FL", "FR", "RL", "RR")}
    zf = (wheel_c["FL"][2] + wheel_c["FR"][2]) / 2
    zr = (wheel_c["RL"][2] + wheel_c["RR"][2]) / 2
    s = TARGET_WHEELBASE / (zf - zr)
    ground = min(p["v"][:, 1].min() for (n, _), p in allp.items() if n.startswith("GT_Wheel"))
    shift = np.array([0, ground, (zf + zr) / 2])
    X = lambda v: (np.asarray(v) - shift) * s
    for p in allp.values():
        p["v"] = X(p["v"])

    origins = {}
    for t in ("FL", "FR", "RL", "RR"):
        origins[f"GT_Wheel_{t}"] = origins[f"GT_Caliper_{t}"] = X(wheel_c[t])
    # vô lăng: tâm vành + trục (pháp tuyến mặt vành)
    c = X((steer_rim.min(0) + steer_rim.max(0)) / 2)
    w, e = np.linalg.eigh(np.cov((steer_rim - steer_rim.mean(0)).T))
    axis = e[:, 0] * np.sign(e[2, 0])          # hướng về đầu xe
    origins["GT_SteeringWheel"] = c

    def bbox(filt):
        v = np.concatenate([p["v"] for (n, _), p in allp.items() if filt(n)])
        return v.min(0), v.max(0)

    lo, hi = bbox(lambda n: True)
    low_body = np.concatenate([p["v"] for (n, _), p in allp.items() if n == "GT_Body"])
    low_body = low_body[low_body[:, 1] < 0.75]
    tyre = lambda t: bbox(lambda n: n == f"GT_Wheel_{t}")
    radius = lambda t: (tyre(t)[1][1] - tyre(t)[0][1]) / 2
    head = allp[("GT_Lights_Head", "GT_M_Head")]["v"]
    head = head[head[:, 0] > 0]

    # mặt đồng hồ
    fn, area = face_normals(dash_screen)
    n = (fn * area[:, None]).sum(0)
    n /= np.linalg.norm(n)
    up = np.array([0, 1.0, 0]) - n * n[1]
    up /= np.linalg.norm(up)
    right = np.cross(up, n)
    v = X(dash_screen["v"])
    a, b, d = v @ right, v @ up, v @ n
    pos = right * (a.max() + a.min()) / 2 + up * (b.max() + b.min()) / 2 + n * d.mean()

    r = lambda x: [round(float(k), 4) for k in x]
    dims = dict(
        wheelbase=round(float(TARGET_WHEELBASE), 4),
        trackFront=round(float(abs(origins["GT_Wheel_FL"][0] - origins["GT_Wheel_FR"][0])), 4),
        trackRear=round(float(abs(origins["GT_Wheel_RL"][0] - origins["GT_Wheel_RR"][0])), 4),
        wheelRadiusF=round(float(radius("FL")), 4),
        wheelRadiusR=round(float(radius("RL")), 4),
        length=round(float(hi[2] - lo[2]), 3),
        width=round(float(np.ptp(low_body[:, 0])), 3),   # không tính gương
        widthMirrors=round(float(hi[0] - lo[0]), 3),
        height=round(float(hi[1]), 3),
        zMin=round(float(lo[2]), 3),
        zMax=round(float(hi[2]), 3),
        lightPos=r([head[:, 0].mean(), head[:, 1].mean(), head[:, 2].max()]),
        eye=r(X(EYE_SRC)),
        steering=dict(pos=r(origins["GT_SteeringWheel"]), axis=r(axis), tilt=round(float(np.arctan2(-axis[1], axis[2])), 4)),
        cluster=dict(pos=r(pos), normal=r(n), up=r(up), w=round(float(a.max() - a.min()), 4), h=round(float(b.max() - b.min()), 4)),
    )
    return allp, origins, dims


def merge(parts):
    out = {k: [] for k in ("v", "n", "uv", "uv1", "col", "i")}
    base = 0
    has1 = any(p["uv1"] is not None for p in parts)
    for p in parts:
        nv = len(p["v"])
        out["v"].append(p["v"])
        out["n"].append(p["n"])
        out["uv"].append(p["uv"])
        if has1:
            # phần dựng thêm không có AO: trỏ vào ô trắng của ảnh AO (góc ảnh được tô trắng)
            out["uv1"].append(p["uv1"] if p["uv1"] is not None else np.full((nv, 2), 0.001))
        if "col" in p:
            out["col"].append(p["col"])
        out["i"].append(p["i"] + base)
        base += nv
    return {k: (np.concatenate(v) if v else None) for k, v in out.items()}


def write_glb(path, allp, origins, dims, image):
    blob = bytearray()
    J = dict(asset=dict(version="2.0", generator="prepare_supercar.py",
                        copyright="Body/interior (c) 2024 Darmstadt Graphics Group GmbH, Eric Chadwick; wheel rim from BabylonJS Assets; CC BY 4.0; modified"),
             scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[],
             textures=[], images=[], samplers=[dict(wrapS=10497, wrapT=10497)])

    def view(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        bv = dict(buffer=0, byteOffset=len(blob), byteLength=len(data))
        if target:
            bv["target"] = target
        blob.extend(data)
        J["bufferViews"].append(bv)
        return len(J["bufferViews"]) - 1

    def accessor(arr, ctype, typ, target=34962, norm=False, minmax=False):
        a = dict(bufferView=view(arr.tobytes(), target), componentType=ctype, count=len(arr), type=typ)
        if norm:
            a["normalized"] = True
        if minmax:
            a["min"], a["max"] = arr.min(0).tolist(), arr.max(0).tolist()
        J["accessors"].append(a)
        return len(J["accessors"]) - 1

    def texture(img, fmt, **kw):
        buf = io.BytesIO()
        img.save(buf, fmt, **kw)
        J["images"].append(dict(bufferView=view(buf.getvalue()), mimeType="image/" + ("jpeg" if fmt == "JPEG" else "png")))
        J["textures"].append(dict(source=len(J["images"]) - 1, sampler=0))
        return len(J["textures"]) - 1

    ao = image(2).convert("L").resize((1024, 1024), Image.LANCZOS)
    ao.paste(255, (0, 0, 8, 8))
    t_ao = texture(ao, "JPEG", quality=86)
    t_cluster = texture(image(6).convert("L").resize((512, 128), Image.LANCZOS), "PNG", optimize=True)
    t_tread = texture(image(12).convert("RGB").resize((256, 64), Image.LANCZOS), "PNG", optimize=True)

    mat_ids = {}

    def material(name, ao_on):
        if name in mat_ids:
            return mat_ids[name]
        m = dict(name=name, pbrMetallicRoughness=dict(metallicFactor=0.0, roughnessFactor=0.5))
        if ao_on:
            m["occlusionTexture"] = dict(index=t_ao, texCoord=1, strength=0.85)
        if name == "GT_M_Surf":
            m["normalTexture"] = dict(index=t_tread)
        if name == "GT_M_Cluster":
            m["emissiveTexture"] = dict(index=t_cluster)
            m["emissiveFactor"] = [1, 1, 1]
            m["pbrMetallicRoughness"]["baseColorFactor"] = [0.004, 0.004, 0.005, 1]
        J["materials"].append(m)
        mat_ids[name] = len(J["materials"]) - 1
        return mat_ids[name]

    nodes = {}
    for (node, mat), p in sorted(allp.items()):
        origin = origins.get(node, np.zeros(3))
        nm = p["n"] / (np.linalg.norm(p["n"], axis=1, keepdims=True) + 1e-12)
        attr = dict(POSITION=accessor((p["v"] - origin).astype(np.float32), 5126, "VEC3", minmax=True),
                    NORMAL=accessor(nm.astype(np.float32), 5126, "VEC3"),
                    TEXCOORD_0=accessor(p["uv"].astype(np.float32), 5126, "VEC2"))
        ao_on = p["uv1"] is not None and mat not in ("GT_M_Paint", "GT_M_Glass")
        if ao_on:
            attr["TEXCOORD_1"] = accessor(p["uv1"].astype(np.float32), 5126, "VEC2")
        if p["col"] is not None:
            attr["COLOR_0"] = accessor(p["col"].astype(np.float32), 5126, "VEC4")
        idx = p["i"].reshape(-1)
        big = len(p["v"]) > 65535
        prim = dict(attributes=attr, material=material(mat, ao_on),
                    indices=accessor(idx.astype(np.uint32 if big else np.uint16), 5125 if big else 5123, "SCALAR", 34963))
        if node not in nodes:
            J["meshes"].append(dict(name=node, primitives=[]))
            J["nodes"].append(dict(name=node, mesh=len(J["meshes"]) - 1))
            if node in origins:
                J["nodes"][-1]["translation"] = [float(x) for x in origin]
            nodes[node] = len(J["nodes"]) - 1
            J["scenes"][0]["nodes"].append(nodes[node])
        J["meshes"][J["nodes"][nodes[node]]["mesh"]]["primitives"].append(prim)
    J["nodes"][nodes["GT_Body"]]["extras"] = dict(dims=dims)

    while len(blob) % 4:
        blob.append(0)
    J["buffers"] = [dict(byteLength=len(blob))]
    js = json.dumps(J, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))


def find_gltfpack(arg):
    for c in (arg, os.environ.get("GLTFPACK"), ROOT / "tools/bin/gltfpack.exe", ROOT / "tools/bin/gltfpack", shutil.which("gltfpack")):
        if c and Path(c).is_file():
            return str(Path(c).resolve())
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    ap.add_argument("--wheel")
    ap.add_argument("--gltfpack")
    args = ap.parse_args()
    with tempfile.TemporaryDirectory(prefix="supercar_") as tmp:
        def fetch(given, name, url, sha):
            path = Path(given) if given else Path(tmp) / name
            if not given:
                urllib.request.urlretrieve(url, path)
            got = hashlib.sha256(path.read_bytes()).hexdigest()
            if got != sha:
                raise SystemExit(f"sha256 của {name} không khớp: {got}")
            return path

        src = fetch(args.src, "CarConcept.glb", SRC_URL, SRC_SHA256)
        wheel = fetch(args.wheel, "CarbonFiberWheel.glb", WHEEL_URL, WHEEL_SHA256)
        car, screen, rim, image = build(src, wheel)
        allp, origins, dims = finalize(car, screen, rim)
        raw = Path(tmp) / "raw.glb"
        write_glb(raw, allp, origins, dims, image)
        pack = find_gltfpack(args.gltfpack)
        OUT.parent.mkdir(parents=True, exist_ok=True)
        if not pack:
            raise SystemExit("Không thấy gltfpack (đặt vào tools/bin/ hoặc $GLTFPACK).")
        # -noq: không lượng tử hoá vị trí/UV; -cc: nén Meshopt; -kn/-km/-ke/-kv: giữ tên, vật liệu, extras, thuộc tính
        subprocess.run([pack, "-i", str(raw), "-o", str(OUT), "-noq", "-cc", "-kn", "-km", "-ke", "-kv"], check=True)
    tris = sum(len(p["i"]) for p in allp.values())
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size / 1e6:.2f} MB, {tris} tam giác, {len(allp)} lệnh vẽ")
    print(json.dumps(dims, ensure_ascii=False))


if __name__ == "__main__":
    sys.exit(main())
