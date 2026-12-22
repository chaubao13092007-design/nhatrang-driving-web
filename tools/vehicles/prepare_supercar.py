#!/usr/bin/env python3
"""Dựng assets/models/supercar_gt.glb (giấy phép: docs/ASSETS_LICENSES.md mục 2b), ghép từ:
  * thân, kính, đèn, mâm, lốp, phanh, vỏ khoang lái: "Fictional supercar - V12 Goblin" của ollitei (Sketchfab, CC BY 4.0)
  * vô lăng: CarConcept (Khronos glTF-Sample-Assets, CC BY 4.0)
  * dựng bằng mã ở đây: mặt ngồi, cụm đồng hồ, màn hình giữa, cửa gió, bệ số, ốp carbon, lẫy số, gương trong, dải sáng

  python3 tools/vehicles/prepare_supercar.py --goblin fictional_supercar_-_v12_goblin.glb [--concept CarConcept.glb] [--gltfpack lệnh]

Tệp Goblin phải tự tải ở https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786
(bản .glb 4k). Tiện ích lưới dùng chung ở supercar_mesh.py. Cần: numpy, pillow, pygltflib, meshoptimizer (pip);
nén bằng gltfpack (npm: `npx gltfpack`).

Hệ trục đầu ra (giống vios_15emt.glb): mét, +Z đầu xe, +X bên trái, +Y lên, gốc ở giữa hai cầu trên mặt đất.
"""
import argparse
import hashlib
import io
import json
import shlex
import struct
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

import supercar_mesh as M
from supercar_mesh import (ALCANTARA, DARK_METAL, GLOSS_BLACK, LEATHER, MATTE_BLACK, PLASTIC, POLISHED, Car, components, face_normals,
                           lathe, merge, part, raycast, take)

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/models/supercar_gt.glb"
GOBLIN_SHA256 = "adec859e62a8273bcea926008fba3bbba059a0321c3408bc1da572b77cceb0d0"
UNIT = 1 / 0.024674106389284134    # nút gốc của tệp bị thu nhỏ
SX, S = 0.90, 0.93                 # bề ngang / dài + cao: 2,27 × 4,79 m của bản gốc → 2,04 × 4,45 m
EYE = np.array([0.351, 0.925, 0.20])

NAVY = (0.012, 0.012, 0.013)
BLACK_LEATHER = (0.020, 0.020, 0.022)
SUEDE = (0.026, 0.026, 0.028)
RED = (0.17, 0.006, 0.012)


# ---------------------------------------------------------------- hình khối bo tròn
def rot(ax=0, ay=0, az=0):
    ax, ay, az = np.radians([ax, ay, az])
    X = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]])
    Y = np.array([[np.cos(ay), 0, np.sin(ay)], [0, 1, 0], [-np.sin(ay), 0, np.cos(ay)]])
    Z = np.array([[np.cos(az), -np.sin(az), 0], [np.sin(az), np.cos(az), 0], [0, 0, 1]])
    return Y @ X @ Z


def rbox(c, h, r, R=None, seg=3, shape=None):
    """Hộp bo cạnh: tâm c, nửa cạnh h, bán kính bo r, xoay R. shape(v) để nắn thêm trước khi xoay."""
    h = np.asarray(h, float)
    r = min(r, *(h * 0.999))
    core = h - r
    ang = np.tan(np.linspace(0, np.pi / 4, seg + 1))
    V, N, I = [], [], []
    for ax in range(3):
        a, b = (ax + 1) % 3, (ax + 2) % 3
        for s in (-1, 1):
            ga = np.concatenate([-core[a] - r * ang[::-1], core[a] + r * ang])
            gb = np.concatenate([-core[b] - r * ang[::-1], core[b] + r * ang])
            base = sum(len(v) for v in V)
            A, B = np.meshgrid(ga, gb, indexing="ij")
            p = np.zeros((A.size, 3))
            p[:, a], p[:, b], p[:, ax] = A.ravel(), B.ravel(), s * h[ax]
            q = np.clip(p, -core, core)
            n = p - q
            n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
            V.append(q + n * r)
            N.append(n)
            m = len(gb)
            for i in range(len(ga) - 1):
                for j in range(m - 1):
                    k = base + i * m + j
                    t = [[k, k + m, k + m + 1], [k, k + m + 1, k + 1]]
                    I += t if s > 0 else [x[::-1] for x in t]
    v, n, i = np.concatenate(V), np.concatenate(N), np.array(I)
    if shape:
        v = shape(v)
        n = smooth(v, i)
    if R is not None:
        v, n = v @ R.T, n @ R.T
    return part(v + np.asarray(c, float), n, i)


def smooth(v, i):
    """Pháp tuyến trơn theo vị trí."""
    f = np.cross(v[i[:, 1]] - v[i[:, 0]], v[i[:, 2]] - v[i[:, 0]])
    _, w = np.unique(np.round(v, 5), axis=0, return_inverse=True)
    w = w.ravel()
    acc = np.zeros((w.max() + 1, 3))
    for k in range(3):
        np.add.at(acc, w[i[:, k]], f)
    n = acc[w]
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)


def turn(profile, c, axis, seg=40):
    """Khối tròn xoay [(cao dọc trục, bán kính)] quanh `axis`, tâm c."""
    p = lathe(profile, seg)
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    t = np.cross([0, 1, 0] if abs(axis[1]) < 0.9 else [0, 0, 1], axis)
    t /= np.linalg.norm(t)
    R = np.stack([axis, np.cross(axis, t), t], 1)
    R[:, 1] *= np.sign(np.linalg.det(R))
    return dict(p, v=p["v"] @ R.T + np.asarray(c, float), n=p["n"] @ R.T)


def tube(pts, r, seg=8):
    """Ống mảnh dọc theo đường gấp khúc (chỉ khâu, dải sáng)."""
    pts = np.asarray(pts, float)
    d = np.gradient(pts, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    V, N, I = [], [], []
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    for p, t in zip(pts, d):
        u = np.cross(t, [0, 1, 0] if abs(t[1]) < 0.9 else [1, 0, 0])
        u /= np.linalg.norm(u)
        w = np.cross(t, u)
        nn = np.cos(a)[:, None] * u + np.sin(a)[:, None] * w
        V.append(p + nn * r)
        N.append(nn)
    for k in range(len(pts) - 1):
        for j in range(seg):
            q, s = k * seg + j, k * seg + (j + 1) % seg
            I += [[q, s, s + seg], [q, s + seg, q + seg]]
    v, n, i = np.concatenate(V), np.concatenate(N), np.array(I)
    f = np.cross(v[i[:, 1]] - v[i[:, 0]], v[i[:, 2]] - v[i[:, 0]])
    if (f * n[i[:, 0]]).sum() < 0:
        i = i[:, ::-1]
    return part(v, n, i)


def meters_uv(p, k=1.0):
    axis = np.argmax(np.abs(p["n"]), axis=1)
    cols = np.array([[2, 1], [0, 2], [0, 1]])[axis]
    return dict(p, uv=np.take_along_axis(p["v"], cols, 1) * k)


# ---------------------------------------------------------------- ảnh: đổi kiểu specular/gloss của tệp gốc sang kim loại/độ nhám
def atlas_textures(image):
    D = np.asarray(image(3).convert("RGB")).astype(np.float32) / 255
    sg = np.asarray(image(4).convert("RGBA")).astype(np.float32) / 255
    ao = np.asarray(image(5).convert("RGB")).astype(np.float32)[..., 0] / 255
    sp = sg[..., :3]
    lum = sp.max(-1)
    paint = (sp[..., 1] > sp[..., 0] + 0.16) & (sp[..., 1] > sp[..., 2] + 0.24)
    metal = np.clip((lum - 0.2) / 0.35, 0, 1)
    metal[paint] = 0
    base = D * (1 - metal[..., None]) + np.maximum(D, sp * 0.86) * metal[..., None]
    base = np.clip(np.maximum(base, 0.055), 0, 1)     # nhựa đen thật không bao giờ đen tuyệt đối
    rough = np.clip(1 - sg[..., 3], 0.16, 0.9)
    size = (2048, 1024)
    orm = np.stack([ao, rough, metal], -1)
    orm = Image.fromarray((orm * 255).astype(np.uint8)).resize(size, Image.LANCZOS)
    return D, sp, paint, Image.fromarray((base * 255).astype(np.uint8)), orm


RECT = {  # vùng đèn trong ảnh gốc, tính theo khung 1600 × 800
    "tail": (962, 480, 1310, 518), "amber1": (970, 517, 1096, 537), "amber2": (1046, 527, 1139, 549),
    "strip": (1134, 516, 1326, 582), "bulb": (1112, 555, 1173, 595),
}
CROP = (2440, 1190, 3420, 1546)        # vùng cắt ra làm ảnh đèn (điểm ảnh, bản 4096 × 2048)


def lights_texture(D):
    x0, y0, x1, y1 = CROP
    c = D[y0:y1, x0:x1].copy()
    # dải LED dưới của đèn pha đổi sang trắng: đèn chạy ban ngày; dải trên giữ màu hổ phách làm xi-nhan
    H, W = c.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    low = (xx > 1140 * 2.56 - x0) & (yy > strip_split(xx + x0) - y0)
    lum = c.max(-1, keepdims=True)
    c = np.where(low[..., None], lum * [0.86, 0.94, 1.0], c)
    return Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).resize((1024, 372), Image.LANCZOS)


def strip_split(x):
    """Đường chia hai dải LED (điểm ảnh gốc): y theo x."""
    return np.interp(x, [2920, 3090, 3300, 3420], [1480, 1412, 1400, 1400])


def inside(uv, name):
    x0, y0, x1, y1 = RECT[name]
    u, v = uv[:, 0] * 1600, uv[:, 1] * 800
    return (u > x0) & (u < x1) & (v > y0) & (v < y1)


# ---------------------------------------------------------------- thân xe
def build(goblin, concept):
    prims, image = M.load_source(goblin)
    D, sp, paint_mask, base_img, orm_img = atlas_textures(image)
    tex = dict(base=base_img, orm=orm_img, lights=lights_texture(D), tyre=image(1).convert("RGB"))
    P = {p["node"]: p for p in prims}
    for p in prims:
        p["v"] = p["v"] * UNIT * [-1, 1, -1]
        p["n"] = p["n"] * [-1, 1, -1]
        p["uv1"] = None
    wheel = {t: P[f"car_wheel_{q}_car_tire_0"]["v"] for t, q in (("FL", "FL"), ("FR", "FR"), ("RL", "BL"), ("RR", "BR"))}
    ctr = {t: (v.min(0) + v.max(0)) / 2 for t, v in wheel.items()}
    left_is_plus = ctr["FL"][0] > ctr["FR"][0]
    assert left_is_plus and ctr["FL"][2] > ctr["RL"][2]
    off = np.array([(ctr["FL"][0] + ctr["FR"][0]) / 2, min(v[:, 1].min() for v in wheel.values()), (ctr["FL"][2] + ctr["RL"][2]) / 2])
    K = np.array([SX, S, S])
    # bánh trước của bản gốc nhỏ hơn bánh sau 5 %: phóng cho bằng để vật lý dùng một bán kính
    rad = {t: np.ptp(v[:, 1]) / 2 for t, v in wheel.items()}
    grow = {t: max(rad.values()) / r for t, r in rad.items()}
    car, origins = Car(), {}

    # bánh: gỡ góc chụm/nghiêng có sẵn trong mô hình để trục quay đúng phương ngang, rồi đặt lại
    for t, q in (("FL", "FL"), ("FR", "FR"), ("RL", "BL"), ("RR", "BR")):
        v = wheel[t] - ctr[t]
        w, e = np.linalg.eigh(np.cov(v.T))
        ax = e[:, 0] * np.sign(e[0, 0])                    # phương ít trải nhất = trục bánh
        zz = np.cross(ax, [0, 1, 0]); zz /= np.linalg.norm(zz)
        R = np.stack([ax, np.cross(zz, ax), zz])
        origins[f"GT_Wheel_{t}"] = origins[f"GT_Caliper_{t}"] = (ctr[t] - off) * K + [0, (max(rad.values()) - rad[t]) * S, 0]
        for name, node, mat in ((f"car_wheel_{q}_car_tire_0", "Wheel", "GT_M_Tyre"), (f"car_wheel_{q}_car_body_0", "Wheel", "GT_M_Rim"), (f"car_brake_{q}_car_body_0", "Caliper", "GT_M_Atlas")):
            p = P[name]
            v = (p["v"] - ctr[t]) @ R.T
            if node == "Wheel":
                c = (v.min(0) + v.max(0)) / 2
                v[:, 1:] -= c[1:] * (mat == "GT_M_Tyre")
            car.add(f"GT_{node}_{t}", mat, dict(p, v=v * K * [1, grow[t], grow[t]] + origins[f"GT_Wheel_{t}"], n=(p["n"] @ R.T) / K))

    for n in ("car_body_car_body_0", "car_glass_car_glass_0"):
        P[n]["v"] = (P[n]["v"] - off) * K
        P[n]["n"] = P[n]["n"] / K

    # kính cửa sổ và kính chụp đèn
    g = P["car_glass_car_glass_0"]
    lab = components(g)
    for c in np.unique(lab):
        q = take(g, lab == c)
        car.add("GT_Glass", "GT_M_Glass" if q["v"][:, 1].max() > 0.95 else "GT_M_LampGlass", q)

    b = P["car_body_car_body_0"]
    c = b["uv"][b["i"]].mean(1) % 1.0
    H, W = paint_mask.shape
    px, py = (c[:, 0] * W).astype(int) % W, (c[:, 1] * H).astype(int) % H
    painted = paint_mask[py, px]
    s8 = (sp[py, px] * 255).round()
    mid = b["v"][b["i"]].mean(1)
    lab = components(b)
    cabin = np.zeros(len(lab), bool)
    seat = np.zeros(len(lab), bool)
    for k in np.unique(lab):
        m = lab == k
        v = b["v"][b["i"][m]].reshape(-1, 3)
        lo, hi = v.min(0), v.max(0)
        if not painted[m].any() and lo[1] > 0.19 and hi[2] < 1.10 and lo[2] > -0.45 and max(abs(lo[0]), hi[0]) < 0.76 and np.median(s8[m]) == 0 and m.sum() > 100 and hi[1] - lo[1] > 0.4:
            cabin |= m
            seat |= m & (m.sum() < 300) & (np.ptp(v[:, 0]) < 0.5) & (np.ptp(v[:, 0]) > 0.3)
    used = cabin.copy()
    # đèn: dùng ảnh đèn riêng
    lights = {}
    for name in RECT:
        lights[name] = inside(c, name) & ~used & ~painted
        used |= lights[name]
    lx0, ly0, lx1, ly1 = CROP
    luv = (b["uv"] % 1.0 * [W, H] - [lx0, ly0]) / [lx1 - lx0, ly1 - ly0]
    lamp = dict(b, uv=luv)
    side = mid[:, 0] > 0
    low = c[:, 1] * H > strip_split(c[:, 0] * W)
    for m, node, mat in ((lights["tail"], "GT_Lights_TailBrake", "GT_M_Tail"),
                         (lights["bulb"] | (lights["strip"] & low), "GT_Lights_Head", "GT_M_Head")):
        car.add(node, mat, take(lamp, m))
    amber = lights["amber1"] | lights["amber2"] | (lights["strip"] & ~low)
    car.add("GT_Lights_TurnL", "GT_M_TurnL", take(lamp, amber & side))
    car.add("GT_Lights_TurnR", "GT_M_TurnR", take(lamp, amber & ~side))
    # mặt gương ngoài
    fb, _ = face_normals(b)
    glassy = (s8 > 200).all(1) & (fb[:, 2] < -0.85) & (np.abs(mid[:, 0]) > 0.66) & (np.abs(mid[:, 1] - 0.80) < 0.09) & (mid[:, 2] > 0.55) & (mid[:, 2] < 0.85) & ~used
    for tag, m in (("L", glassy & side), ("R", glassy & ~side)):
        car.add(f"GT_MirrorGlass_{tag}", f"GT_M_Mirror{tag}", take(b, m))
    used |= glassy
    # biển số
    u8, v8 = c[:, 0] * 1600, c[:, 1] * 800
    plate = (u8 > 243) & (u8 < 366) & (v8 > 112) & (v8 < 192) & (mid[:, 2] < -1.9) & ~painted
    fn, _ = face_normals(b)
    pl = take(b, plate & (fn[:, 2] < -0.6))
    lo, hi = pl["v"].min(0), pl["v"].max(0)
    pl["uv"] = np.stack([(pl["v"][:, 0] - hi[0]) / (lo[0] - hi[0]), 1 - (pl["v"][:, 1] - lo[1]) / (hi[1] - lo[1])], 1)
    car.add("GT_Body", "GT_M_Plate", pl)
    used |= plate & (fn[:, 2] < -0.6)
    # bỏ huy hiệu "V12" ở hai vè trước (xe trong game chạy máy 6 xi-lanh)
    for k in np.unique(lab):
        m = lab == k
        v = b["v"][b["i"][m]].reshape(-1, 3)
        lo, hi = v.min(0), v.max(0)
        if abs(lo[0]) > 0.88 and lo[1] > 0.44 and hi[1] < 0.51 and lo[2] > 0.75 and hi[2] < 0.86:
            used |= m
    # mặt úp xuống ở mép dưới: cánh gió, gầm bằng carbon thay vì sơn
    under = painted & ~used & (fn[:, 1] < -0.45) & (mid[:, 1] < 0.24)
    lip = take(b, under)
    car.add("GT_Body", "GT_M_Carbon", meters_uv(dict(lip, n=smooth(lip["v"], lip["i"]))))
    used |= under
    car.add("GT_Body", "GT_M_Paint", take(b, painted & ~used))
    car.add("GT_Body", "GT_M_Atlas", take(b, ~painted & ~used))
    skin = b["v"][b["i"][~cabin]]

    # đèn lùi: hai vạch trên bộ khuếch tán
    for sg in (1, -1):
        xs = np.sort(sg * np.linspace(0.42, 0.60, 8))
        car.add("GT_Lights_Reverse", "GT_M_Rev", M.surface_strip(skin, xs, lambda x: 0.335, lambda x: 0.007, -3))

    screens = build_cabin(car, b, cabin, seat, mid, fn, concept, origins)
    return car, origins, screens, tex


# ---------------------------------------------------------------- khoang lái
def build_cabin(car, b, cabin, seat, mid, fn, concept, origins):
    tub = cabin & ~seat
    x, y, z = mid.T
    up = fn[:, 1]
    # phối màu vỏ khoang: trần + mặt trên táp-lô nỉ, cửa có mảng da đỏ, sàn thảm, còn lại da đen
    roof = tub & (y > 0.86) & (z < 0.62)
    stack = tub & (np.abs(x) < 0.13) & (z > 0.35) & (z < 0.80) & (y > 0.44) & (y < 0.80)
    dash_top = tub & (z > 0.5) & (y > 0.70) & (up > 0.5) & ~roof & ~stack
    floor = tub & (up > 0.7) & (y < 0.30)
    door_red = tub & (np.abs(x) > 0.56) & (y > 0.42) & (y < 0.66) & (z < 0.62) & (np.abs(fn[:, 0]) > 0.45)
    rest = tub & ~(roof | dash_top | floor | door_red)
    I = lambda m, col, surf: car.add("GT_Interior", "GT_M_Surf", dict(take(b, m), uv1=None), col, surf) if m.any() else None
    I(roof, SUEDE, ALCANTARA)
    I(dash_top, SUEDE, ALCANTARA)
    I(floor, (0.018, 0.018, 0.019), ALCANTARA)
    I(door_red, RED, LEATHER)
    I(rest, BLACK_LEATHER, LEATHER)
    inner = b["v"][b["i"][cabin]]
    A = lambda p, col=NAVY, surf=PLASTIC, node="GT_Interior": car.add(node, "GT_M_Surf", p, col, surf)
    C = lambda p, node="GT_Interior": car.add(node, "GT_M_Carbon", meters_uv(p))
    hit = lambda o, d: (lambda h: None if h is None else (np.asarray(o, float) + np.asarray(d, float) * h[0], h[1]))(raycast(inner, np.asarray(o, float), np.asarray(d, float) / np.linalg.norm(d)))

    # ghế: tựa lưng có sẵn (tô hai màu) + mặt ngồi, hông ôm, gối
    for sg in (1, -1):
        m = seat & (np.sign(x) == sg)
        cx = (b["v"][b["i"][m]][..., 0].min() + b["v"][b["i"][m]][..., 0].max()) / 2
        red = m & (np.abs(x - cx) < 0.105) & (fn[:, 2] > 0.2)
        I(m & ~red, SUEDE, ALCANTARA)
        I(red, RED, LEATHER)
        T = rot(-9)
        A(rbox([cx, 0.275, 0.30], [0.185, 0.060, 0.255], 0.045, T), SUEDE, ALCANTARA)
        for k in range(4):                                   # mặt ngồi chia múi
            A(rbox([cx, 0.318 + 0.0205 * k - 0.004, 0.125 + 0.113 * k], [0.108, 0.026, 0.053], 0.020, T), RED, LEATHER)
        for h in (1, -1):
            A(rbox([cx + h * 0.158, 0.325, 0.30], [0.038, 0.058, 0.250], 0.032, T @ rot(0, 0, -h * 14)), BLACK_LEATHER, LEATHER)
            A(rbox([cx + h * 0.196, 0.235, 0.27], [0.012, 0.045, 0.21], 0.008), (0.10, 0.10, 0.11), DARK_METAL)

    # táp-lô: dò mặt táp-lô phía người lái
    face = hit([EYE[0], 0.70, 0.35], [0, 0, 1])[0]
    top = lambda xx, zz: hit([xx, 1.0, zz], [0, -1, 0])[0][1]
    print("mặt táp-lô z =", round(face[2], 3), " mặt trên:", [(round(q, 2), round(top(EYE[0], q), 3)) for q in (0.62, 0.7, 0.8, 0.9)])
    dash_z = face[2]

    # cụm đồng hồ: vòm nỉ, viền bóng, mặt nghiêng về mắt
    cc = np.array([EYE[0], top(EYE[0], dash_z + 0.10) + 0.028, dash_z + 0.035])
    nrm = EYE - cc
    pitch = np.degrees(np.arctan2(nrm[1], -nrm[2]))
    R = rot(pitch * 0.75)
    A(rbox(cc + R @ [0, 0.004, 0.034], [0.178, 0.062, 0.030], 0.026, R), NAVY, PLASTIC)
    A(rbox(cc + R @ [0, 0.066, 0.004], [0.186, 0.012, 0.062], 0.010, R, shape=lambda v: v - [0, 1, 0] * (0.9 * v[:, :1] ** 2)), SUEDE, ALCANTARA)
    A(rbox(cc + R @ [0, 0, 0.004], [0.166, 0.052, 0.005], 0.004, R), (0.006, 0.006, 0.007), GLOSS_BLACK)
    n_face = R @ [0, 0, -1.0]
    cluster = dict(c=cc + n_face * 0.0015, n=n_face, u=R @ [0, 1.0, 0], w=0.312, h=0.092)

    # màn hình giữa dạng bảng nổi, xoay về người lái
    sc = np.array([0.0, top(0.0, dash_z + 0.06) + 0.045, dash_z + 0.015])
    Rs = rot(-0, 0) @ rot(8, 12)
    A(rbox(sc + Rs @ [0, 0, 0.012], [0.134, 0.072, 0.008], 0.007, Rs), (0.05, 0.05, 0.055), DARK_METAL)
    A(rbox(sc + Rs @ [0, 0, 0.004], [0.131, 0.069, 0.004], 0.004, Rs), (0.006, 0.006, 0.007), GLOSS_BLACK)
    A(rbox(sc + [0, -0.055, 0.035], [0.045, 0.045, 0.012], 0.010, Rs), NAVY, PLASTIC)
    screen = dict(c=sc + Rs @ [0, 0, -0.0015], n=Rs @ [0, 0, -1.0], u=Rs @ [0, 1.0, 0], w=0.246, h=0.123)

    # cửa gió tròn kiểu tua-bin: vành kim loại, lòng tối, cánh xoay
    def vent(xx, yy, r=0.036):
        h = hit([xx, yy, dash_z - 0.25], [0, 0, 1])
        if h is None:
            return
        p, n = h
        n = np.array([n[0] * 0.4, max(n[1], 0) * 0.4 + 0.05, -1.0]); n /= np.linalg.norm(n)
        p = p + n * 0.004
        A(turn([(-0.012, r + 0.004), (0.010, r + 0.004), (0.014, r), (0.010, r - 0.005), (-0.004, r - 0.006)], p, n), (0.32, 0.32, 0.34), POLISHED)
        A(turn([(-0.004, r - 0.005), (-0.006, 0.0005)], p, n), (0.004, 0.004, 0.004), MATTE_BLACK)
        A(turn([(0.004, 0.0105), (0.010, 0.0085), (0.012, 0.0005)], p, n, 20), RED, LEATHER)
        t = np.cross([0, 1, 0], n); t /= np.linalg.norm(t); w = np.cross(n, t)
        B = np.stack([t, w, n], 1)
        for k in range(9):
            Rk = B @ rot(0, 0, k * 40) @ rot(38)
            A(rbox(p + n * 0.002 + B @ rot(0, 0, k * 40) @ [r * 0.60, 0, 0], [r * 0.33, 0.0055, 0.0008], 0.0007, Rk, 1), (0.03, 0.03, 0.033), PLASTIC)
    vy = top(EYE[0], dash_z + 0.05) - 0.062
    for xx in (0.585, 0.150, -0.150, -0.585):
        vent(xx, vy)

    # ốp carbon ngang táp-lô + nẹp kim loại + dải sáng
    for x0, x1 in ((0.20, 0.53), (-0.53, -0.20)):
        pts = [hit([q, vy - 0.002, dash_z - 0.25], [0, 0, 1]) for q in np.linspace(x0, x1, 12)]
        line = np.array([p for p, _ in pts])
        mid_p = line.mean(0)
        yaw = np.degrees(np.arctan2(line[-1][2] - line[0][2], line[-1][0] - line[0][0]))
        Rk = rot(0, -yaw)
        L = np.linalg.norm(line[-1] - line[0]) / 2
        C(rbox(mid_p + [0, 0, -0.002], [L, 0.024, 0.006], 0.005, Rk))
        A(rbox(mid_p + [0, 0.0275, -0.003], [L, 0.0016, 0.0065], 0.0015, Rk, 1), (0.32, 0.32, 0.34), POLISHED)
        car.add("GT_Interior", "GT_M_Ambient", rbox(mid_p + [0, -0.0275, -0.002], [L, 0.0018, 0.006], 0.0016, Rk, 1))

    # bệ giữa: ốp carbon, cần gạt số, nút đề đỏ, núm xoay, hàng phím
    ty = lambda q: hit([0, 0.62, q], [0, -1, 0])[0][1]
    zs = np.linspace(-0.05, dash_z - 0.16, 7)
    ys = np.array([ty(q) for q in zs])
    slope = -np.degrees(np.arctan2(ys[-1] - ys[0], zs[-1] - zs[0]))
    cpos = lambda q, h=0.0: np.array([0, np.interp(q, zs, ys) + h, q])
    Rc = rot(slope)
    zc = (zs[0] + zs[-1]) / 2
    print("bệ giữa y:", np.round(ys, 3))
    C(rbox(cpos(zc, 0.004), [0.066, 0.005, (zs[-1] - zs[0]) / 2], 0.004, Rc))
    for h in (1, -1):
        A(rbox(cpos(zc, 0.006) + [h * 0.069, 0, 0], [0.0022, 0.006, (zs[-1] - zs[0]) / 2], 0.002, Rc, 1), (0.32, 0.32, 0.34), POLISHED)
        A(rbox(cpos(zc, 0.0) + [h * 0.082, 0.004, 0], [0.011, 0.014, (zs[-1] - zs[0]) / 2 + 0.02], 0.010, Rc), BLACK_LEATHER, LEATHER)
    zg = zs[-1] - 0.13
    A(turn([(0, 0.030), (0.004, 0.030), (0.007, 0.027), (0.007, 0.018)], cpos(zg, 0.006), Rc @ [0, 1, 0]), (0.32, 0.32, 0.34), POLISHED)
    A(rbox(cpos(zg, 0.030), [0.011, 0.026, 0.012], 0.009, Rc), (0.10, 0.10, 0.11), DARK_METAL)
    A(rbox(cpos(zg, 0.060), [0.017, 0.011, 0.026], 0.010, Rc), BLACK_LEATHER, LEATHER)
    zk = zs[-1] - 0.045
    A(turn([(0, 0.022), (0.006, 0.022), (0.008, 0.020), (0.008, 0.017)], cpos(zk, 0.006), Rc @ [0, 1, 0]), (0.32, 0.32, 0.34), POLISHED)
    A(turn([(0.006, 0.017), (0.0085, 0.0155), (0.0085, 0.0005)], cpos(zk, 0.006), Rc @ [0, 1, 0]), (0.30, 0.004, 0.006), PLASTIC)
    zr = zs[-1] - 0.225
    A(turn([(0, 0.025), (0.013, 0.024), (0.016, 0.021), (0.0165, 0.0005)], cpos(zr, 0.006), Rc @ [0, 1, 0]), (0.20, 0.20, 0.21), DARK_METAL)
    A(turn([(0.004, 0.0262), (0.009, 0.0262)], cpos(zr, 0.006), Rc @ [0, 1, 0]), (0.32, 0.32, 0.34), POLISHED)
    for k in range(4):
        for h in (1, -1):
            A(rbox(cpos(zr + 0.030 - 0.021 * k, 0.011) + [h * 0.047, 0, 0], [0.012, 0.004, 0.0085], 0.003, Rc), (0.03, 0.03, 0.033), GLOSS_BLACK)

    # cửa: tay kéo, tựa tay, loa, dải sáng
    for sg in (1, -1):
        dx = lambda yy, zz: hit([0, yy, zz], [sg, 0, 0])[0][0] * 1.0
        za, zb = 0.12, 0.50
        arm = np.array([dx(0.50, (za + zb) / 2), 0.50, (za + zb) / 2])
        yaw = np.degrees(np.arctan2(dx(0.50, zb) - dx(0.50, za), zb - za))
        A(rbox(arm - [sg * 0.022, 0, 0], [0.030, 0.020, 0.20], 0.017, rot(0, yaw)), BLACK_LEATHER, LEATHER)
        A(rbox([dx(0.61, 0.34) - sg * 0.020, 0.61, 0.34], [0.007, 0.010, 0.075], 0.006, rot(0, yaw)), (0.32, 0.32, 0.34), POLISHED)
        for q in (0.275, 0.405):
            A(rbox([dx(0.61, q) - sg * 0.008, 0.61, q], [0.014, 0.007, 0.007], 0.005), (0.32, 0.32, 0.34), POLISHED)
        ps, _ = hit([0, 0.40, 0.55], [sg, 0, 0])
        A(turn([(-0.004, 0.058), (0.006, 0.058), (0.009, 0.054), (0.005, 0.050), (0.004, 0.0005)], ps, [-sg, 0, 0]), (0.05, 0.05, 0.055), DARK_METAL)
        car.add("GT_Interior", "GT_M_Ambient", tube([[dx(0.685, q) - sg * 0.003, 0.685, q] for q in np.linspace(0.0, 0.55, 14)], 0.0022))

    # mặt đứng giữa: hai núm điều hoà + hàng phím bấm
    for yy, xs, kind in ((0.655, (-0.058, 0.058), 0), (0.612, (-0.060, -0.030, 0.0, 0.030, 0.060), 1), (0.584, (-0.060, -0.030, 0.0, 0.030, 0.060), 1)):
        for xx in xs:
            h = hit([xx, yy + 0.05, dash_z - 0.45], np.array([0, -0.05, 0.35]) / np.hypot(0.05, 0.35))
            if h is None:
                continue
            p, n = h
            n = np.array([0, n[1], n[2]]); n /= np.linalg.norm(n)
            if kind == 0:
                A(turn([(0, 0.023), (0.012, 0.022), (0.015, 0.019)], p, n), (0.32, 0.32, 0.34), POLISHED)
                A(turn([(0.015, 0.019), (0.0145, 0.0005)], p, n), (0.02, 0.02, 0.022), GLOSS_BLACK)
            else:
                A(rbox(p + n * 0.002, [0.0125, 0.0095, 0.004], 0.003, rot(np.degrees(np.arcsin(n[1])))), (0.03, 0.03, 0.033), GLOSS_BLACK)

    # vô lăng của CarConcept, trục lái, lẫy số carbon, cần gạt
    cp, _ = M.load_source(concept)
    col = {"Interior 2": (SUEDE, ALCANTARA), "Interior 3 Carmine": (RED, LEATHER), "Hardware": ((0.32, 0.32, 0.34), POLISHED), "mat2": (NAVY, ALCANTARA)}
    rim = next(p for p in cp if p["node"].startswith("InteriorSteeringWheel") and p["node"].endswith("02"))["v"]
    rc = (rim.min(0) + rim.max(0)) / 2
    w, e = np.linalg.eigh(np.cov((rim - rim.mean(0)).T))
    axis = e[:, 0] * np.sign(e[2, 0])
    tilt = float(np.arctan2(-axis[1], axis[2]))
    sw = np.array([EYE[0], 0.665, dash_z - 0.155])
    # tệp gốc để vô lăng đang đánh lái 15°: trả về thẳng
    k = np.radians(-15.0)
    X = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    back = np.eye(3) + np.sin(k) * X + (1 - np.cos(k)) * X @ X
    for p in cp:
        if p["node"].startswith("InteriorSteeringWheel"):
            p["v"], p["n"] = (p["v"] - rc) @ back.T + rc, p["n"] @ back.T
            cl, surf = col.get(p["mat"], (BLACK_LEATHER, LEATHER))
            A(dict(p, v=(p["v"] - rc) * 0.90 + sw, uv1=None), cl, surf, "GT_SteeringWheel")
    origins["GT_SteeringWheel"] = sw
    Rw = rot(np.degrees(tilt))
    # ốp giữa vô lăng: đệm da, vành huy hiệu, hai cụm phím
    W = lambda p, c_, s_: A(p, c_, s_, "GT_SteeringWheel")
    at = lambda a, b_, d: sw + Rw @ [a, b_, 0] - axis * d
    W(rbox(at(0, -0.004, -0.022), [0.060, 0.044, 0.022], 0.018, Rw, 4, shape=lambda v: v * np.stack([1 + 2.2 * v[:, 1], np.ones(len(v)), np.ones(len(v))], 1)), BLACK_LEATHER, LEATHER)
    W(turn([(0, 0.0165), (0.003, 0.0165), (0.0042, 0.015), (0.003, 0.0135)], at(0, 0.004, -0.001), -axis), (0.32, 0.32, 0.34), POLISHED)
    W(turn([(0.0025, 0.0135), (0.0035, 0.0005)], at(0, 0.004, -0.001), -axis), RED, GLOSS_BLACK)
    for h in (1, -1):
        W(rbox(at(h * 0.079, 0.004, -0.016), [0.020, 0.017, 0.007], 0.006, Rw), (0.012, 0.012, 0.013), GLOSS_BLACK)
        for a_, b_ in ((0, 0.009), (0, -0.009), (0.010, 0), (-0.010, 0)):
            W(rbox(at(h * 0.079 + a_, 0.004 + b_, -0.0085), [0.0038, 0.0038, 0.0016], 0.0012, Rw, 1), (0.20, 0.20, 0.21), DARK_METAL)
    A(rbox(sw + axis * 0.115, [0.040, 0.034, 0.070], 0.024, Rw), NAVY, PLASTIC)
    for h in (1, -1):
        C(rbox(sw + axis * 0.050 + Rw @ [h * 0.098, 0.028, 0], [0.030, 0.052, 0.003], 0.0028, Rw @ rot(0, 0, h * 10)))
        A(rbox(sw + axis * 0.095 + Rw @ [h * 0.085, 0.004, 0], [0.055, 0.006, 0.006], 0.005, Rw @ rot(0, h * 12, h * 6)), NAVY, PLASTIC)

    # bàn đạp
    for q, wd in ((EYE[0] - 0.10, 0.022), (EYE[0] + 0.01, 0.036)):
        A(rbox([q, 0.33, 0.86], [wd, 0.050, 0.006], 0.005, rot(-28)), (0.32, 0.32, 0.34), POLISHED)

    # gương trong (kiểu gương - màn hình không viền)
    mc = np.array([0.03, 0.952, 0.60])
    nr = EYE - mc
    nr /= np.linalg.norm(nr)
    nr = nr + [0, 0, -1.0]
    nr /= np.linalg.norm(nr)
    Rm = rot(np.degrees(np.arcsin(nr[1])), np.degrees(np.arctan2(-nr[0], -nr[2])))
    A(rbox(mc + Rm @ [0, 0, 0.011], [0.112, 0.031, 0.010], 0.009, Rm), NAVY, GLOSS_BLACK)
    glass = rbox(mc, [0.107, 0.027, 0.0012], 0.001, Rm, 1)
    fn2, _ = face_normals(glass)
    car.add("GT_MirrorGlass_C", "GT_M_MirrorC", take(glass, fn2 @ (Rm @ [0, 0, -1.0]) > 0.9))
    A(rbox(mc + [0, 0.036, 0.020], [0.010, 0.022, 0.010], 0.008, rot(20)), NAVY, PLASTIC)
    return dict(cluster=cluster, screen=screen, tilt=tilt, axis=axis, sw=sw)


# ---------------------------------------------------------------- số đo + ghi tệp
def measure(allp, origins, sc, eye=EYE):
    box = lambda f: (lambda v: (v.min(0), v.max(0)))(np.concatenate([p["v"] for (n, _), p in allp.items() if f(n)]))
    lo, hi = box(lambda n: True)
    body = np.concatenate([p["v"] for (n, _), p in allp.items() if n == "GT_Body"])
    low = body[body[:, 1] < 0.7]
    rad = lambda t: (lambda a: (a[1][1] - a[0][1]) / 2)(box(lambda n: n == f"GT_Wheel_{t}"))
    head = allp[("GT_Lights_Head", "GT_M_Head")]["v"]
    head = head[head[:, 0] > 0]
    r = lambda x: [round(float(k), 4) for k in x]
    f = lambda x: round(float(x), 4)
    face = lambda s: dict(pos=r(s["c"]), normal=r(s["n"]), up=r(s["u"]), w=s["w"], h=s["h"])
    o = lambda t: origins[f"GT_Wheel_{t}"]
    return dict(wheelbase=f(o("FL")[2] - o("RL")[2]), trackFront=f(o("FL")[0] - o("FR")[0]), trackRear=f(o("RL")[0] - o("RR")[0]),
                wheelRadiusF=f(rad("FL")), wheelRadiusR=f(rad("RL")), length=f(hi[2] - lo[2]), width=f(np.ptp(low[:, 0])),
                widthMirrors=f(hi[0] - lo[0]), height=f(hi[1]), zMin=f(lo[2]), zMax=f(hi[2]),
                lightPos=r([head[:, 0].mean(), head[:, 1].mean(), head[:, 2].max()]), eye=r(eye),
                screen=face(sc["screen"]), cluster=face(sc["cluster"]), steering=dict(pos=r(sc["sw"]), axis=r(sc["axis"]), tilt=f(sc["tilt"])))


CREDIT = "V12 Goblin (c) ollitei, CC BY 4.0; steering wheel (c) 2024 Darmstadt Graphics Group GmbH, Eric Chadwick, CC BY 4.0; modified"


def write_glb(path, allp, origins, dims, tex, credit=CREDIT, generator="prepare_supercar.py"):
    blob = bytearray()
    J = dict(asset=dict(version="2.0", generator=generator, copyright=credit),
             scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[],
             textures=[], images=[], samplers=[dict(wrapS=10497, wrapT=10497)])

    def view(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        bv = dict(buffer=0, byteOffset=len(blob), byteLength=len(data), **(dict(target=target) if target else {}))
        blob.extend(data)
        J["bufferViews"].append(bv)
        return len(J["bufferViews"]) - 1

    def accessor(arr, ctype, typ, target=34962, minmax=False):
        a = dict(bufferView=view(arr.tobytes(), target), componentType=ctype, count=len(arr), type=typ)
        if minmax:
            a["min"], a["max"] = arr.min(0).tolist(), arr.max(0).tolist()
        J["accessors"].append(a)
        return len(J["accessors"]) - 1

    T = {}
    for k, img in tex.items():
        buf = io.BytesIO()
        img.convert("RGB").save(buf, "JPEG", quality=88, subsampling=0)
        J["images"].append(dict(name=k, bufferView=view(buf.getvalue()), mimeType="image/jpeg"))
        J["textures"].append(dict(source=len(J["images"]) - 1, sampler=0))
        T[k] = dict(index=len(J["textures"]) - 1)

    ids = {}

    def material(name):
        if name not in ids:
            m = dict(name=name, pbrMetallicRoughness=dict(metallicFactor=0.0, roughnessFactor=0.5))
            if name in ("GT_M_Paint", "GT_M_Atlas", "GT_M_Rim") and "orm" in T:
                m["occlusionTexture"] = T["orm"]
            if name in ("GT_M_Atlas", "GT_M_Rim"):
                m["pbrMetallicRoughness"] = dict(baseColorTexture=T["base"], metallicRoughnessTexture=T["orm"])
            if name in ("GT_M_Head", "GT_M_Tail", "GT_M_TurnL", "GT_M_TurnR") and "lights" in T:
                m["pbrMetallicRoughness"]["baseColorTexture"] = T["lights"]
            if name == "GT_M_Tyre":
                m["normalTexture"] = T["tyre"]
            J["materials"].append(m)
            ids[name] = len(J["materials"]) - 1
        return ids[name]

    nodes = {}
    for (node, mat), p in sorted(allp.items()):
        o = origins.get(node, np.zeros(3))
        n = p["n"] / (np.linalg.norm(p["n"], axis=1, keepdims=True) + 1e-12)
        attr = dict(POSITION=accessor((p["v"] - o).astype(np.float32), 5126, "VEC3", minmax=True), NORMAL=accessor(n.astype(np.float32), 5126, "VEC3"),
                    TEXCOORD_0=accessor(p["uv"].astype(np.float32), 5126, "VEC2"))
        if p["col"] is not None:
            attr["COLOR_0"] = accessor(p["col"].astype(np.float32), 5126, "VEC4")
        big = len(p["v"]) > 65535
        prim = dict(attributes=attr, material=material(mat), indices=accessor(p["i"].reshape(-1).astype(np.uint32 if big else np.uint16), 5125 if big else 5123, "SCALAR", 34963))
        if node not in nodes:
            J["meshes"].append(dict(name=node, primitives=[]))
            J["nodes"].append(dict(name=node, mesh=len(J["meshes"]) - 1, **(dict(translation=[float(q) for q in o]) if node in origins else {})))
            nodes[node] = len(J["nodes"]) - 1
            J["scenes"][0]["nodes"].append(nodes[node])
        J["meshes"][J["nodes"][nodes[node]]["mesh"]]["primitives"].append(prim)
    J["nodes"][nodes["GT_Body"]]["extras"] = dict(dims=dims)
    while len(blob) % 4:
        blob.append(0)
    J["buffers"] = [dict(byteLength=len(blob))]
    js = json.dumps(J, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--goblin", required=True)
    ap.add_argument("--concept")
    ap.add_argument("--gltfpack", default="npx gltfpack")
    a = ap.parse_args()
    check = lambda p, sha: hashlib.sha256(Path(p).read_bytes()).hexdigest() == sha or sys.exit(f"sha256 của {p} không khớp")
    check(a.goblin, GOBLIN_SHA256)
    with tempfile.TemporaryDirectory(prefix="supercar_") as tmp:
        concept = a.concept
        if not concept:
            concept = str(Path(tmp) / "CarConcept.glb")
            urllib.request.urlretrieve(M.SRC_URL, concept)
        check(concept, M.SRC_SHA256)
        car, origins, sc, tex = build(a.goblin, concept)
        for ps in car.groups.values():
            for p in ps:
                p["uv1"] = None
        allp = {k: merge(v) for k, v in car.groups.items()}
        empty = [k for k, p in allp.items() if not len(p["i"])]
        if empty:
            sys.exit(f"nhóm rỗng: {empty}")
        dims = measure(allp, origins, sc)
        raw = Path(tmp) / "raw.glb"
        write_glb(raw, allp, origins, dims, tex)
        # -noq: không lượng tử hoá vị trí/UV; -cc: nén Meshopt; -kn/-km/-ke/-kv: giữ tên, vật liệu, extras, thuộc tính
        subprocess.run([*shlex.split(a.gltfpack), "-i", str(raw), "-o", str(OUT), "-noq", "-cc", "-kn", "-km", "-ke", "-kv"], check=True)
    tris = {k: len(p["i"]) for k, p in allp.items()}
    print(f"{OUT.stat().st_size / 1e6:.2f} MB, {sum(tris.values())} tam giác, {len(allp)} lệnh vẽ", tris)
    print(json.dumps(dims, ensure_ascii=False))


if __name__ == "__main__":
    main()
