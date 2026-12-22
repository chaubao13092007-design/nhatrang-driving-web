#!/usr/bin/env python3
"""Dựng assets/models/supercar_gt.glb (giấy phép: docs/ASSETS_LICENSES.md mục 2b):
  * thân, kính, đèn, khoang lái, vô lăng: CarConcept (Khronos glTF-Sample-Assets, CC BY 4.0), đã sửa
  * dựng bằng mã ở đây: mâm, lốp, đĩa + kẹp phanh, cánh gió, khuếch tán, hốc gió + lưới, cụm thấu kính,
    ống xả, màn hình giữa, cửa gió, nút bấm, lẫy số, gương trong, cuống gương, dải đèn

  python3 tools/vehicles/prepare_supercar.py [--src CarConcept.glb] [--gltfpack đường/dẫn]

Cần: numpy, pillow, pygltflib, meshoptimizer (pip); gltfpack 1.3 để nén (tools/bin/, PATH, $GLTFPACK
hoặc --gltfpack). Không có --src thì tải từ GitHub vào một thư mục tạm mới; tệp nguồn được kiểm
sha256 và chỉ được đọc như dữ liệu.

Hệ trục đầu ra (giống vios_15emt.glb): mét, +Z đầu xe, +X bên trái, +Y lên, gốc ở giữa hai cầu trên mặt đất.
Việc làm: co về chiều dài cơ sở 2,60 m; nắn hai bánh trước về thẳng; đổi khoang 4 ghế kim cương (lái giữa)
thành lái bên trái; gỡ mọi logo/chữ (ảnh logo, huy hiệu vô lăng); thêm chi tiết mặt trước, đuôi, khoang lái; gộp lưới theo vật liệu; ghi số đo vào extras của nút GT_Body.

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

# mã bề mặt (khớp SURF trong src/car_materials.js)
GLOSS_BLACK, MATTE_BLACK, DARK_METAL, POLISHED, ALLOY, RIM_DARK, RUBBER, DISC, CALIPER, LEATHER, ALCANTARA, PLASTIC, TREAD = range(13)

DRIVER_DX = 0.45                 # dời cụm lái (mô hình gốc ngồi giữa) sang trái, đơn vị gốc
SIDE_SEAT_DZ = 0.65              # hai ghế bên lùi sau -> dời lên đúng hàng ghế lái
SIDE_SEAT_DX = -0.06
# gương ngoài đưa ra vè trước (dựng thêm cuống); vị trí chọn bằng cách bắn tia từ mắt người lái
# để trụ A và gương trong không che. Đơn vị gốc, 1 = trái.
MIRROR_MOVE = {1: np.array([-0.124, -0.022, 0.860]), -1: np.array([0.120, -0.030, 0.905])}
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


# ---------------------------------------------------------------- phần dựng thêm (toạ độ cho sẵn theo mét đích)
TYRE_R, RIM_R = 0.357, 0.278
TRACK_HALF = 0.855               # tâm lốp cách mặt phẳng giữa (m)
SX = 0.968                       # bóp ngang thân xe cho bề ngang ~2,0 m


def oriented(quads, ref):
    """flat_mesh với mỗi tứ giác quay ra xa điểm ref."""
    out = []
    for q in quads:
        q = np.asarray(q, float)
        nn = np.cross(q[2] - q[0], q[3] - q[1])
        out.append(q if np.dot(nn, q.mean(0) - ref) > 0 else q[::-1])
    return flat_mesh(out)


def hexa(p):
    """Khối 6 mặt từ 4 điểm đáy + 4 điểm nắp."""
    p = np.asarray(p, float)
    f = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return oriented([p[list(k)] for k in f], p.mean(0))


def box(c, ax, ay, az):
    c, ax, ay, az = (np.asarray(v, float) for v in (c, ax, ay, az))
    base = [c - ax - ay, c + ax - ay, c + ax + ay, c - ax + ay]
    return hexa([b - az for b in base] + [b + az for b in base])


def lathe(profile, seg=56):
    """Mặt tròn xoay quanh trục X từ biên dạng [(u, r)]; pháp tuyến trơn, gãy khi góc > 40 độ."""
    pr = np.asarray(profile, float)
    d = np.diff(pr, axis=0)
    sn = np.stack([-d[:, 1], d[:, 0]], 1)
    sn /= np.linalg.norm(sn, axis=1, keepdims=True) + 1e-12
    a = np.linspace(0, 2 * np.pi, seg + 1)
    v, n, i = [], [], []
    for j in range(len(d)):
        ends = []
        for k, nb in ((j, j - 1), (j + 1, j + 1)):
            nn = sn[j]
            if 0 <= nb < len(d) and sn[j] @ sn[nb] > 0.766:
                nn = sn[j] + sn[nb]
                nn = nn / np.linalg.norm(nn)
            ends.append((pr[k], nn))
        base = len(v)
        for t in a:
            for (u, r), (nu, nr) in ends:
                v.append([u, r * np.sin(t), r * np.cos(t)])
                n.append([nu, nr * np.sin(t), nr * np.cos(t)])
        for k in range(seg):
            q = base + 2 * k
            for tri in ([q, q + 1, q + 3], [q, q + 3, q + 2]):
                p0, p1, p2 = (np.array(v[x]) for x in tri)
                cr = np.cross(p1 - p0, p2 - p0)
                i.append(tri if cr @ (np.array(n[tri[0]]) + n[tri[1]] + n[tri[2]]) >= 0 else tri[::-1])
    return part(np.array(v), np.array(n), np.array(i))


def add_wheels(car, tyre_c):
    """Mâm 7 cặp chấu mảnh, lốp thành thấp gai đường trường, đĩa phanh khoan lỗ và kẹp phanh."""
    k = 1.0 / TARGET_SCALE_HINT
    for tag, c in tyre_c.items():
        side = 1 if c[0] > 0 else -1
        W = 0.136 if tag[0] == "F" else 0.150

        def put(node, p, color, surf):
            v, n, i = p["v"] * [side, 1, 1] * k + c, p["n"] * [side, 1, 1], p["i"]
            car.add(f"{node}_{tag}", "GT_M_Surf", part(v, n, i[:, ::-1] if side < 0 else i), color, surf)

        wheel = lambda p, col, surf: put("GT_Wheel", p, col, surf)
        # lốp: hông phình nhẹ, ba rãnh thoát nước chạy vòng
        half = [(-W + 0.022, RIM_R - 0.004), (-W + 0.004, 0.296), (-W, 0.316), (-W + 0.005, 0.338), (-W + 0.018, 0.351), (-W + 0.036, TYRE_R)]
        prof = list(half)
        for g in (-0.052, 0.0, 0.052):
            prof += [(g - 0.008, TYRE_R), (g - 0.005, TYRE_R - 0.007), (g + 0.005, TYRE_R - 0.007), (g + 0.008, TYRE_R)]
        prof += [(-u, r) for u, r in half[::-1]]
        wheel(lathe(prof), (0.012, 0.012, 0.013), RUBBER)
        # vành ngoài phay bóng + gờ
        wheel(lathe([(W - 0.052, RIM_R - 0.030), (W - 0.014, RIM_R - 0.022), (W - 0.006, RIM_R - 0.014), (W - 0.004, RIM_R - 0.002),
                     (W - 0.014, RIM_R + 0.004), (W - 0.026, RIM_R - 0.002)]), (0.72, 0.73, 0.75), ALLOY)
        # lòng mâm (nhìn từ ngoài vào)
        wheel(lathe([(W - 0.052, RIM_R - 0.030), (-W + 0.03, RIM_R - 0.022), (-W + 0.022, RIM_R - 0.004)]), (0.03, 0.03, 0.034), DARK_METAL)
        # moay-ơ lõm, nắp trục, 5 ốc
        wheel(lathe([(W - 0.075, 0.098), (W - 0.052, 0.082), (W - 0.048, 0.040), (W - 0.048, 0.036)]), (0.10, 0.10, 0.11), RIM_DARK)
        wheel(lathe([(W - 0.048, 0.036), (W - 0.032, 0.030), (W - 0.028, 0.014), (W - 0.028, 0.001)], 24), (0.80, 0.55, 0.12), POLISHED)
        for j in range(5):
            t = 2 * np.pi * j / 5 + 0.3
            o = np.array([W - 0.043, 0.060 * np.sin(t), 0.060 * np.cos(t)])
            wheel(box(o, [0.012, 0, 0], [0, 0.009, 0], [0, 0, 0.009]), (0.55, 0.56, 0.58), POLISHED)
        # 7 cặp chấu: mặt trước phay sáng, sườn sơn than
        for j in range(7):
            t0 = 2 * np.pi * j / 7
            for e in (-1, 1):
                def pt(u, r, dt, w):
                    t = t0 + e * dt
                    radial = np.array([0, np.sin(t), np.cos(t)])
                    tang = np.array([0, np.cos(t), -np.sin(t)])
                    return np.array([u, 0, 0]) + radial * r + tang * w
                stations = [(W - 0.056, 0.078, 0.075, 0.011), (W - 0.036, 0.165, 0.105, 0.0085), (W - 0.014, RIM_R - 0.020, 0.150, 0.0095)]
                for (u0, r0, a0, w0), (u1, r1, a1, w1) in zip(stations, stations[1:]):
                    back = [pt(u0 - 0.030, r0, a0, -w0), pt(u0 - 0.030, r0, a0, w0), pt(u1 - 0.030, r1, a1, w1), pt(u1 - 0.030, r1, a1, -w1)]
                    front = [pt(u0, r0, a0, -w0), pt(u0, r0, a0, w0), pt(u1, r1, a1, w1), pt(u1, r1, a1, -w1)]
                    wheel(hexa(back + front), (0.55, 0.56, 0.60), ALLOY)
                    face = [pt(u0 + 0.0012, r0, a0, -w0 * 0.55), pt(u0 + 0.0012, r0, a0, w0 * 0.55),
                            pt(u1 + 0.0012, r1, a1, w1 * 0.55), pt(u1 + 0.0012, r1, a1, -w1 * 0.55)]
                    wheel(oriented([face], np.array([u0 - 1, 0, 0])), (0.68, 0.69, 0.72), ALLOY)
        # đĩa phanh 400 mm (quay cùng bánh) + mũ đĩa
        u = W - 0.130
        r = 0.200 if tag[0] == "F" else 0.192
        wheel(lathe([(u - 0.016, 0.105), (u - 0.016, r), (u + 0.016, r), (u + 0.016, 0.105)], 48), (0.30, 0.29, 0.28), DISC)
        wheel(lathe([(u + 0.016, 0.110), (u + 0.042, 0.090), (u + 0.046, 0.001)], 32), (0.05, 0.05, 0.055), DARK_METAL)
        # kẹp phanh (đứng yên): cung ôm mép đĩa, bánh trước đặt phía sau trục, bánh sau phía trước trục
        mid = np.pi - 0.35 if tag[0] == "F" else 0.35
        ts = np.linspace(mid - 0.62, mid + 0.62, 9)
        for a0, a1 in zip(ts, ts[1:]):
            q = lambda uu, rr, a: np.array([uu, rr * np.sin(a), rr * np.cos(a)])
            put("GT_Caliper", hexa([q(u - 0.038, 0.128, a0), q(u - 0.038, r + 0.026, a0), q(u - 0.038, r + 0.026, a1), q(u - 0.038, 0.128, a1),
                                    q(u + 0.044, 0.128, a0), q(u + 0.044, r + 0.026, a0), q(u + 0.044, r + 0.026, a1), q(u + 0.044, 0.128, a1)]),
                (0.82, 0.47, 0.015), CALIPER)


def body_patch(tris, F, x0, x1, ylo, yhi, end=1, lift=0.006, nx=20, ny=4):
    """Mảng ôm theo vỏ xe ở mũi (end=1) hoặc đuôi (end=-1); x, y theo mét đích."""
    d = np.array([0, 0, -end], float)
    rows = []
    for x in np.linspace(x0, x1, nx + 1):
        row = []
        for y in np.linspace(ylo(x), yhi(x), ny + 1):
            o = F([x / SX, y, 3.5 * end])
            for nudge in (0, 0.004, -0.004, 0.012, -0.012):
                h = raycast(tris, o + [0, nudge, 0], d)
                if h is not None:
                    break
            if h is None:
                raise SystemExit(f"mảng ốp trượt khỏi thân xe tại x={x:.2f} y={y:.2f}")
            row.append(o + d * (h[0] - lift))
        rows.append(row)
    quads = []
    for k in range(nx):
        for j in range(ny):
            q = [rows[k][j], rows[k + 1][j], rows[k + 1][j + 1], rows[k][j + 1]]
            nn = np.cross(q[1] - q[0], q[2] - q[0])
            quads.append(q if nn[2] * end > 0 else q[::-1])
    return flat_mesh(quads)


def add_front_rear(car, tris, F):
    surf = lambda p, col, s: car.add("GT_Body", "GT_M_Surf", p, col, s)
    black = (0.003, 0.003, 0.004)
    carbon = lambda p: car.add("GT_Body", "GT_M_Carbon", planar_uv(p))

    def intake(x0, x1, ylo, yhi, step, end=1):
        surf(body_patch(tris, F, x0, x1, ylo, yhi, end, 0.008), black, MATTE_BLACK)
        # lưới tổ ong giản lược: thanh ngang + thanh đứng
        for f in (0.2, 0.5, 0.8):
            mid = lambda x, f=f: ylo(x) + (yhi(x) - ylo(x)) * f
            surf(body_patch(tris, F, x0 + 0.01, x1 - 0.01, lambda x: mid(x) - 0.0035, lambda x: mid(x) + 0.0035, end, 0.013, 14, 1),
                 (0.10, 0.10, 0.11), DARK_METAL)
        for x in np.arange(x0 + step / 2, x1, step):
            surf(body_patch(tris, F, x - 0.0035, x + 0.0035, ylo, yhi, end, 0.012, 1, 3), (0.07, 0.07, 0.08), DARK_METAL)
        # viền carbon trên và dưới
        for edge in (ylo, yhi):
            carbon(body_patch(tris, F, x0 - 0.012, x1 + 0.012, lambda x, e=edge: e(np.clip(x, x0, x1)) - 0.011,
                              lambda x, e=edge: e(np.clip(x, x0, x1)) + 0.011, end, 0.018, 18, 1))

    for side in (-1, 1):   # hốc đèn tối sau cụm thấu kính
        surf(body_patch(tris, F, *sorted((side * 0.515, side * 0.805)), lambda x: 0.468 + 0.11 * (abs(x) - 0.55),
                        lambda x: 0.535 + 0.11 * (abs(x) - 0.55), 1, 0.004, 14, 4), black, GLOSS_BLACK)
    surf(body_patch(tris, F, -0.27, 0.27, lambda x: 0.475, lambda x: 0.615, -1, 0.006, 18, 3), black, MATTE_BLACK)
    carbon(body_patch(tris, F, -0.29, 0.29, lambda x: 0.615, lambda x: 0.632, -1, 0.012, 18, 1))

    intake(-0.34, 0.34, lambda x: 0.205 + 0.02 * abs(x), lambda x: 0.375 - 0.09 * x * x, 0.075)
    for side in (-1, 1):
        lo = lambda x: 0.215 + 0.05 * (abs(x) - 0.47)
        hi = lambda x: 0.335 + 0.24 * (abs(x) - 0.47)
        intake(*sorted((side * 0.47, side * 0.80)), lo, hi, 0.065)
        # cánh chia dòng ở góc mũi
        for y in (0.245, 0.335):
            a = body_patch(tris, F, *sorted((side * 0.74, side * 0.86)), lambda x, y=y: y - 0.006, lambda x, y=y: y + 0.006, 1, 0.004, 6, 1)
            b = dict(a, v=a["v"] + [0, -0.012, 0.075])
            carbon(b)
            carbon(dict(a, v=a["v"] + np.where(np.arange(len(a["v"]))[:, None] % 4 < 2, [0, -0.012, 0.075], [0, 0, 0])))
        # khe thoát nhiệt sau, hai bên biển số
        for j, y in enumerate((0.60, 0.645, 0.69)):
            surf(body_patch(tris, F, *sorted((side * 0.34, side * (0.60 + 0.03 * j))), lambda x, y=y: y - 0.012,
                            lambda x, y=y: y + 0.012, -1, 0.009, 10, 1), black, MATTE_BLACK)

        # cụm thấu kính LED dưới dải đèn ngày
        for x, y in ((0.57, 0.50), (0.665, 0.515), (0.755, 0.532)):
            o = F([side * x / SX, y, 3.5])
            h = raycast(tris, o, np.array([0, 0, -1.0]))
            if h is None:
                continue
            p0, nn = o + [0, 0, -h[0]], h[1]
            u = np.cross([0, 1, 0], nn)
            u /= np.linalg.norm(u)
            w = np.cross(nn, u)
            ang = np.linspace(0, 2 * np.pi, 17)
            ring = lambda r, z: [p0 + nn * z + (u * np.cos(a) + w * np.sin(a)) * r / TARGET_SCALE_HINT for a in ang]
            for r0, r1, z0, z1, col, sf in ((0.036, 0.031, 0.006, 0.018, black, GLOSS_BLACK), (0.031, 0.025, 0.018, 0.012, (0.7, 0.72, 0.75), POLISHED),
                                            (0.025, 0.020, 0.012, 0.011, black, MATTE_BLACK)):
                a, b = ring(r0, z0), ring(r1, z1)
                surf(oriented([[a[k], a[k + 1], b[k + 1], b[k]] for k in range(16)], p0 - nn), col, sf)
            a, b = ring(0.020, 0.012), ring(0.001, 0.022)
            car.add("GT_Lights_Head", "GT_M_Head", oriented([[a[k], a[k + 1], b[k + 1], b[k]] for k in range(16)], p0 - nn))


def add_cockpit(car, inner_tris, F, steer_rim):
    """Màn hình giữa, cửa gió, bảng nút, ốp carbon, chỉ khâu và lẫy số."""
    node = lambda p, col, s: car.add("GT_Interior", "GT_M_Surf", p, col, s)
    carbon = lambda p: car.add("GT_Interior_Trim", "GT_M_Carbon", planar_uv(p))
    eye = EYE_SRC

    def place(x, y, off):
        """Điểm trước mặt táp-lô theo hướng nhìn từ mắt tới (x, y, 1.02 m); trả tâm và ba trục."""
        t = F([x / SX, y, 1.02])
        d = (t - eye) / np.linalg.norm(t - eye)
        h = raycast(inner_tris, eye, d)
        c = eye + d * (min(h[0], np.linalg.norm(t - eye)) - off)
        n = eye - c
        n[0] *= 0.5
        n /= np.linalg.norm(n)
        r = np.cross([0, 1, 0], n)
        r /= np.linalg.norm(r)
        return c, r, np.cross(n, r), n

    # màn hình giữa: khung bóng + mặt phẳng (dùng chung vật liệu đồng hồ, UV ở góc tối) + vài nét sáng kiểu bản đồ
    c, r, u, n = place(0.045, 0.665, 0.09)
    W, H = 0.115, 0.068
    node(box(c - n * 0.012, r * (W + 0.008), u * (H + 0.008), n * 0.010), (0.01, 0.01, 0.011), GLOSS_BLACK)

    def quad(cx, cy, w, h, lift, uv):
        o = c + r * cx + u * cy + n * lift
        v = np.array([o - r * w - u * h, o + r * w - u * h, o + r * w + u * h, o - r * w + u * h])
        tri = np.array([[0, 1, 2], [0, 2, 3]])
        if np.cross(v[1] - v[0], v[2] - v[0]) @ n < 0:
            tri = tri[:, ::-1]
        car.add("GT_Interior_Cluster", "GT_M_Cluster", part(v, np.tile(n, (4, 1)), tri, np.tile(uv, (4, 1))))
    quad(0, 0, W, H, 0.001, (0.004, 0.004))
    lit = (0.458, 0.074)          # điểm trắng trong ảnh đồng hồ
    quad(0, H - 0.010, W - 0.008, 0.0012, 0.002, lit)                     # thanh trạng thái
    for cx, cy, w, h in ((-0.045, -0.030, 0.0022, 0.022), (-0.020, -0.008, 0.027, 0.0022), (0.007, 0.012, 0.0022, 0.022),
                         (0.030, 0.032, 0.025, 0.0022), (-0.045, -0.052, 0.007, 0.004)):
        quad(cx, cy, w, h, 0.002, lit)                                    # đường chỉ dẫn
    for k in range(5):
        quad(0.075, -0.045 + 0.017 * k, 0.022 - 0.003 * (k % 3), 0.0018, 0.002, lit)
    screen = dict(c=c, n=n, u=u, w=W * 2, h=H * 2)

    # hai cửa gió giữa dưới màn hình + hai cửa gió đầu táp-lô
    for x, y in ((0.10, 0.555), (-0.04, 0.555), (0.74, 0.66), (-0.55, 0.66)):
        c2, r2, u2, n2 = place(x, y, 0.05)
        node(box(c2 - n2 * 0.01, r2 * 0.058, u2 * 0.030, n2 * 0.008), (0.45, 0.46, 0.48), POLISHED)
        node(box(c2 - n2 * 0.006, r2 * 0.051, u2 * 0.023, n2 * 0.006), (0.004, 0.004, 0.004), MATTE_BLACK)
        for k in (-1, 0, 1):
            node(box(c2 + u2 * 0.013 * k + n2 * 0.002, r2 * 0.050, u2 * 0.0025, n2 * 0.004), (0.12, 0.12, 0.13), DARK_METAL)
    # ốp carbon ngang táp-lô phía hành khách
    pts = [place(x, 0.615, 0.035) for x in np.linspace(-0.50, -0.09, 6)]
    for (a, _, ua, na), (b, _, ub, nb) in zip(pts, pts[1:]):
        carbon(oriented([[a - ua * 0.022, b - ub * 0.022, b + ub * 0.022, a + ua * 0.022]], a - na))
    # bệ giữa: tấm carbon, nút bấm, núm xoay
    carbon(prism([(0.20, 0.368), (0.44, 0.366), (0.44, 0.386), (0.20, 0.388)], -0.085, 0.085))
    for x in (-0.05, -0.017, 0.017, 0.05):
        node(box([x, 0.41, 0.90], [0.012, 0, 0], [0, 0.006, 0], [0, 0, 0.018]), (0.5, 0.51, 0.53), POLISHED)
    node(box([0, 0.40, 0.55], [0.022, 0, 0], [0, 0.020, 0], [0, 0, 0.022]), (0.35, 0.36, 0.38), POLISHED)
    # đường chỉ khâu đỏ tươi dọc mép bệ giữa
    for x in (-0.103, 0.103):
        for z in np.arange(-0.25, 0.72, 0.022):
            y = 0.411 if z < 0.30 else (0.41 + (z - 0.30) * 0.0417 if z < 0.78 else 0.41)
            y = np.interp(z, [-0.30, 0.30, 0.78, 1.14], [0.361, 0.361, 0.381, 0.411])
            node(box([x, y, z], [0.0018, 0, 0], [0, 0.0018, 0], [0, 0, 0.007]), (0.55, 0.05, 0.04), LEATHER)
    # lẫy sang số sau vô lăng (quay cùng vô lăng)
    mid = (steer_rim.min(0) + steer_rim.max(0)) / 2
    for sd in (-1, 1):
        o = mid + [sd * 0.125, 0.03, 0.055]
        car.add("GT_SteeringWheel", "GT_M_Surf", box(o, [0.028, 0, 0], [0, 0.062, 0.022], [0, -0.0025, 0.007]), (0.55, 0.56, 0.58), POLISHED)
    return screen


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
    for x in (-0.13, 0.13):
        z = hit([x, 0.575, -4], [0, 0, 1])[2]
        metal, dark = ring_tube(np.array([x, 0.575, z - 0.075]), -1, 0.092, 0.072, 0.13)
        car.add("GT_Body", "GT_M_Surf", metal, (0.80, 0.79, 0.77), ALLOY)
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


def build(src_path):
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
            p["v"] = (p["v"] - c) * 0.85 @ R.T + c + MIRROR_MOVE[side]
            p["n"] = p["n"] @ R.T

    car = Car()
    body_tris = []
    dash_screen = None
    steer_rim = None

    # màu tuyến tính của từng vật liệu dùng chung
    interior = {
        "Interior 1": ((0.0506, 0.0506, 0.0552), PLASTIC),
        "Interior 2": ((0.0644, 0.0621, 0.0644), ALCANTARA),
        "Interior 3 Carmine": ((0.24, 0.009, 0.018), LEATHER),
        "Floormat": ((0.0368, 0.0368, 0.0391), ALCANTARA),
        "Hardware": ((0.3, 0.3, 0.31), POLISHED),
        "Dashboard": ((0.0414, 0.0414, 0.046), PLASTIC),
        "Panel Sides": ((0.046, 0.0437, 0.0437), LEATHER),
        "Mechanical": ((0.1035, 0.1035, 0.1104), DARK_METAL),
        "mat2": ((0.0322, 0.0322, 0.0345), GLOSS_BLACK),
    }

    for p in prims:
        node, mat, chain = p["node"], p["mat"], p["chain"]
        wheel = next((c for c in chain if c.startswith("Wheel") and len(c) <= 11), None)
        if wheel:
            continue   # bánh, đĩa và kẹp phanh dựng mới (add_wheels)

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
    add_wheels(car, tyre_c)
    k = 1.0 / TARGET_SCALE_HINT
    ground = np.mean([c[1] for c in tyre_c.values()]) - TYRE_R * k
    origin = np.array([0, ground, np.mean([c[2] for c in tyre_c.values()])])
    F = lambda q: np.asarray(q, float) * k + origin
    inner = np.concatenate([p["v"][p["i"]] for p in prims if p["node"].startswith("Interior") and not p["node"].startswith("InteriorSteering")])
    add_front_rear(car, body_tris, F)
    screen = add_cockpit(car, inner, F, steer_rim)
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

    return car, dash_screen, steer_rim, image, screen


TARGET_SCALE_HINT = TARGET_WHEELBASE / 2.799


# ---------------------------------------------------------------- chuyển hệ trục, đo, ghi
def finalize(car, dash_screen, steer_rim, screen):
    allp = {k: merge(v) for k, v in car.groups.items()}
    wheel_c = {t: center_of([p for (n, _), p in allp.items() if n == f"GT_Wheel_{t}"]) for t in ("FL", "FR", "RL", "RR")}
    zf = (wheel_c["FL"][2] + wheel_c["FR"][2]) / 2
    zr = (wheel_c["RL"][2] + wheel_c["RR"][2]) / 2
    s = TARGET_WHEELBASE / (zf - zr)
    ground = min(p["v"][:, 1].min() for (n, _), p in allp.items() if n.startswith("GT_Wheel"))
    shift = np.array([0, ground, (zf + zr) / 2])
    X = lambda v: (np.asarray(v) - shift) * s
    for (node, _), p in allp.items():
        p["v"] = X(p["v"])
        if node.startswith(("GT_Wheel", "GT_Caliper")):   # bánh giữ tròn, chỉ đặt lại vệt bánh
            cx = X(wheel_c[node[-2:]])[0]
            p["v"][:, 0] += np.sign(cx) * TRACK_HALF - cx
        else:
            p["v"][:, 0] *= SX
            p["n"] = p["n"] * [1 / SX, 1, 1]

    origins = {}
    for t in ("FL", "FR", "RL", "RR"):
        o = X(wheel_c[t])
        o[0] = np.sign(o[0]) * TRACK_HALF
        origins[f"GT_Wheel_{t}"] = origins[f"GT_Caliper_{t}"] = o
    # vô lăng: tâm vành + trục (pháp tuyến mặt vành)
    c = X((steer_rim.min(0) + steer_rim.max(0)) / 2)
    w, e = np.linalg.eigh(np.cov((steer_rim - steer_rim.mean(0)).T))
    axis = e[:, 0] * np.sign(e[2, 0])          # hướng về đầu xe
    c[0] *= SX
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
    sq = np.array([SX, 1, 1])
    pos = pos * sq
    spos = X(screen["c"] + screen["n"] * 0.001) * sq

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
        eye=r(X(EYE_SRC) * sq),
        screen=dict(pos=r(spos), normal=r(screen["n"]), up=r(screen["u"]), w=round(screen["w"] * s, 4), h=round(screen["h"] * s, 4)),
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
                        copyright="Body/interior (c) 2024 Darmstadt Graphics Group GmbH, Eric Chadwick, CC BY 4.0; modified"),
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
        car, dash, rim, image, screen = build(src)
        allp, origins, dims = finalize(car, dash, rim, screen)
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
