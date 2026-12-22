#!/usr/bin/env python3
"""Tiện ích lưới dùng cho prepare_supercar.py: đọc GLB, tách mảnh, dò tia, khối tròn xoay, gộp lưới.

Mã loại bề mặt của vật liệu dùng chung (GT_M_Surf) nằm ở kênh alpha của COLOR_0: a = mã / 15.
Bảng độ nhám/kim loại tương ứng ở src/car_materials.js (SURF).
"""
import io

import numpy as np
import pygltflib
from PIL import Image

SRC_URL = "https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb"
SRC_SHA256 = "c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b"

# mã bề mặt (khớp SURF trong src/car_materials.js)
GLOSS_BLACK, MATTE_BLACK, DARK_METAL, POLISHED, ALLOY, RIM_DARK, RUBBER, DISC, CALIPER, LEATHER, ALCANTARA, PLASTIC, TREAD = range(13)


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


def weld(p):
    key = np.round(p["v"] * 4000)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    q = dict(p)
    for k in ("v", "n", "uv"):
        q[k] = p[k][first]
    q["uv1"] = None
    q["i"] = inv.reshape(-1)[p["i"]]
    return q


# ---------------------------------------------------------------- phần dựng thêm (toạ độ cho sẵn theo mét đích)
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


# ---------------------------------------------------------------- dựng xe
class Car:
    def __init__(self):
        self.groups = {}   # (nút, vật liệu) -> [phần]

    def add(self, node, mat, p, color=None, surf=None):
        p = dict(p)
        if color is not None:
            p["col"] = np.tile([*color, surf / 15.0], (len(p["v"]), 1))
        self.groups.setdefault((node, mat), []).append(p)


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


