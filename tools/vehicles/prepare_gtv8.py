#!/usr/bin/env python3
"""Dựng assets/models/gt_v8.glb (giấy phép: docs/ASSETS_LICENSES.md mục 2c) từ "Generic Sport Coupé Car"
của MMC Works / Márcio Meireles (Sketchfab, CC BY 4.0) + chi tiết dựng bằng mã ở đây.

  python3 tools/vehicles/prepare_gtv8.py --coupe generic_sport_coupe_car.glb [--gltfpack lệnh]

Tệp gốc phải tự tải ở https://sketchfab.com/3d-models/generic-sport-coupe-car-820a13c4831c41959ce75e6c2014e882 (bản .glb).
Đầu ra dùng cùng bộ tên nút GT_* với supercar_gt.glb nên src/car_materials.js dựng được cả hai.
Hệ trục: mét, +Z đầu xe, +X bên trái, +Y lên, gốc ở giữa hai cầu trên mặt đất.
"""
import argparse
import hashlib
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

import supercar_mesh as M
from prepare_supercar import RED, SUEDE, BLACK_LEATHER, NAVY, measure, meters_uv, rbox, rot, smooth, tube, turn, write_glb
from supercar_mesh import (ALCANTARA, CALIPER, DARK_METAL, DISC, GLOSS_BLACK, LEATHER, MATTE_BLACK, PLASTIC, POLISHED, RIM_DARK, Car,
                           components, face_normals, merge, raycast, take)

OUT = Path(__file__).resolve().parents[2] / "assets/models/gt_v8.glb"
SHA256 = "a5edc284d09f27e9a8eb5d9f137cccc798f903bc19b91a461833c339df20277c"
K = np.array([0.97, 0.90, 0.97])   # hạ thấp và thu nhẹ: 2,00 m ngang, 1,22 m cao, 4,58 m dài
R_WHEEL = 0.92                     # bánh thu đều nên vẫn tròn: bán kính 0,348 m
EYE = np.array([0.42, 1.0, -0.42])
CHROME = (0.32, 0.32, 0.34)
BLACK = (0.010, 0.010, 0.011)
GRILLE = {}


def build(path):
    prims, image = M.load_source(path)
    base = np.asarray(image(7).convert("RGB")).astype(np.int32)
    cab = np.asarray(image(1).convert("RGB"))[..., 1].astype(np.float32) / 255
    P = {}
    for p in prims:
        p["uv1"] = None
        P[p["node"].rsplit("_", 1)[0] if p["node"][-2:] == "_0" else p["node"]] = p
    names = {}
    for p in prims:
        part_name = p["chain"][-2]
        names.setdefault(part_name, []).append(p)
    tyres = {}
    for p in prims:
        if p["mat"].startswith("tire"):
            c = (p["v"].min(0) + p["v"].max(0)) / 2
            tyres[("F" if c[2] > 0 else "R") + ("L" if c[0] > 0 else "R")] = (p, c)
    off = np.array([0, 0, (tyres["FL"][1][2] + tyres["RL"][1][2]) / 2])
    lift = np.array([0, 0.348 - 0.379 * K[1], 0])
    body = lambda p: dict(p, v=(p["v"] - off) * K + lift, n=p["n"] / K)
    car, origins = Car(), {}

    # bánh: gỡ góc chụm/nghiêng để trục quay nằm ngang
    for t, (tp, c) in tyres.items():
        w, e = np.linalg.eigh(np.cov((tp["v"] - c).T))
        ax = e[:, 0] * np.sign(e[0, 0])
        zz = np.cross(ax, [0, 1, 0]); zz /= np.linalg.norm(zz)
        R = np.stack([ax, np.cross(zz, ax), zz])
        o = origins[f"GT_Wheel_{t}"] = origins[f"GT_Caliper_{t}"] = np.array([(c - off)[0] * K[0], 0.379 * R_WHEEL, (c - off)[2] * K[2]])
        near = lambda p: np.linalg.norm((p["v"].min(0) + p["v"].max(0)) / 2 - c) < 0.35
        fix = lambda p: dict(p, v=(p["v"] - c) @ R.T * R_WHEEL + o, n=p["n"] @ R.T)
        car.add(f"GT_Wheel_{t}", "GT_M_Tyre", fix(tp))
        for p in prims:
            nm = p["chain"][-2]
            if not near(p):
                continue
            if nm.startswith("wheel-full"):
                car.add(f"GT_Wheel_{t}", "GT_M_Surf", fix(p), (0.022, 0.022, 0.024), RIM_DARK)
            elif nm.startswith("brake-disc"):
                car.add(f"GT_Wheel_{t}", "GT_M_Surf", fix(p), (0.17, 0.17, 0.18), DISC)
            elif nm.startswith("brake-caliper"):
                car.add(f"GT_Caliper_{t}", "GT_M_Surf", fix(p), (0.45, 0.010, 0.008), CALIPER)

    screens = {}
    for p in prims:
        nm, mat = p["chain"][-2], p["mat"]
        if mat.startswith("tire") or mat == "wheel-brake-disc" or nm in ("engine", "filters", "Circle", "damper", "engine-bay.001"):
            continue
        q = body(p)
        S = lambda col, surf, r=q, node="GT_Body": car.add(node, "GT_M_Surf", r, col, surf)
        side = "L" if q["v"][:, 0].mean() > 0 else "R"
        if mat == "mechanics":
            S((0.015, 0.015, 0.016), MATTE_BLACK)
        elif mat == "mirror":
            car.add(f"GT_MirrorGlass_{side}", f"GT_M_Mirror{side}", q)
        elif mat.startswith("Glass_ext"):
            car.add("GT_Glass", "GT_M_Glass", q)
        elif mat == "Glass_-_Clear":
            car.add("GT_Glass", "GT_M_LampGlass", q)
        elif nm.startswith("headlight-drl"):
            car.add("GT_Lights_Head", "GT_M_Head", q)
        elif nm.startswith("headlights"):
            if mat.startswith("Glass"):
                car.add("GT_Lights_Head", "GT_M_Head", q)
            else:
                S(CHROME, POLISHED)
        elif nm.startswith("headlight-indicator"):
            car.add(f"GT_Lights_Turn{side}", f"GT_M_Turn{side}", q)
        elif nm.startswith("headlight-base"):
            S((0.012, 0.012, 0.013), GLOSS_BLACK)
        elif nm == "taillight-led":
            car.add("GT_Lights_TailBrake", "GT_M_Tail", q)
        elif nm == "taillight-01" and "Red" in mat:
            car.add("GT_Lights_TailBrake", "GT_M_Tail", q)
        elif nm == "taillight-01":
            x = q["v"][q["i"]].mean(1)[:, 0]
            for m, node, mt in ((x > 0.5, "GT_Lights_TurnL", "GT_M_TurnL"), (x < -0.5, "GT_Lights_TurnR", "GT_M_TurnR"), (np.abs(x) <= 0.5, "GT_Lights_Reverse", "GT_M_Rev")):
                car.add(node, mt, take(q, m))
        elif nm.startswith("rearview-mirror") and mat == "car-body":
            S(BLACK, GLOSS_BLACK)
        elif mat == "car-body":
            c = p["uv"][p["i"]].mean(1) % 1.0
            h, w = base.shape[:2]
            rgb = base[(c[:, 1] * h).astype(int) % h, (c[:, 0] * w).astype(int) % w]
            red = (rgb[:, 0] > rgb[:, 1] * 2 + 20)
            if nm in ("front-bumper-lip", "rear-diffusor-v2") or nm.startswith("side-fender-aero"):
                car.add("GT_Body", "GT_M_Carbon", meters_uv(q))
            else:
                if red.any():
                    car.add("GT_Body", "GT_M_Paint", take(q, red))
                light = ~red & (rgb.min(1) > 110)
                dark = ~red & ~light
                if light.any():
                    S(CHROME, POLISHED, take(q, light))
                if dark.any():
                    S(BLACK, PLASTIC, take(q, dark))
        elif mat in ("black-metal", "Rubber_-_Black", "wipers", "front-grille-texture"):
            S(BLACK, MATTE_BLACK if mat != "black-metal" else PLASTIC)
            if mat == "front-grille-texture":
                GRILLE.update(q)
        elif mat == "media":
            lab = components(q)
            for k in np.unique(lab):
                r = take(q, lab == k)
                v = r["v"]
                fn, ar = face_normals(r)
                n = (fn * ar[:, None]).sum(0); n /= np.linalg.norm(n)
                if n[2] > 0:
                    n = -n
                u = np.array([0, 1.0, 0]) - n * n[1]; u /= np.linalg.norm(u)
                s = np.cross(u, n)
                cc = (v.min(0) + v.max(0)) / 2
                a, b = (v - cc) @ s, (v - cc) @ u
                cc = cc + s * (a.max() + a.min()) / 2 + u * (b.max() + b.min()) / 2
                f = dict(c=cc, n=n, u=u, w=float(np.ptp(a)), h=float(np.ptp(b)))
                print("màn hình", k, len(r["i"]), {k2: np.round(v2, 3) for k2, v2 in f.items()})
                key = "cluster" if cc[0] > 0.2 else "screen"
                if key not in screens or f["w"] * f["h"] > screens[key]["w"] * screens[key]["h"]:
                    screens[key] = f
        elif mat == "interior":
            if nm.startswith("seat"):
                cx = 0.43 * np.sign(q["v"][:, 0].mean())
                for ax, val in ((0, cx - 0.125), (0, cx + 0.125), (1, 0.86)):
                    q = cut(q, ax, val)
            elif nm == "interior-door-panel":
                for ax, val in ((1, 0.56), (1, 0.80), (2, 0.28), (2, -0.75)):
                    q = cut(q, ax, val)
            c = q["uv"][q["i"]].mean(1) % 1.0
            h, w = cab.shape
            g = cab[(c[:, 1] * h).astype(int) % h, (c[:, 0] * w).astype(int) % w]
            if nm.startswith("steering-wheel") and nm != "steering-wheel-base":
                node = "GT_SteeringWheel"
            else:
                node = "GT_Interior"
            fn, _ = face_normals(q)
            mid = q["v"][q["i"]].mean(1)
            red = np.zeros(len(mid), bool)
            if nm.startswith("seat"):
                front = fn[:, 2] > 0.25 if "back" in nm else fn[:, 1] > 0.35
                red = front & (np.abs(mid[:, 0] - cx) < 0.125) & (mid[:, 1] < 0.86)
            elif nm == "interior-door-panel":
                red = (np.abs(fn[:, 0]) > 0.5) & (mid[:, 1] > 0.56) & (mid[:, 1] < 0.80) & (mid[:, 2] < 0.28) & (mid[:, 2] > -0.75)
            if red.any():
                S(RED, LEATHER, take(q, red), node)
            for m, col, surf in ((m0 & ~red, c0, s0) for m0, c0, s0 in ((g >= 0.8, SUEDE, ALCANTARA), ((g < 0.8) & (g >= 0.45), BLACK_LEATHER, LEATHER), ((g < 0.45) & (g >= 0.28), NAVY, PLASTIC), (g < 0.28, (0.02, 0.02, 0.021), GLOSS_BLACK))):
                if m.any():
                    S(col, surf, take(q, m), node)
        else:
            print("bỏ qua", nm, mat)

    rim = body(names["steering-wheel-rim"][0])["v"]
    sw = (rim.min(0) + rim.max(0)) / 2
    w, e = np.linalg.eigh(np.cov((rim - rim.mean(0)).T))
    axis = e[:, 0] * np.sign(e[2, 0])
    sw = rim.mean(0)
    origins["GT_SteeringWheel"] = sw
    screens.update(tilt=float(np.arctan2(-axis[1], axis[2])), axis=axis, sw=sw)
    print("trục lái", axis.round(3), "tâm", sw.round(3), "nghiêng", round(np.degrees(screens["tilt"]), 1))

    exterior(car)
    interior(car, screens)

    # gương trong
    mc = np.array([0.03, 1.048, 0.06])
    nr = EYE - mc; nr /= np.linalg.norm(nr); nr = nr + [0, 0, -1.0]; nr /= np.linalg.norm(nr)
    Rm = rot(np.degrees(np.arcsin(nr[1])), np.degrees(np.arctan2(-nr[0], -nr[2])))
    A = lambda q, col=NAVY, surf=PLASTIC, node="GT_Interior": car.add(node, "GT_M_Surf", q, col, surf)
    A(rbox(mc + Rm @ [0, 0, 0.011], [0.112, 0.031, 0.010], 0.009, Rm), NAVY, GLOSS_BLACK)
    glass = rbox(mc, [0.107, 0.027, 0.0012], 0.001, Rm, 1)
    fn, _ = face_normals(glass)
    car.add("GT_MirrorGlass_C", "GT_M_MirrorC", take(glass, fn @ (Rm @ [0, 0, -1.0]) > 0.9))
    return car, origins, screens, dict(tyre=image(16).convert("RGB").resize((1024, 1024)))


def cut(p, ax, val):
    """Cắt lưới theo mặt phẳng trục ax = val (chia tam giác) để ranh giới hai màu thẳng, không răng cưa."""
    v, n, uv = list(p["v"]), list(p["n"]), list(p["uv"])
    d = p["v"][:, ax] - val
    I, new = [], {}
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in new:
            t = d[k[0]] / (d[k[0]] - d[k[1]])
            for L in (v, n, uv):
                L.append(L[k[0]] * (1 - t) + L[k[1]] * t)
            new[k] = len(v) - 1
        return new[k]
    for t in p["i"]:
        s = d[t] > 0
        if s.all() or not s.any() or np.abs(d[t]).min() < 1e-5:
            I.append(list(t)); continue
        k = int(np.where(s == (s.sum() == 1))[0][0])       # đỉnh lẻ một phía
        a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
        ab, ac = mid(a, b), mid(a, c)
        I += [[a, ab, ac], [ab, b, c], [ab, c, ac]]
    return dict(p, v=np.array(v), n=np.array(n), uv=np.array(uv), i=np.array(I))


def drape(tris, corners, d, lift, nu=24, nv=8, uv_m=False):
    """Phủ một tứ giác (4 góc, thứ tự vòng) lên mặt có sẵn bằng cách bắn tia theo hướng d."""
    d = np.asarray(d, float); d /= np.linalg.norm(d)
    a, b, c, e = (np.asarray(q, float) for q in corners)
    V = []
    for i in np.linspace(0, 1, nu + 1):
        for j in np.linspace(0, 1, nv + 1):
            o = (a * (1 - i) + b * i) * (1 - j) + (e * (1 - i) + c * i) * j
            h = raycast(tris, o, d)
            V.append(None if h is None else o + d * (h[0] - lift))
    I = []
    for i in range(nu):
        for j in range(nv):
            q = [i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1]
            if all(V[k] is not None for k in q):
                I += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
    v = np.array([np.zeros(3) if x is None else x for x in V])
    I = np.array(I)
    f = np.cross(v[I[:, 1]] - v[I[:, 0]], v[I[:, 2]] - v[I[:, 0]]).sum(0)
    if f @ d > 0:
        I = I[:, ::-1]
    return M.part(v, smooth(v, I), I)


def exterior(car):
    """Chi tiết ngoài dựng thêm: khe gió ca-pô, hốc gió cản trước, thanh lưới, đuôi gió, ống xả, biển số, tay nắm cửa."""
    paint = merge(car.groups[("GT_Body", "GT_M_Paint")])
    T = paint["v"][paint["i"]]
    A = lambda q, col=BLACK, surf=GLOSS_BLACK: car.add("GT_Body", "GT_M_Surf", q, col, surf)
    C = lambda q: car.add("GT_Body", "GT_M_Carbon", meters_uv(q))
    top = lambda x, z: 2.0 - raycast(T, np.array([x, 2.0, z]), np.array([0, -1.0, 0]))[0]
    # ca-pô: một khe lớn giữa phía mũi, hai khe xéo gần kính; mỗi khe = lòng đen + 3 lá nghiêng nổi
    down = [0, -1.0, 0]
    y = 2.0
    def frame(c, d, w, h, col=BLACK):
        """Viền nổi quanh một tứ giác phủ trên thân."""
        m = sum(c) / 4
        o = [q + (q - m) / np.linalg.norm(q - m) * w for q in c]
        for k in range(4):
            j = (k + 1) % 4
            A(drape(T, [c[k], c[j], o[j], o[k]], d, h, 16, 2), col, GLOSS_BLACK)
    def louver(c, n):
        c = [np.array([x, y, z]) for x, z in c]
        A(drape(T, c, down, 0.0025, 20, 6), BLACK, MATTE_BLACK)
        frame(c, down, 0.012, 0.006)
        for k in range(n):
            t0, t1 = (k + 0.12) / n, (k + 0.72) / n
            q = [c[0] * (1 - t0) + c[3] * t0, c[1] * (1 - t0) + c[2] * t0, c[1] * (1 - t1) + c[2] * t1, c[0] * (1 - t1) + c[3] * t1]
            s = drape(T, q, down, 0.004, 20, 2)
            nv = 3
            w = np.tile(np.array([0.013, 0.006, 0.0]), len(s["v"]) // nv)
            s["v"] = s["v"] + [0, 1.0, 0] * w[:, None]
            s["n"] = smooth(s["v"], s["i"])
            A(s, BLACK, GLOSS_BLACK)
    louver([(-0.27, 1.50), (0.27, 1.50), (0.24, 1.40), (-0.24, 1.40)], 1)
    for sg in (1, -1):
        louver([(sg * 0.30, 1.06), (sg * 0.44, 1.00), (sg * 0.47, 0.80), (sg * 0.33, 0.86)], 3)
    # hốc gió hai góc cản trước
    fwd = [0, 0, -1.0]
    for sg in (1, -1):
        c = [np.array([sg * x, yy, 3.0]) for x, yy in ((0.665, 0.470), (0.835, 0.435), (0.830, 0.268), (0.690, 0.268))]
        m = sum(c) / 4
        A(drape(T, [q + (q - m) * 0.06 for q in c], fwd, 0.005, 14, 12), BLACK, MATTE_BLACK)
        frame(c, fwd, 0.016, 0.016)
        for k in range(4):
            t0, t1 = (k + 0.25) / 4, (k + 0.62) / 4
            q = [c[0] * (1 - t0) + c[3] * t0, c[1] * (1 - t0) + c[2] * t0, c[1] * (1 - t1) + c[2] * t1, c[0] * (1 - t1) + c[3] * t1]
            A(drape(T, q, fwd, 0.014, 14, 2), BLACK, GLOSS_BLACK)
    # thanh ngang trong lưới tản nhiệt
    G = GRILLE["v"][GRILLE["i"]]
    gl, gh = GRILLE["v"].min(0), GRILLE["v"].max(0)
    for k in range(6):
        yy = gl[1] + (gh[1] - gl[1]) * (k + 0.5) / 6
        c = [np.array([x, yy + d, 3.0]) for x, d in ((gl[0] * 0.98, 0.006), (gh[0] * 0.98, 0.006), (gh[0] * 0.98, -0.006), (gl[0] * 0.98, -0.006))]
        A(drape(G, c, fwd, 0.012, 24, 2), BLACK, GLOSS_BLACK)
    # đuôi gió carbon ở mép cốp
    xs = np.linspace(-0.80, 0.80, 41)
    V, I = [], []
    back = lambda x, yy: -3.0 + raycast(T, np.array([x, yy, -3.0]), np.array([0, 0, 1.0]))[0]
    for x in xs:
        z1 = back(x, 0.925) + 0.015
        f = 1 - 0.55 * (abs(x) / 0.80) ** 4
        z0 = z1 + 0.115
        y0, y1 = top(x, z0), top(x, z1)
        V += [[x, y0 + 0.002, z0], [x, y1 + 0.010 + 0.022 * f, z1 + 0.03], [x, y1 + 0.016 + 0.036 * f, z1 - 0.022], [x, y1 + 0.008 + 0.034 * f, z1 - 0.026], [x, y1 - 0.004, z1 - 0.002]]
    for i in range(len(xs) - 1):
        for j in range(4):
            a, b = i * 5 + j, (i + 1) * 5 + j
            I += [[a, b, b + 1], [a, b + 1, a + 1]]
    V, I = np.array(V), np.array(I)
    if np.cross(V[I[0, 1]] - V[I[0, 0]], V[I[0, 2]] - V[I[0, 0]])[1] < 0:
        I = I[:, ::-1]
    C(M.part(V, smooth(V, I), I))
    # bốn ống xả
    for sg in (1, -1):
        for x in (0.545, 0.655):
            c = np.array([sg * x, 0.292, -2.15])
            A(turn([(-0.10, 0.043), (0.022, 0.046), (0.026, 0.044), (0.022, 0.040), (-0.09, 0.038)], c, [0, 0, -1.0], 32), (0.22, 0.22, 0.23), POLISHED)
            A(turn([(-0.07, 0.039), (-0.071, 0.0005)], c, [0, 0, -1.0], 24), (0.004, 0.004, 0.004), MATTE_BLACK)
    # biển số sau
    z = min(back(0.0, q) for q in np.linspace(0.42, 0.60, 7))
    A(rbox([0, 0.505, z - 0.006], [0.172, 0.088, 0.006], 0.004), BLACK, PLASTIC)
    v = np.array([[0.165, 0.423, z - 0.0135], [-0.165, 0.423, z - 0.0135], [-0.165, 0.587, z - 0.0135], [0.165, 0.587, z - 0.0135]])
    car.add("GT_Body", "GT_M_Plate", M.part(v, np.tile([0, 0, -1.0], (4, 1)), np.array([[0, 1, 2], [0, 2, 3]]), np.array([[0, 1], [1, 1], [1, 0], [0, 0.0]])))
    # tay nắm cửa chìm
    for sg in (1, -1):
        h = raycast(T, np.array([sg * 2.0, 0.775, -0.70]), np.array([-sg * 1.0, 0, 0]))
        A(rbox([sg * (2.0 - h[0]), 0.775, -0.70], [0.007, 0.012, 0.085], 0.006), BLACK, GLOSS_BLACK)


def interior(car, sc):
    """Điểm nhấn khoang lái: nẹp carbon, nút đề đỏ, cần số, lẫy số, dải sáng, vạch đỏ vô lăng."""
    cab = merge(car.groups[("GT_Interior", "GT_M_Surf")])
    T = cab["v"][cab["i"]]
    A = lambda q, col=NAVY, surf=PLASTIC, node="GT_Interior": car.add(node, "GT_M_Surf", q, col, surf)
    C = lambda q, node="GT_Interior": car.add(node, "GT_M_Carbon", meters_uv(q))
    ty = lambda x, z: 0.95 - raycast(T, np.array([x, 0.95, z]), np.array([0, -1.0, 0]))[0]
    print("bệ giữa:", [(round(z, 2), round(ty(0, z), 3)) for z in np.linspace(-0.6, 0.15, 11)])
    sw, axis = sc["sw"], sc["axis"]
    Rw = rot(np.degrees(sc["tilt"]))
    # tấm đen sau đồng hồ và màn hình giữa (lỗ trên táp-lô nhìn xuyên ra khoang máy)
    for k, gx, gy in (("cluster", 0.03, 0.035), ("screen", 0.012, 0.012)):
        f = sc[k]
        Rf = np.stack([np.cross(f["u"], -f["n"]), f["u"], -f["n"]], 1)
        A(rbox(f["c"] - f["n"] * 0.010, [f["w"] / 2 + gx, f["h"] / 2 + gy, 0.004], 0.003, Rf, 1), BLACK, GLOSS_BLACK)
    # bệ giữa: ốp carbon, nẹp kim loại, cần số ngắn, nút đề, núm xoay
    za, zb = -0.23, 0.05
    ya, yb = ty(0, za), ty(0, zb)
    Rc = rot(-np.degrees(np.arctan2(yb - ya, zb - za)))
    at = lambda z, h=0.0, x=0.0: np.array([x, ya + (yb - ya) * (z - za) / (zb - za), z]) + Rc @ [0, h, 0]
    zc, L = (za + zb) / 2, (zb - za) / 2
    C(rbox(at(zc, 0.004), [0.078, 0.004, L], 0.003, Rc))
    for h in (1, -1):
        A(rbox(at(zc, 0.005, h * 0.081), [0.0022, 0.005, L], 0.002, Rc, 1), CHROME, POLISHED)
    up = Rc @ [0, 1, 0]
    A(turn([(0, 0.032), (0.004, 0.032), (0.007, 0.029), (0.007, 0.018)], at(-0.06, 0.008), up), CHROME, POLISHED)
    A(rbox(at(-0.06, 0.036), [0.011, 0.030, 0.013], 0.009, Rc), (0.10, 0.10, 0.11), DARK_METAL)
    A(rbox(at(-0.06, 0.070), [0.019, 0.012, 0.028], 0.011, Rc), RED, LEATHER)
    A(turn([(0, 0.021), (0.006, 0.021), (0.008, 0.019), (0.008, 0.016)], at(0.015, 0.008), up), CHROME, POLISHED)
    A(turn([(0.006, 0.016), (0.0085, 0.0145), (0.0085, 0.0005)], at(0.015, 0.008), up), (0.30, 0.004, 0.006), PLASTIC)
    A(turn([(0, 0.026), (0.014, 0.025), (0.017, 0.022), (0.0175, 0.0005)], at(-0.165, 0.008), up), (0.20, 0.20, 0.21), DARK_METAL)
    for h in (1, -1):
        for k in range(3):
            A(rbox(at(-0.130 - 0.030 * k, 0.010, h * 0.052), [0.013, 0.004, 0.011], 0.003, Rc), (0.03, 0.03, 0.033), GLOSS_BLACK)
    # nẹp carbon + dải sáng dọc táp-lô phía khách, dải sáng hai cửa
    dash = lambda x, y: raycast(T, np.array([x, y, -0.25]), np.array([0, 0, 1.0]))
    for y, r_, mat in ((0.745, 0.0, None),):
        pts = [np.array([x, y, -0.25 + dash(x, y)[0]]) for x in np.linspace(-0.68, -0.17, 20)]
        c = [np.array([pts[0][0], y + 0.026, -0.25]), np.array([pts[-1][0], y + 0.026, -0.25]), np.array([pts[-1][0], y - 0.018, -0.25]), np.array([pts[0][0], y - 0.018, -0.25])]
        C(drape(T, c, [0, 0, 1.0], 0.009, 24, 3))
        line = [np.array([x, y - 0.024, -0.25 + dash(x, y - 0.024)[0] - 0.003]) for x in np.linspace(-0.68, -0.17, 24)]
        car.add("GT_Interior", "GT_M_Ambient", tube(line, 0.0022))
    for sg in (1, -1):
        line = []
        for z in np.linspace(-0.70, 0.12, 24):
            h = raycast(T, np.array([sg * 0.45, 0.815, z]), np.array([sg * 1.0, 0, 0]))
            if h is not None and 0.2 < h[0] < 0.6:
                line.append([sg * (0.45 + h[0] - 0.003), 0.815, z])
        car.add("GT_Interior", "GT_M_Ambient", tube(line, 0.0016))
    # vô lăng: vạch đỏ 12 giờ, huy hiệu giữa, chỉ đỏ hai bên
    rim = merge(car.groups[("GT_SteeringWheel", "GT_M_Surf")])["v"] - sw
    u = Rw @ [0, 1.0, 0]
    e = rim[np.abs(rim[:, 0]) < 0.02]
    e = e[(e @ u) > (e @ u).max() - 0.035]
    cc = e.mean(0) + sw
    A(rbox(cc, [0.013, (e @ u).max() - (e @ u).mean() + 0.0015, np.ptp(e @ axis) / 2 + 0.0015], 0.012, Rw), RED, LEATHER, "GT_SteeringWheel")
    hub = rim[(np.hypot(rim[:, 0], rim @ u) < 0.03)]
    if len(hub):
        d = (hub @ axis).min()
        A(turn([(0, 0.017), (0.003, 0.017), (0.004, 0.0155), (0.003, 0.014)], sw + axis * (d + 0.001), -axis), CHROME, POLISHED, "GT_SteeringWheel")
        A(turn([(0.0025, 0.014), (0.0035, 0.0005)], sw + axis * (d + 0.001), -axis), RED, GLOSS_BLACK, "GT_SteeringWheel")
    for h in (1, -1):                                        # lẫy số
        C(rbox(sw + axis * 0.045 + Rw @ [h * 0.105, 0.030, 0], [0.022, 0.046, 0.003], 0.0028, Rw @ rot(0, 0, h * 10)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--coupe", required=True)
    ap.add_argument("--gltfpack", default="npx gltfpack")
    a = ap.parse_args()
    if hashlib.sha256(Path(a.coupe).read_bytes()).hexdigest() != SHA256:
        sys.exit("sha256 của tệp gốc không khớp")
    car, origins, sc, tex = build(a.coupe)
    for ps in car.groups.values():
        for p in ps:
            p["uv1"] = None
    allp = {k: merge(v) for k, v in car.groups.items()}
    empty = [k for k, p in allp.items() if not len(p["i"])]
    if empty:
        sys.exit(f"nhóm rỗng: {empty}")
    dims = measure(allp, origins, sc, EYE)
    dims["roof"] = [[0.62, 0.870], [0.12, 0.942], [-1.02, 0.942], [-1.24, 1.20]]   # nóc và trụ kính sơn đen bóng
    with tempfile.TemporaryDirectory(prefix="gtv8_") as tmp:
        raw = Path(tmp) / "raw.glb"
        write_glb(raw, allp, origins, dims, tex, "Generic Sport Coupe Car (c) MMC Works (Marcio Meireles), CC BY 4.0; modified", "prepare_gtv8.py")
        subprocess.run([*shlex.split(a.gltfpack), "-i", str(raw), "-o", str(OUT), "-noq", "-cc", "-kn", "-km", "-ke", "-kv"], check=True)
    print(f"{OUT.stat().st_size / 1e6:.2f} MB, {sum(len(p['i']) for p in allp.values())} tam giác, {len(allp)} lệnh vẽ")
    print(dims)


if __name__ == "__main__":
    main()
