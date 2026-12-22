#!/usr/bin/env python3
"""Dựng ảnh vật liệu mặt đất rừng đèo Khánh Lê: dựng cảnh 3D nhỏ rồi nhìn thẳng từ trên xuống.

Mỗi lớp là một ô đất lặp khít: từng chiếc lá, cọng cỏ, viên đá, cành cây là một vật thể riêng được
rải lên bản đồ độ cao (z-buffer). Pháp tuyến, che khuất, mặt nạ ẩm đều suy ra từ độ cao đó.

Chạy:  python3 tools/biome/bake_forest_pbr.py [tên_lớp ...] [--preview /tmp/ftex]
Cần numpy, numba, pillow. Hạt giống cố định nên chạy lại cho ra y hệt (cùng phiên bản thư viện).
"""
import argparse
import io
import json
import math
import time
from pathlib import Path

import numpy as np
from numba import njit, prange
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "textures" / "forest"
RES = 1024
SS = 2                      # dựng ở 2048 rồi thu nhỏ để khử răng cưa
N = RES * SS


# ───────────────────────── nhiễu tuần hoàn ─────────────────────────
@njit(cache=False, fastmath=True)
def _hash(ix, iy, seed):
    h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return (h ^ (h >> 16)) & 0xFFFFFFFF


@njit(cache=False, fastmath=True)
def pnoise(x, y, px, py, seed):
    """Gradient noise, chu kỳ (px, py) ô lưới; trả về khoảng -1..1."""
    x0 = math.floor(x); y0 = math.floor(y)
    fx = x - x0; fy = y - y0
    u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    ix = int(x0) % px; iy = int(y0) % py
    jx = (ix + 1) % px; jy = (iy + 1) % py
    a = _hash(ix, iy, seed) * (6.283185307 / 4294967296.0)
    b = _hash(jx, iy, seed) * (6.283185307 / 4294967296.0)
    c = _hash(ix, jy, seed) * (6.283185307 / 4294967296.0)
    d = _hash(jx, jy, seed) * (6.283185307 / 4294967296.0)
    n00 = math.cos(a) * fx + math.sin(a) * fy
    n10 = math.cos(b) * (fx - 1) + math.sin(b) * fy
    n01 = math.cos(c) * fx + math.sin(c) * (fy - 1)
    n11 = math.cos(d) * (fx - 1) + math.sin(d) * (fy - 1)
    nx0 = n00 + u * (n10 - n00)
    nx1 = n01 + u * (n11 - n01)
    return (nx0 + v * (nx1 - nx0)) * 1.41


@njit(cache=False, fastmath=True, parallel=True)
def _fbm(n, px, py, octaves, seed, gain, ridged):
    out = np.zeros((n, n), np.float32)
    for r in prange(n):
        for c in range(n):
            s = 0.0; amp = 1.0; tot = 0.0; fx = px; fy = py
            for o in range(octaves):
                v = pnoise(c * fx / n, r * fy / n, fx, fy, seed + o * 17)
                if ridged:
                    v = 1.0 - 2.0 * abs(v)
                s += v * amp; tot += amp; amp *= gain; fx *= 2; fy *= 2
            out[r, c] = s / tot
    return out


def fbm(px, octaves, seed, py=None, gain=0.55, ridged=False, n=N):
    return _fbm(n, px, py or px, octaves, seed, gain, ridged)


@njit(cache=False, fastmath=True, parallel=True)
def worley(wx, wy, px, py, seed):
    """Worley tuần hoàn tại toạ độ ô (wx, wy đã bóp méo). Trả F1, F2, chỉ số ô, vector tới tâm."""
    n = wx.shape[0]
    f1 = np.zeros((n, n), np.float32); f2 = np.zeros((n, n), np.float32)
    cid = np.zeros((n, n), np.int32)
    dx = np.zeros((n, n), np.float32); dy = np.zeros((n, n), np.float32)
    for r in prange(n):
        for c in range(n):
            x = wx[r, c]; y = wy[r, c]
            ix = int(math.floor(x)); iy = int(math.floor(y))
            b1 = 1e9; b2 = 1e9
            for oy in range(-2, 3):
                for ox in range(-2, 3):
                    gx = (ix + ox) % px; gy = (iy + oy) % py
                    h = _hash(gx, gy, seed); h2 = _hash(gx, gy, seed + 91)
                    cx = ix + ox + (h & 0xFFFF) / 65536.0
                    cy = iy + oy + (h2 & 0xFFFF) / 65536.0
                    d = math.sqrt((x - cx) ** 2 + (y - cy) ** 2)
                    if d < b1:
                        b2 = b1; b1 = d
                        cid[r, c] = gy * px + gx
                        dx[r, c] = x - cx; dy[r, c] = y - cy
                    elif d < b2:
                        b2 = d
            f1[r, c] = b1; f2[r, c] = b2
    return f1, f2, cid, dx, dy


# ───────────────────────── màu ─────────────────────────
def lin(rgb):
    c = np.asarray(rgb, np.float64) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def lum(a):
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)[..., None]
    return a * (1 - t) + b * t


class Scene:
    def __init__(self, meters, seed):
        self.m = meters
        self.ppm = N / meters
        self.rng = np.random.default_rng(seed)
        self.h = np.zeros((N, N), np.float32)          # mét
        self.a = np.zeros((N, N, 3), np.float32)       # albedo tuyến tính
        self.r = np.full((N, N), 0.85, np.float32)     # độ nhám

    def ground(self, height, albedo, rough):
        self.h[:] = height
        self.a[:] = albedo
        self.r[:] = rough

    def sample(self, x, y):
        """Độ cao nền tại các điểm (mét), có cuộn vòng."""
        c = np.floor(x * self.ppm).astype(np.int64) % N
        r = np.floor(y * self.ppm).astype(np.int64) % N
        return self.h[r, c]


# ───────────────────────── raster tam giác (lá, cỏ) ─────────────────────────
@njit(cache=False, fastmath=True)
def raster_leaf(H, A, R, V, nu, nv, col, col2, vein, P):
    """V: (nu, nv, 5) = x, y (pixel), z (mét), s (dọc 0..1), t (ngang -1..1).

    P: [độ nhám, số cặp gân, cao gân (m), lỗ thủng, đốm, hạt giống, sẫm gốc, sáng mép]
    """
    n = H.shape[0]
    rough = P[0]; nveins = P[1]; vh = P[2]; holes = P[3]; spots = P[4]
    seed = int(P[5]); basedk = P[6]; edge = P[7]
    for i in range(nu - 1):
        for j in range(nv - 1):
            for k in range(2):
                if k == 0:
                    i0, j0, i1, j1, i2, j2 = i, j, i + 1, j, i + 1, j + 1
                else:
                    i0, j0, i1, j1, i2, j2 = i, j, i + 1, j + 1, i, j + 1
                x0 = V[i0, j0, 0]; y0 = V[i0, j0, 1]
                x1 = V[i1, j1, 0]; y1 = V[i1, j1, 1]
                x2 = V[i2, j2, 0]; y2 = V[i2, j2, 1]
                area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
                if abs(area) < 1e-6:
                    continue
                inv = 1.0 / area
                for py in range(int(math.floor(min(y0, y1, y2))), int(math.ceil(max(y0, y1, y2))) + 1):
                    for px in range(int(math.floor(min(x0, x1, x2))), int(math.ceil(max(x0, x1, x2))) + 1):
                        cx = px + 0.5; cy = py + 0.5
                        w1 = ((cx - x0) * (y2 - y0) - (x2 - x0) * (cy - y0)) * inv
                        w2 = ((x1 - x0) * (cy - y0) - (cx - x0) * (y1 - y0)) * inv
                        w0 = 1.0 - w1 - w2
                        if w0 < -1e-5 or w1 < -1e-5 or w2 < -1e-5:
                            continue
                        z = w0 * V[i0, j0, 2] + w1 * V[i1, j1, 2] + w2 * V[i2, j2, 2]
                        s = w0 * V[i0, j0, 3] + w1 * V[i1, j1, 3] + w2 * V[i2, j2, 3]
                        t = w0 * V[i0, j0, 4] + w1 * V[i1, j1, 4] + w2 * V[i2, j2, 4]
                        qx = px % n; qy = py % n
                        at = abs(t)
                        mid = max(0.0, 1.0 - at / (0.075 * (1.15 - s) + 0.015))
                        lat = 0.0
                        if nveins > 0:
                            f = (s - at * 0.16 - at * at * 0.07) * nveins
                            d = abs(f - math.floor(f) - 0.5)
                            lat = max(0.0, 1.0 - d / 0.085) * max(0.0, 1.0 - at * 0.85)
                        v = max(mid, lat * 0.7)
                        zz = z + v * vh
                        if zz <= H[qy, qx]:
                            continue
                        n1 = pnoise(s * 4.0 + 0.3, t * 2.0 + 7.1, 64, 64, seed)
                        n2 = pnoise(s * 13.0, t * 6.0 + 3.0, 64, 64, seed + 1)
                        if holes > 0 and n1 * 0.6 + n2 * 0.4 + at * 0.12 > 0.62 - holes * 0.3 and s > 0.05:
                            continue
                        n3 = pnoise(s * 34.0, t * 15.0, 64, 64, seed + 2)
                        m = min(1.0, max(0.0, n1 * 1.3 + 0.45))
                        sp = min(1.0, max(0.0, (pnoise(s * 9.0, t * 4.5, 64, 64, seed + 3) - 0.3) * 5.0)) * spots
                        shade = 1.0 + 0.16 * n2 + 0.13 * n3 - basedk * (1.0 - s) * 0.4 + edge * max(0.0, at - 0.82) * 4.0
                        for q in range(3):
                            cv = col[q] * (1 - m) + col2[q] * m
                            cv = cv * (1 - sp) + cv * 0.35 * sp
                            cv = cv * (1 - v * 0.75) + vein[q] * v * 0.75
                            A[qy, qx, q] = max(0.0, cv * shade)
                        H[qy, qx] = zz + n3 * 0.00025 + n2 * 0.0004
                        R[qy, qx] = min(1.0, max(0.05, rough + 0.12 * n2 + 0.2 * sp + 0.05 * v))


def leaf_shape(s, tip, broad):
    """Nửa bề rộng chuẩn hoá theo chiều dài lá (mũi nhọn kiểu lá rừng nhiệt đới)."""
    w = np.sin(np.pi * np.clip(s, 0, 1) ** broad) ** 0.85
    w *= 1 - tip * smooth(0.72, 0.93, s) * (1 - smooth(0.93, 1.0, s) * 0.3)
    return w


def leaf_mesh(sc, x, y, ang, L, W, z0, slope=(0.0, 0.0), cup=0.0, arch=0.0, twist=0.0,
              wav=0.0, bend=0.0, tip=0.45, broad=0.85, nu=18, nv=7, roll=0.0, edgecurl=0.0):
    """Lưới một chiếc lá cong. x, y, L, W, z0 tính bằng mét; (x, y) là tâm."""
    s = np.linspace(0.004, 0.996, nu)[:, None]
    t = np.linspace(-1, 1, nv)[None, :]
    hw = leaf_shape(s, tip, broad) * W * 0.5
    lx = (s - 0.5) * L + 0 * t
    ly = t * hw + bend * L * np.sin(np.pi * s)
    at = np.abs(t)
    lz = (cup * at ** 1.7 * hw
          + arch * L * (np.sin(np.pi * s) - 0.5)
          + twist * (s - 0.5) * t * hw * 2
          + wav * W * np.sin(s * 17 + t * 2.3 + x * 40) * at ** 2
          + roll * hw * np.maximum(t, 0) ** 3 * 2
          + edgecurl * W * smooth(0.6, 1.0, s) * ((s - 0.6) / 0.4) ** 2 + 0 * t)
    ca, sa = math.cos(ang), math.sin(ang)
    wx = x + ca * lx - sa * ly
    wy = y + sa * lx + ca * ly
    wz = z0 + lz + slope[0] * (wx - x) + slope[1] * (wy - y)
    V = np.empty((nu, nv, 5), np.float64)
    V[..., 0] = wx * sc.ppm
    V[..., 1] = wy * sc.ppm
    V[..., 2] = wz
    V[..., 3] = np.broadcast_to(s, (nu, nv))
    V[..., 4] = np.broadcast_to(t, (nu, nv))
    return V


def draw_leaf(sc, V, col, col2, vein, rough, nveins=9.0, vh=0.0006, holes=0.0, spots=0.0,
              basedk=0.2, edge=0.0):
    P = np.array([rough, nveins, vh, holes, spots, float(sc.rng.integers(1, 100000)), basedk, edge])
    raster_leaf(sc.h, sc.a, sc.r, V, V.shape[0], V.shape[1],
                np.asarray(col, np.float64), np.asarray(col2, np.float64), np.asarray(vein, np.float64), P)


def rest_on(sc, x, y, ang, L, q=0.8):
    """Mặt phẳng đỡ dưới một vật dài: độ cao và độ dốc theo nền hiện có."""
    ca, sa = math.cos(ang), math.sin(ang)
    off = np.linspace(-0.42, 0.42, 7) * L
    along = sc.sample(x + ca * off, y + sa * off)
    side = sc.sample(x - sa * off * 0.4, y + ca * off * 0.4)
    k = float(np.clip(np.dot(along - along.mean(), off) / np.dot(off, off), -0.35, 0.35))
    z = float(np.quantile(np.concatenate([along, side]), q))
    return z, (k * ca, k * sa)


# ───────────────────────── cành, rễ, đá ─────────────────────────
@njit(cache=False, fastmath=True)
def tube(H, A, R, x0, y0, z0, r0, x1, y1, z1, r1, col, rough, ppm, seed):
    """Đoạn hình trụ thon (toạ độ pixel, z và bán kính theo mét)."""
    n = H.shape[0]
    rm = max(r0, r1) * ppm + 1
    dx = x1 - x0; dy = y1 - y0
    L2 = dx * dx + dy * dy + 1e-9
    ln = math.sqrt(L2)
    for py in range(int(min(y0, y1) - rm), int(max(y0, y1) + rm) + 1):
        for px in range(int(min(x0, x1) - rm), int(max(x0, x1) + rm) + 1):
            t = ((px + 0.5 - x0) * dx + (py + 0.5 - y0) * dy) / L2
            t = min(1.0, max(0.0, t))
            ex = px + 0.5 - x0 - t * dx; ey = py + 0.5 - y0 - t * dy
            d = math.sqrt(ex * ex + ey * ey) / ppm
            r = r0 + (r1 - r0) * t
            if d >= r:
                continue
            z = z0 + (z1 - z0) * t + math.sqrt(r * r - d * d)
            qx = px % n; qy = py % n
            if z <= H[qy, qx]:
                continue
            side = (ex * dy - ey * dx) / ln / ppm / r
            bark = pnoise(t * ln / 26.0 + seed % 13, side * 3.0, 64, 64, seed)
            fine = pnoise(px / 3.0, py / 3.0, 4096, 4096, seed + 5)
            sh = 1.0 + 0.35 * bark + 0.2 * fine
            H[qy, qx] = z + 0.0004 * bark + 0.0002 * fine
            for q in range(3):
                A[qy, qx, q] = col[q] * sh
            R[qy, qx] = rough + 0.1 * fine


def twig(sc, x, y, ang, length, rad, col, rough=0.75, wiggle=0.35, z=None, sink=0.3, branches=0, taper=0.5):
    """Cành/rễ gấp khúc, bám theo nền."""
    seg = max(3, int(length / 0.018))
    step = length / seg
    pts = []
    a = ang
    for i in range(seg + 1):
        pts.append((x, y))
        a += sc.rng.normal(0, wiggle) * 0.5
        x += math.cos(a) * step
        y += math.sin(a) * step
    pts = np.array(pts)
    zz = sc.sample(pts[:, 0], pts[:, 1]).astype(np.float64)
    zz = np.convolve(np.pad(zz, 3, mode="edge"), np.ones(7) / 7, mode="valid")
    zz = zz - rad * sink if z is None else zz + z
    seed = int(sc.rng.integers(1, 100000))
    for i in range(seg):
        r0 = rad * (1 - taper * i / seg)
        r1 = rad * (1 - taper * (i + 1) / seg)
        tube(sc.h, sc.a, sc.r, pts[i, 0] * sc.ppm, pts[i, 1] * sc.ppm, zz[i], r0,
             pts[i + 1, 0] * sc.ppm, pts[i + 1, 1] * sc.ppm, zz[i + 1], r1,
             np.asarray(col, np.float64), rough, sc.ppm, seed)
    for _ in range(branches):
        i = int(sc.rng.integers(1, seg))
        twig(sc, pts[i, 0], pts[i, 1], ang + sc.rng.choice([-1, 1]) * sc.rng.uniform(0.5, 1.2),
             length * sc.rng.uniform(0.2, 0.45), rad * 0.55, col, rough, wiggle, z, sink, 0, taper)


@njit(cache=False, fastmath=True)
def stone(H, A, R, cx, cy, zbase, rx, ry, ang, planes, col, col2, rough, ppm, seed, grain, dust, dustcol, bump):
    """Viên đá lồi: đáy elip, mặt trên là giao của các mặt phẳng ngẫu nhiên (planes: a, b, c)."""
    n = H.shape[0]
    ca = math.cos(ang); sa = math.sin(ang)
    ext = max(rx, ry) * ppm * 1.25 + 2
    for py in range(int(cy - ext), int(cy + ext) + 1):
        for px in range(int(cx - ext), int(cx + ext) + 1):
            dx = (px + 0.5 - cx) / ppm; dy = (py + 0.5 - cy) / ppm
            u = (ca * dx + sa * dy) / rx; v = (-sa * dx + ca * dy) / ry
            wob = pnoise(u * 2.1 + seed % 31, v * 2.1, 64, 64, seed)
            fine = pnoise(px / 5.0, py / 5.0, 4096, 4096, seed + 3)
            rr = u * u + v * v
            rr *= (1.0 + 0.35 * wob + 0.08 * fine) ** 2
            if rr >= 1.0:
                continue
            top = math.sqrt(1.0 - rr) * 1.35
            for k in range(planes.shape[0]):
                pl = planes[k, 2] + planes[k, 0] * u + planes[k, 1] * v
                if pl < top:
                    top = pl
            if top <= 0:
                continue
            mid = pnoise(px / 17.0, py / 17.0, 4096, 4096, seed + 4)
            z = zbase + top * min(rx, ry) + bump * (mid * 0.6 + fine * 0.3) * min(rx, ry)
            qx = px % n; qy = py % n
            if z <= H[qy, qx]:
                continue
            speck = pnoise(px / 2.2, py / 2.2, 4096, 4096, seed + 6)
            m = min(1.0, max(0.0, wob * 1.4 + mid + 0.4))
            d = min(1.0, max(0.0, (0.55 - top) * 2.0 + mid * 0.8)) * dust
            sh = 1.0 + grain * speck + 0.12 * fine + 0.1 * mid
            H[qy, qx] = z
            for q in range(3):
                cv = (col[q] * (1 - m) + col2[q] * m) * sh
                A[qy, qx, q] = max(0.0, cv * (1 - d) + dustcol[q] * d * (1 + 0.2 * fine))
            R[qy, qx] = rough + 0.1 * speck + 0.1 * d


def draw_stone(sc, x, y, rad, col, col2, rough=0.75, bury=0.35, flat=1.0, facets=7, grain=0.25,
               dust=0.0, dustcol=(0, 0, 0), bump=0.12, elong=None, ang=None):
    rng = sc.rng
    e = elong if elong is not None else rng.uniform(0.6, 1.0)
    ang = rng.uniform(0, math.tau) if ang is None else ang
    planes = np.empty((facets, 3))
    for k in range(facets):
        if k == 0:
            planes[k] = (rng.normal(0, 0.25) * flat, rng.normal(0, 0.25) * flat, rng.uniform(0.55, 0.9) * flat)
        else:
            a = math.tau * (k + rng.uniform(-0.35, 0.35)) / (facets - 1)
            sl = rng.uniform(0.6, 1.5) * flat
            planes[k] = (-math.cos(a) * sl, -math.sin(a) * sl, sl * rng.uniform(0.75, 1.05))
    base = float(np.quantile(sc.sample(x + rng.uniform(-rad, rad, 9), y + rng.uniform(-rad, rad, 9)), 0.5))
    stone(sc.h, sc.a, sc.r, x * sc.ppm, y * sc.ppm, base - bury * rad * e * 0.6, rad, rad * e, ang, planes,
          np.asarray(col, np.float64), np.asarray(col2, np.float64), rough, sc.ppm,
          int(rng.integers(1, 100000)), grain, dust, np.asarray(dustcol, np.float64), bump)


def jitter(rng, c, v=0.18, hue=0.06):
    return np.asarray(c) * math.exp(rng.normal(0, v)) * (1 + rng.normal(0, hue, 3))


def positions(sc, count):
    """Điểm rải đều kiểu phân tầng (tránh mảng trống, mảng dồn), thứ tự xáo trộn."""
    g = int(math.ceil(math.sqrt(count)))
    ix, iy = np.meshgrid(np.arange(g), np.arange(g))
    p = np.stack([ix.ravel(), iy.ravel()], 1) + sc.rng.uniform(0, 1, (g * g, 2))
    sc.rng.shuffle(p)
    return p[:count] / g * sc.m


# ───────────────────────── lá rụng dùng chung ─────────────────────────
DEAD = [  # (màu sRGB, tỉ lệ)
    ((84, 62, 46), 0.24), ((66, 49, 37), 0.23), ((47, 37, 30), 0.15), ((100, 76, 55), 0.15),
    ((108, 94, 76), 0.03), ((90, 58, 40), 0.07), ((80, 74, 44), 0.05), ((54, 66, 34), 0.03),
]


def dead_leaf(sc, x, y, scale=1.0, sizes=(0.045, 0.14), dim=1.0, holes=0.3, lift=0.0008):
    rng = sc.rng
    p = np.array([w for _, w in DEAD])
    k = int(rng.choice(len(DEAD), p=p / p.sum()))
    base = lin(DEAD[k][0])
    col = jitter(rng, base, 0.14, 0.04) * dim
    other = lin(DEAD[int(rng.choice(len(DEAD), p=p / p.sum()))][0])
    col2 = (col * 0.55 + other * 0.45 * dim) * rng.uniform(0.75, 1.25)
    vein = col * rng.uniform(1.2, 1.65) + 0.003
    L = float(np.clip(rng.lognormal(math.log((sizes[0] * sizes[1]) ** 0.5), 0.27), *sizes)) * scale
    W = L * rng.uniform(0.32, 0.58)
    ang = rng.uniform(0, math.tau)
    z, slope = rest_on(sc, x, y, ang, L, q=0.72)
    tl = (rng.normal(0, 0.07), rng.normal(0, 0.07))
    curl = rng.random()
    V = leaf_mesh(sc, x, y, ang, L, W, z + lift + rng.uniform(0, 0.0015),
                  slope=(slope[0] + tl[0], slope[1] + tl[1]),
                  cup=rng.normal(0.12, 0.22) if curl < 0.85 else rng.uniform(0.5, 0.9),
                  arch=rng.normal(0.01, 0.035), twist=rng.normal(0, 0.25), wav=abs(rng.normal(0, 0.025)),
                  bend=rng.normal(0, 0.05), tip=rng.uniform(0.2, 0.65), broad=rng.uniform(0.75, 1.05),
                  roll=rng.uniform(0.4, 1.0) if rng.random() < 0.14 else 0.0,
                  edgecurl=rng.uniform(0, 0.12))
    wet = rng.random()
    draw_leaf(sc, V, col, col2, vein, rough=0.45 + 0.35 * wet, nveins=rng.uniform(6, 11),
              vh=rng.uniform(0.0003, 0.001), holes=holes if rng.random() < 0.5 else 0.0,
              spots=rng.uniform(0, 1) if rng.random() < 0.55 else 0.0, edge=rng.uniform(-0.3, 0.2))
    # cuống lá
    if rng.random() < 0.6:
        ca, sa = math.cos(ang), math.sin(ang)
        px, py = x - ca * L * 0.49, y - sa * L * 0.49
        zz = float(V[0, V.shape[1] // 2, 2])
        ln = L * rng.uniform(0.07, 0.2)
        r = 0.0008 + L * 0.006
        tube(sc.h, sc.a, sc.r, px * sc.ppm, py * sc.ppm, zz - r, r,
             (px - ca * ln) * sc.ppm, (py - sa * ln + rng.normal(0, ln * 0.3)) * sc.ppm, zz - r * 1.5, r * 0.8,
             col * 1.15, 0.7, sc.ppm, 7)


# ───────────────────────── 0. thảm lá mục ─────────────────────────
def layer_litter(sc):
    rng = sc.rng
    n1 = fbm(7, 6, 11); n2 = fbm(48, 4, 12)
    soil = mix(np.float32(lin((34, 25, 18))), np.float32(lin((62, 44, 30))), smooth(-0.3, 0.5, n2))
    sc.ground(n1 * 0.018 + n2 * 0.004, soil * (1 + 0.4 * fbm(256, 2, 13))[..., None], 0.7)
    # lớp dưới cùng: mùn vụn lá
    for x, y in positions(sc, 5200):
        dead_leaf(sc, x, y, scale=0.42, dim=0.6, holes=0.8, lift=0.0003)
    for x, y in positions(sc, 500):
        twig(sc, x, y, rng.uniform(0, math.tau), rng.uniform(0.02, 0.1), rng.uniform(0.0008, 0.002),
             jitter(rng, lin((60, 43, 30)), 0.3))
    for x, y in positions(sc, 1300):
        dead_leaf(sc, x, y, dim=0.72, holes=0.6, lift=0.0004)
    for x, y in positions(sc, 160):
        twig(sc, x, y, rng.uniform(0, math.tau), rng.uniform(0.06, 0.25), rng.uniform(0.0015, 0.004),
             jitter(rng, lin((74, 56, 41)), 0.25), branches=int(rng.integers(0, 3)))
    for x, y in positions(sc, 1150):
        dead_leaf(sc, x, y, holes=0.3)
    # vụn, que, hạt rơi trên mặt
    for x, y in positions(sc, 1100):
        dead_leaf(sc, x, y, scale=0.22, holes=0.5, lift=0.0002)
    for x, y in positions(sc, 55):
        twig(sc, x, y, rng.uniform(0, math.tau), rng.uniform(0.1, 0.34), rng.uniform(0.0018, 0.0045),
             jitter(rng, lin((96, 76, 58)), 0.3), branches=int(rng.integers(0, 3)), sink=-0.2)
    for x, y in positions(sc, 120):
        draw_stone(sc, x, y, rng.uniform(0.003, 0.008), jitter(rng, lin((80, 56, 34)), 0.3),
                   lin((40, 28, 20)), rough=0.5, bury=0.1, facets=5, grain=0.1)
    # vài cụm rêu non
    for x, y in positions(sc, 26):
        moss_clump(sc, x, y, rng.uniform(0.012, 0.04), lin((52, 72, 24)))
    for x, y in positions(sc, 55):
        dead_leaf(sc, x, y, scale=0.9, holes=0.2)


def moss_clump(sc, x, y, rad, col, count=None):
    rng = sc.rng
    count = count or int(rad * rad * 9e4) + 20
    for _ in range(count):
        a = rng.uniform(0, math.tau); d = rad * abs(rng.normal(0, 0.55))
        px, py = x + math.cos(a) * d, y + math.sin(a) * d
        b = rng.uniform(0, math.tau); l = rng.uniform(0.002, 0.006)
        z = float(sc.sample(np.array([px]), np.array([py]))[0])
        c = jitter(rng, col, 0.25, 0.08)
        tube(sc.h, sc.a, sc.r, px * sc.ppm, py * sc.ppm, z - 0.0008, 0.0012,
             (px + math.cos(b) * l) * sc.ppm, (py + math.sin(b) * l) * sc.ppm, z + 0.0006, 0.0006,
             c, 0.9, sc.ppm, 3)


# ───────────────────────── 1. đất đỏ taluy ─────────────────────────
@njit(cache=False, fastmath=True)
def erode(h, drops, seed, gravity):
    """Xói mòn giọt nước trên bản đồ cuộn vòng; gravity = độ dốc chung xuống phía dưới ảnh."""
    np.random.seed(seed)
    n = h.shape[0]
    flow = np.zeros((n, n), np.float32)
    for d in range(drops):
        x = np.random.random() * n; y = np.random.random() * n
        dx = 0.0; dy = 0.0; vel = 1.0; water = 1.0; sed = 0.0
        for step in range(110):
            ix = int(x); iy = int(y); fx = x - ix; fy = y - iy
            jx = (ix + 1) % n; jy = (iy + 1) % n
            a = h[iy, ix]; b = h[iy, jx]; c = h[jy, ix]; e = h[jy, jx]
            gx = (b - a) * (1 - fy) + (e - c) * fy
            gy = (c - a) * (1 - fx) + (e - b) * fx - gravity
            old = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + e * fx * fy
            dx = dx * 0.25 - gx * 0.75; dy = dy * 0.25 - gy * 0.75
            L = math.sqrt(dx * dx + dy * dy)
            if L < 1e-7:
                break
            dx /= L; dy /= L
            x = (x + dx) % n; y = (y + dy) % n
            if x >= n:
                x = 0.0
            if y >= n:
                y = 0.0
            kx = int(x); ky = int(y); gx2 = x - kx; gy2 = y - ky
            lx = (kx + 1) % n; ly = (ky + 1) % n
            new = (h[ky, kx] * (1 - gx2) * (1 - gy2) + h[ky, lx] * gx2 * (1 - gy2)
                   + h[ly, kx] * (1 - gx2) * gy2 + h[ly, lx] * gx2 * gy2)
            dh = new - old - gravity * dy
            cap = max(-dh, 0.02) * vel * water * 4.0
            if sed > cap or dh > 0:
                amt = min(dh, sed) if dh > 0 else (sed - cap) * 0.25
                sed -= amt
            else:
                amt = -min((cap - sed) * 0.22, -dh)
                sed -= amt
            h[iy, ix] += amt * (1 - fx) * (1 - fy); h[iy, jx] += amt * fx * (1 - fy)
            h[jy, ix] += amt * (1 - fx) * fy; h[jy, jx] += amt * fx * fy
            flow[iy, ix] += water
            vel = math.sqrt(max(0.0, vel * vel - dh * 1.5))
            water *= 0.985
    return flow


def upsample(a):
    big = np.asarray(Image.fromarray(np.tile(a.astype(np.float32), (3, 3)), mode="F").resize(
        (N * 3, N * 3), Image.BICUBIC), np.float32)
    return big[N:2 * N, N:2 * N].copy()


def blur(a, sigma):
    """Làm mờ Gauss cuộn vòng (FFT)."""
    n = a.shape[0]
    fy = np.fft.fftfreq(n)[:, None]; fx = np.fft.rfftfreq(n)[None, :]
    k = np.exp(-2 * (math.pi * sigma) ** 2 * (fx * fx + fy * fy))
    return np.fft.irfft2(np.fft.rfft2(a) * k, s=a.shape).astype(np.float32)


def layer_soil(sc):
    rng = sc.rng
    px_m = sc.m / RES
    base = (fbm(4, 7, 21, n=RES) * 0.05 + fbm(11, 5, 22, n=RES, ridged=True) * 0.014) / px_m
    h = base.astype(np.float64)
    flow = erode(h, 90000, 5, 0.55)
    h = blur(h.astype(np.float32), 0.8) * px_m
    h = h - blur(h, 220.0) * 0.6
    height = upsample(h)
    flow = upsample(blur(np.log1p(flow), 2.6))
    rill = smooth(np.quantile(flow, 0.72), np.quantile(flow, 0.985), flow)
    gx, _ = warp(1, 1, 33, 0.035, 6, wf=(6, 6))       # vài rãnh lớn chảy xuôi taluy
    gn = fbm(7, 4, 34, py=2)[np.arange(N)[:, None], ((gx % 1.0) * N).astype(np.int64) % N]
    gully = (1 - smooth(0.0, 0.11, np.abs(gn))) * smooth(-0.1, 0.25, fbm(3, 3, 35))
    height = (height - gully * 0.018).astype(np.float32)
    rill = np.clip(rill + gully * 0.6, 0, 1).astype(np.float32)
    n1 = fbm(5, 5, 23); n2 = fbm(22, 5, 24); n3 = fbm(160, 3, 25); n4 = fbm(420, 2, 26)
    col = mix(np.float32(lin((126, 76, 52))), np.float32(lin((103, 70, 50))), smooth(-0.25, 0.35, n1))
    col = mix(col, np.float32(lin((142, 100, 68))), smooth(0.05, 0.55, n2) * 0.8)
    col = mix(col, np.float32(lin((72, 49, 37))), smooth(0.0, 0.4, -n2 + n1 * 0.5) * 0.9)
    col = mix(col, np.float32(lin((140, 104, 76))), rill * 0.3)         # lòng rãnh: cát mịn lắng
    col *= (1 + 0.28 * n3 + 0.22 * n4)[..., None]
    w1, w2, cid, _, _ = worley(*warp(150, 150, 27, 0.35), 150, 150, 28)
    crumbs = np.sqrt(np.clip(1 - (w1 / 0.75) ** 2, 0, 1)).astype(np.float32)
    height = height - rill * 0.006 + n3 * 0.0022 + n4 * 0.0008 + crumbs * 0.0028 * smooth(-0.3, 0.3, n2) * (1 - rill)
    sc.ground(height, col, 0.82)
    sc.r[:] = 0.84 - 0.28 * rill + 0.08 * n2
    red = lin((122, 74, 50)); dk = lin((88, 58, 42))
    for x, y in positions(sc, 3600):        # cục đất
        r = min(0.038, 0.0045 * (1 + rng.pareto(2.1)))
        draw_stone(sc, x, y, r, jitter(rng, red, 0.16), jitter(rng, dk, 0.16), rough=0.86, bury=0.5,
                   flat=0.9, facets=8, grain=0.35, bump=0.35)
    for x, y in positions(sc, 800):         # sỏi, mảnh đá phong hoá
        r = min(0.05, 0.0055 * (1 + rng.pareto(2.0)))
        c = lin([(146, 116, 92), (112, 92, 76), (162, 128, 94), (90, 68, 54)][rng.integers(4)])
        draw_stone(sc, x, y, r, jitter(rng, c), jitter(rng, c * 0.65), rough=0.7, bury=0.4, facets=8,
                   dust=0.95, dustcol=red * 1.05)
    for x, y in positions(sc, 120):         # rễ con
        twig(sc, x, y, rng.uniform(0, math.tau), rng.uniform(0.07, 0.34), rng.uniform(0.0009, 0.0034),
             jitter(rng, lin([(112, 88, 66), (66, 46, 34), (140, 116, 90)][rng.integers(3)]), 0.15),
             wiggle=0.55, branches=int(rng.integers(0, 4)), sink=0.6, taper=0.75)
    for x, y in positions(sc, 220):
        dead_leaf(sc, x, y, scale=0.38, holes=0.6, lift=0.0001)
    for x, y in positions(sc, 9):
        moss_clump(sc, x, y, rng.uniform(0.015, 0.04), lin((62, 74, 30)))


def warp(px, py, seed, amt, octaves=4, wf=None):
    """Toạ độ ô (px × py trên cả ảnh) đã bóp méo bằng nhiễu tuần hoàn."""
    wfx, wfy = wf or (max(2, px), max(2, py))
    xs = (np.arange(N, dtype=np.float32) / N)
    wx = xs[None, :] * px + fbm(wfx, octaves, seed + 100, py=wfy) * amt
    wy = xs[:, None] * py + fbm(wfx, octaves, seed + 200, py=wfy) * amt
    return wx.astype(np.float32), wy.astype(np.float32)


# ───────────────────────── 2. vách đá ─────────────────────────
def blocks(sc, px, py, seed, amp, tilt, crack_w, crack_d, wamt, shear=0):
    """Khối nứt: mỗi ô là một mặt nghiêng riêng, giữa các ô là khe nứt."""
    wx, wy = warp(px, py, seed, wamt, 5, wf=(px * 2, py * 2))
    if shear:       # hệ khe nứt xiên; shear nguyên lần py/px để vẫn lặp khít
        wy = wy + (np.arange(N, dtype=np.float32) / N)[None, :] * shear
    f1, f2, cid, dx, dy = worley(wx, wy, px, py, seed)
    rng = np.random.default_rng(seed)
    tab = rng.uniform(-1, 1, (px * py, 3)).astype(np.float32)
    t = tab[cid]
    face = t[..., 0] * amp + (dx * t[..., 1] + dy * t[..., 2]) * tilt
    edge = f2 - f1
    open_ = smooth(-0.25, 0.3, fbm(px * 2, 3, seed + 7))
    crack = (1 - smooth(0.0, crack_w, edge)) * open_
    return face, crack, edge, t


def layer_rock(sc):
    rng = sc.rng
    f_a, c_a, e_a, t_a = blocks(sc, 4, 4, 31, 0.10, 0.17, 0.10, 0.07, 0.5)
    f_b, c_b, e_b, t_b = blocks(sc, 9, 12, 32, 0.032, 0.065, 0.08, 0.02, 0.55, shear=12)
    f_c, c_c, e_c, _ = blocks(sc, 26, 31, 33, 0.008, 0.017, 0.09, 0.006, 0.55)
    rid = fbm(6, 8, 34, ridged=True, gain=0.56)
    n1 = fbm(3, 6, 35); n2 = fbm(17, 6, 36); n3 = fbm(90, 4, 37); n4 = fbm(380, 2, 38)
    f_a = blur(f_a, 3.0); f_b = blur(f_b, 2.0); f_c = blur(f_c, 1.2)
    sel = smooth(-0.2, 0.25, fbm(7, 4, 39))
    height = (f_a + f_b * (0.35 + 0.65 * sel) + f_c * sel + rid * 0.04 + n2 * 0.012 + n3 * 0.0045 + n4 * 0.0012
              - c_a * 0.075 - c_b * 0.022 * (0.3 + sel) - c_c * 0.006 * sel)
    height = height.astype(np.float32)

    col = mix(np.float32(lin((118, 104, 89))), np.float32(lin((122, 118, 109))), smooth(-0.2, 0.3, n1))
    col = mix(col, np.float32(lin((124, 94, 68))), smooth(-0.02, 0.35, fbm(5, 6, 40)) * 0.85)   # gỉ sắt, phong hoá
    col = mix(col, np.float32(lin((92, 85, 77))), smooth(0.0, 0.4, fbm(9, 6, 41)) * 0.8)
    col *= (1 + 0.14 * t_a[..., 1] + 0.08 * t_b[..., 2] + 0.22 * n2 + 0.2 * n3)[..., None]
    # hạt granite: thạch anh/feldspar sáng, mica đen
    g1, _, gid, _, _ = worley(*warp(330, 330, 42, 0.5, 2), 330, 330, 43)
    pick = (np.random.default_rng(44).random(330 * 330).astype(np.float32))[gid]
    grain = smooth(0.62, 0.35, g1)
    col = mix(col, np.float32(lin((164, 152, 136))), grain * (pick > 0.90) * 0.55)
    col = mix(col, np.float32(lin((58, 52, 46))), grain * (pick < 0.11) * 0.6)
    col = mix(col, np.float32(lin((70, 58, 46))), np.clip(c_a * 0.9 + c_b * 0.6 + c_c * 0.3 * sel, 0, 1) * 0.75)

    # vệt nước đen chảy dọc
    xs = np.arange(N, dtype=np.float32) / N
    wxs, _ = warp(1, 1, 45, 0.02)                    # vệt uốn nhẹ theo mặt đá
    ix = ((wxs % 1.0) * N).astype(np.int64) % N
    rows = np.arange(N)[:, None]
    s1 = fbm(11, 4, 46, py=2)[rows, ix]; s2 = fbm(38, 4, 47, py=4)[rows, ix]
    s1 = s1 / s1.std(); s2 = s2 / s2.std()
    zone = smooth(-0.9, 1.0, fbm(3, 4, 57, py=2) / 0.18)
    streak = smooth(0.1, 1.8, s1 * 0.75 + s2 * 0.6 + n3 * 0.6) * zone
    col = mix(col, np.float32(lin((36, 33, 29))), streak * 0.85)
    rough = 0.8 - 0.38 * streak + 0.08 * n3
    sc.ground(height, col, rough)

    # địa y: đốm tròn loang, xám xanh nhạt / trắng ngà / cam đất hiếm
    ld1 = fbm(30, 4, 48); ld2 = fbm(130, 3, 49)
    w1, _, lid, _, _ = worley(*warp(24, 24, 50, 0.55, 5), 24, 24, 51)
    tab = np.random.default_rng(52).random((24 * 24, 3)).astype(np.float32)[lid]
    spot = smooth(0.0, 0.08, tab[..., 0] * 0.55 - w1 + ld1 * 0.35 + ld2 * 0.18) * (tab[..., 1] > 0.6)
    spot = spot * smooth(-0.45, 0.1, ld2) * (1 - c_a)
    lcol = np.where((tab[..., 2] < 0.55)[..., None], np.float32(lin((124, 134, 110))),
                    np.where((tab[..., 2] < 0.93)[..., None], np.float32(lin((160, 156, 142))),
                             np.float32(lin((150, 114, 66)))))
    sc.a[:] = mix(sc.a, lcol * (1 + 0.45 * ld2)[..., None], spot * 0.55 * (1 - 0.8 * streak))
    sc.h += (spot * (0.0012 + ld2 * 0.001)).astype(np.float32)
    sc.r += (spot * 0.1).astype(np.float32)

    # rêu: mọc ở khe, gờ trên của khối và mảng ẩm
    hb = blur(sc.h, 26.0)
    cav = smooth(0.002, 0.03, hb - sc.h)
    ledge = smooth(0.0008, 0.008, np.roll(hb, -20, 0) - np.roll(hb, 20, 0))
    wet = fbm(9, 5, 53)
    moss = smooth(0.3, 0.56, wet * 1.1 + cav * 0.45 + ledge * 0.25 + n2 * 0.55 + n3 * 0.3 - 0.08)
    m1, _, mid_, _, _ = worley(*warp(210, 210, 54, 0.6, 2), 210, 210, 55)
    cush = np.sqrt(np.clip(1 - (m1 / 0.85) ** 2, 0, 1))
    mt = np.random.default_rng(56).random(210 * 210).astype(np.float32)[mid_]
    mcol = mix(np.float32(lin((24, 34, 16))), np.float32(lin((48, 62, 26))), smooth(-0.2, 0.4, n2 + (mt - 0.5) * 0.7))
    mcol = mcol * (0.6 + 0.6 * cush + 0.25 * n4)[..., None]
    sc.a[:] = mix(sc.a, mcol, moss * 0.95)
    sc.h += (moss * (0.004 + 0.006 * cush + 0.002 * n4)).astype(np.float32)
    sc.r[:] = sc.r * (1 - moss) + 0.92 * moss
    for x, y in positions(sc, 500):          # mảnh vụn bám trên gờ
        xx, yy = np.array([x]), np.array([y])
        r_, c_ = int(y * sc.ppm) % N, int(x * sc.ppm) % N
        if ledge[r_, c_] > 0.5:
            draw_stone(sc, x, y, rng.uniform(0.006, 0.022), jitter(rng, lin((120, 108, 94))),
                       lin((80, 70, 60)), bury=0.45, facets=7)
    for x, y in positions(sc, 420):          # vài cây nhỏ, lá bám trong khe
        r_, c_ = int(y * sc.ppm) % N, int(x * sc.ppm) % N
        if cav[r_, c_] > 0.35 and moss[r_, c_] > 0.5:
            for k in range(int(rng.integers(5, 14))):
                a = rng.uniform(0, math.tau); L = rng.uniform(0.022, 0.055)
                cx, cy = x + math.cos(a) * L * 0.5, y + math.sin(a) * L * 0.5
                z = float(sc.sample(np.array([x]), np.array([y]))[0]) + rng.uniform(0.006, 0.02)
                c = jitter(rng, lin((48, 70, 28)), 0.2)
                V = leaf_mesh(sc, cx, cy, a, L, L * 0.45, z, cup=0.2, arch=0.12, nu=10, nv=5)
                draw_leaf(sc, V, c, c * 1.3, c * 1.6, 0.6, nveins=5, vh=0.0004)


# ───────────────────────── 3. cỏ ─────────────────────────
GRASS_COLS = [(82, 92, 40), (100, 108, 48), (66, 78, 36), (116, 116, 56), (90, 100, 54), (56, 70, 34)]


def blade(sc, x, y, z0, ang, length, width, height, col, curve, dry=False):
    rng = sc.rng
    nu = 12
    s = np.linspace(0, 1, nu)
    a = ang + curve * s
    step = length / (nu - 1)
    reach = math.sqrt(max(0.05, 1 - min(0.9, height / length) ** 2))
    cx = x + np.concatenate([[0], np.cumsum(np.cos(a[1:]) * step * reach)])
    cy = y + np.concatenate([[0], np.cumsum(np.sin(a[1:]) * step * reach)])
    cz = z0 + height * np.sin(s * math.pi * rng.uniform(0.55, 0.85))
    hw = width * 0.5 * np.clip((1 - s) * 2.6, 0.06, 1) * (0.7 + 0.3 * np.sin(s * 3))
    t = np.linspace(-1, 1, 3)
    V = np.empty((nu, 3, 5))
    V[..., 0] = (cx[:, None] - np.sin(a)[:, None] * hw[:, None] * t[None, :]) * sc.ppm
    V[..., 1] = (cy[:, None] + np.cos(a)[:, None] * hw[:, None] * t[None, :]) * sc.ppm
    V[..., 2] = cz[:, None] + np.abs(t)[None, :] * hw[:, None] * 0.6
    V[..., 3] = s[:, None]
    V[..., 4] = t[None, :]
    draw_leaf(sc, V, col * 0.85, col * 1.18, col * (1.5 if not dry else 1.2), 0.62 if not dry else 0.8,
              nveins=0, vh=0.0003, spots=0.5 if rng.random() < 0.25 else 0.0, basedk=0.8)


def tuft(sc, x, y, size):
    rng = sc.rng
    base = lin(GRASS_COLS[rng.integers(len(GRASS_COLS))])
    z = float(sc.sample(np.array([x]), np.array([y]))[0])
    kind = rng.random()
    width = rng.uniform(0.0035, 0.006) if kind < 0.7 else rng.uniform(0.007, 0.012)
    for _ in range(int(rng.integers(14, 36))):
        dry = rng.random() < 0.09
        col = jitter(rng, lin((150, 128, 78)) if dry else base, 0.15, 0.05)
        L = size * rng.uniform(0.45, 1.25)
        blade(sc, x + rng.normal(0, 0.008), y + rng.normal(0, 0.008), z - 0.004, rng.uniform(0, math.tau), L,
              width * rng.uniform(0.7, 1.2), L * rng.uniform(0.15, 0.6), col, rng.normal(0, 1.0), dry)


def rosette(sc, x, y):
    rng = sc.rng
    base = lin([(76, 94, 38), (98, 114, 50), (58, 76, 38), (90, 90, 44)][rng.integers(4)])
    z = float(sc.sample(np.array([x]), np.array([y]))[0])
    L = rng.uniform(0.016, 0.055)
    wr = rng.uniform(0.5, 0.8)
    k = int(rng.integers(4, 10))
    a0 = rng.uniform(0, math.tau)
    for i in range(k):
        a = a0 + i * math.tau / k + rng.normal(0, 0.3)
        ll = L * rng.uniform(0.65, 1.15)
        c = jitter(rng, base, 0.12, 0.04)
        V = leaf_mesh(sc, x + math.cos(a) * ll * 0.55, y + math.sin(a) * ll * 0.55, a, ll, ll * wr,
                      z + rng.uniform(0.002, 0.012), cup=rng.uniform(0.1, 0.45), arch=rng.uniform(0, 0.18),
                      tip=0.15, broad=0.95, nu=11, nv=7)
        draw_leaf(sc, V, c, c * 1.25, c * 1.7, 0.55, nveins=5, vh=0.0004, holes=0.1)


def fern(sc, x, y):
    rng = sc.rng
    base = lin([(72, 90, 38), (92, 106, 44), (60, 78, 36)][rng.integers(3)])
    z = float(sc.sample(np.array([x]), np.array([y]))[0])
    for _ in range(int(rng.integers(2, 8))):
        a = rng.uniform(0, math.tau)
        length = rng.uniform(0.06, 0.21)
        curve = rng.normal(0, 0.9)
        px, py = x, y
        seg = int(length / 0.009)
        for i in range(seg):
            s = i / seg
            aa = a + curve * s
            nx, ny = px + math.cos(aa) * length / seg, py + math.sin(aa) * length / seg
            zz = z + 0.012 + length * 0.22 * math.sin(s * 2.4)
            tube(sc.h, sc.a, sc.r, px * sc.ppm, py * sc.ppm, zz, 0.0013 * (1 - s * 0.6),
                 nx * sc.ppm, ny * sc.ppm, zz, 0.0012 * (1 - s * 0.6), base * 1.2, 0.6, sc.ppm, 9)
            L = length * 0.19 * math.sin(math.pi * (0.12 + 0.85 * s)) + 0.004
            for side in (-1, 1):
                pa = aa + side * 1.15
                V = leaf_mesh(sc, px + math.cos(pa) * L * 0.5, py + math.sin(pa) * L * 0.5, pa, L, 0.0085,
                              zz, cup=0.2, arch=-0.08, tip=0.1, broad=0.7, nu=8, nv=4)
                c = base * rng.uniform(0.9, 1.15)
                draw_leaf(sc, V, c, c * 1.2, c * 1.5, 0.6, nveins=4, vh=0.0002)
            px, py = nx, ny


def layer_grass(sc):
    rng = sc.rng
    n1 = fbm(6, 6, 61); n2 = fbm(40, 4, 62)
    col = mix(np.float32(lin((60, 45, 30))), np.float32(lin((98, 72, 48))), smooth(-0.2, 0.4, n2))
    sc.ground(n1 * 0.014 + n2 * 0.005, col * (1 + 0.35 * fbm(220, 2, 63))[..., None], 0.85)
    for x, y in positions(sc, 1100):
        dead_leaf(sc, x, y, scale=0.45, holes=0.6, dim=0.8, lift=0.0002)
    for x, y in positions(sc, 700):
        draw_stone(sc, x, y, rng.uniform(0.002, 0.009), jitter(rng, lin((110, 90, 70))), lin((70, 55, 42)),
                   bury=0.4)
    dens = fbm(4, 4, 64, n=256)

    def patch(x, y):
        return dens[int(y / sc.m * 256) % 256, int(x / sc.m * 256) % 256]

    for x, y in positions(sc, 650):          # thảm cỏ thấp
        tuft(sc, x, y, rng.uniform(0.025, 0.055))
    for x, y in positions(sc, 1500):
        rosette(sc, x, y)
    for x, y in positions(sc, 520):
        if patch(x, y) > -0.22:
            tuft(sc, x, y, rng.uniform(0.045, 0.11))
    for x, y in positions(sc, 22):
        fern(sc, x, y)
    for x, y in positions(sc, 450):
        rosette(sc, x, y)
    for x, y in positions(sc, 130):
        if patch(x, y) > -0.1:
            tuft(sc, x, y, rng.uniform(0.07, 0.14))
    for x, y in positions(sc, 90):
        dead_leaf(sc, x, y, scale=0.55, holes=0.4, lift=0.0005)


# ───────────────────────── 4. đá dăm lề đường ─────────────────────────
def layer_gravel(sc):
    rng = sc.rng
    n1 = fbm(5, 6, 71); n2 = fbm(26, 5, 72); n3 = fbm(200, 3, 73); n4 = fbm(480, 2, 74)
    dirt = mix(np.float32(lin((98, 75, 55))), np.float32(lin((114, 92, 70))), smooth(-0.2, 0.35, n1))
    dirt = mix(dirt, np.float32(lin((70, 52, 39))), smooth(-0.1, 0.5, n2))
    sc.ground(n1 * 0.008 + n2 * 0.003 + n3 * 0.0015 + n4 * 0.0007, dirt * (1 + 0.35 * n3 + 0.3 * n4)[..., None], 0.9)
    stones = [(128, 117, 102), (108, 98, 87), (142, 122, 96), (84, 77, 69), (130, 98, 70), (156, 143, 122)]
    probs = [0.3, 0.24, 0.18, 0.12, 0.11, 0.05]
    dustc = lin((110, 88, 67))

    def one(x, y, r, bury, dust):
        c = lin(stones[rng.choice(len(stones), p=probs)])
        draw_stone(sc, x, y, r, jitter(rng, c, 0.13, 0.025), jitter(rng, c * 0.72, 0.13, 0.03), rough=0.72,
                   bury=bury, facets=int(rng.integers(6, 11)), grain=0.32, dust=dust, flat=1.15,
                   dustcol=dustc * rng.uniform(0.85, 1.1), bump=0.16)

    for x, y in positions(sc, 6000):
        one(x, y, rng.uniform(0.003, 0.007), 0.3, rng.uniform(0.2, 0.8))
    for x, y in positions(sc, 3800):
        one(x, y, rng.uniform(0.008, 0.019), 0.4, rng.uniform(0.15, 0.75))
    for x, y in positions(sc, 750):
        one(x, y, rng.uniform(0.018, 0.034), 0.45, rng.uniform(0.2, 0.8))
    for x, y in positions(sc, 2600):
        one(x, y, rng.uniform(0.002, 0.008), 0.2, rng.uniform(0.0, 0.5))
    for x, y in positions(sc, 420):
        dead_leaf(sc, x, y, scale=rng.uniform(0.15, 0.4), holes=0.6, lift=0.0002)
    for x, y in positions(sc, 90):
        twig(sc, x, y, rng.uniform(0, math.tau), rng.uniform(0.02, 0.1), rng.uniform(0.0008, 0.0022),
             jitter(rng, lin((112, 88, 62)), 0.25), sink=0.2)
    for x, y in positions(sc, 7):
        dead_leaf(sc, x, y, scale=0.7, holes=0.3)


# ───────────────────────── suy ra bản đồ và xuất ─────────────────────────
@njit(cache=False, fastmath=True, parallel=True)
def horizon_ao(h, px_m, radius_px):
    n = h.shape[0]
    out = np.zeros((n, n), np.float32)
    ndir = 8
    steps = np.array([1.0, 2.0, 3.0, 5.0, 8.0, 12.0, 18.0, 27.0, 40.0, 58.0])
    for r in prange(n):
        for c in range(n):
            h0 = h[r, c] + 0.0002
            occ = 0.0
            for d in range(ndir):
                a = 6.283185307 * (d + 0.5 * ((r + 2 * c) % 4) / 4.0) / ndir
                ca = math.cos(a); sa = math.sin(a)
                best = 0.0
                for s in steps:
                    if s > radius_px:
                        break
                    q = h[(r + int(round(sa * s))) % n, (c + int(round(ca * s))) % n]
                    t = (q - h0) / (s * px_m)
                    if t > 0:
                        sn = t / math.sqrt(1 + t * t) * (1.0 - 0.6 * s / radius_px)
                        best = max(best, sn)
                occ += best
            out[r, c] = 1.0 - occ / ndir
    return out


def down(a):
    if a.ndim == 2:
        return a.reshape(RES, SS, RES, SS).mean((1, 3))
    return a.reshape(RES, SS, RES, SS, a.shape[2]).mean((1, 3))


def normals(h, m):
    px = m / h.shape[0]
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px)
    drow = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    nx, ny = -dx, drow                      # +Y = lên phía trên ảnh (OpenGL)
    # nén độ dốc quá gắt (mép lá, mép đá) để không lấp lánh trong game
    g = np.sqrt(nx * nx + ny * ny)
    k = 1.0 / np.sqrt(1 + (g / 2.2) ** 2)
    nx, ny = nx * k, ny * k
    il = 1 / np.sqrt(nx * nx + ny * ny + 1)
    return np.stack([nx * il, ny * il, il], -1).astype(np.float32)


def save_lossless(img, path, limit, base_steps):
    """WebP không mất dữ liệu. Nhiễu cỡ 1 điểm ảnh tốn dung lượng nhất, nên khi quá giới hạn thì
    làm mượt rất nhẹ và lượng tử thô dần (bước riêng cho từng kênh) tới khi vừa."""
    for sigma, mul in ((0, 1), (0.35, 1), (0.45, 1), (0.55, 1), (0.65, 1), (0.65, 1.5), (0.75, 1.5),
                       (0.85, 2), (1.0, 2), (1.15, 2.5)):
        ch = []
        for i, st in enumerate(base_steps):
            v = img[..., i] if sigma == 0 else blur(img[..., i].astype(np.float32), sigma)
            st = max(1, round(st * mul))
            ch.append(np.clip(np.round(v / st) * st, 0, 255))
        buf = io.BytesIO()
        Image.fromarray(np.stack(ch, -1).astype(np.uint8)).save(buf, "WEBP", lossless=True, quality=90,
                                                                method=6, exact=True)
        if buf.tell() <= limit:
            break
    path.write_bytes(buf.getvalue())
    return f"{sigma}/{mul}"


# cấu hình: mét, độ sáng đích, bán kính AO (m), độ đậm sẫm màu trong khe
LAYERS = [
    ("litter", layer_litter, 2.2, 0.054, 0.05, 101),
    ("soil", layer_soil, 2.5, 0.102, 0.07, 202),
    ("rock", layer_rock, 4.0, 0.178, 0.16, 303),
    ("grass", layer_grass, 2.0, 0.088, 0.05, 404),
    ("gravel", layer_gravel, 1.8, 0.152, 0.04, 505),
]


def bake(name, fn, meters, target, ao_r, seed):
    t0 = time.time()
    sc = Scene(meters, seed)
    fn(sc)
    lo, hi = np.quantile(sc.h, [0.001, 0.999])
    hb = down(np.clip(sc.h, lo - 0.01, hi + 0.01).astype(np.float32))
    nrm = down(normals(sc.h, meters))
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    px = meters / RES
    ao = horizon_ao(hb, px, ao_r / px)
    ao = np.clip(blur(ao, 0.7), 0, 1)
    alb = down(sc.a)
    rough = np.clip(down(sc.r), 0.05, 1)

    # san bớt chênh sáng cỡ lớn để khi lặp ô không lộ hoa văn
    l = lum(alb)
    big = blur(l.astype(np.float32), RES / 9)
    alb = alb * ((big.mean() / np.maximum(big, 1e-4)) ** 0.5)[..., None]
    alb *= (0.86 + 0.14 * ao / max(ao.mean(), 1e-3))[..., None]
    for _ in range(4):
        alb = np.clip(alb * target / lum(np.clip(alb, 0, 0.8)).mean(), 0, 0.8)

    height = np.clip((hb - lo) / (hi - lo), 0, 1)
    hollow = smooth(0.0, 0.45 * np.std(hb) + 1e-4, blur(hb.astype(np.float32), 0.06 / px) - hb)
    low = smooth(0.55, 0.1, height)
    wet = np.clip(0.45 * low + 0.35 * hollow + 0.5 * (1 - ao), 0, 1)

    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray((srgb(alb) * 255 + 0.5).astype(np.uint8)).save(OUT / f"{name}_c.webp", "WEBP", quality=88, method=6)
    nimg = np.stack([(nrm[..., 0] * 0.5 + 0.5) * 255, (nrm[..., 1] * 0.5 + 0.5) * 255,
                     blur(rough.astype(np.float32), 1.5) * 255], -1)
    sn = save_lossless(nimg, OUT / f"{name}_n.webp", 1_100_000, (2, 2, 8))
    himg = np.stack([height * 255, blur(ao.astype(np.float32), 1.5) * 255, blur(wet.astype(np.float32), 3.0) * 255], -1)
    sh = save_lossless(himg, OUT / f"{name}_h.webp", 440_000, (2, 4, 8))
    mean = float(lum(lin(np.asarray(Image.open(OUT / f"{name}_c.webp").convert("RGB"), np.float64))).mean())
    print(f"{name}: sáng tuyến tính {mean:.4f}, cao {hi - lo:.3f} m, lượng tử n={sn} h={sh}, {time.time() - t0:.1f}s",
          flush=True)
    return round(float(hi - lo), 4)


# ───────────────────────── xem thử (đổ sáng nghiêng) ─────────────────────────
def shade(name, tiles, size):
    c = lin(np.asarray(Image.open(OUT / f"{name}_c.webp").convert("RGB"), np.float32)).astype(np.float32)
    nm = np.asarray(Image.open(OUT / f"{name}_n.webp").convert("RGB"), np.float32) / 255
    hm = np.asarray(Image.open(OUT / f"{name}_h.webp").convert("RGB"), np.float32) / 255
    nx = nm[..., 0] * 2 - 1; ny = nm[..., 1] * 2 - 1
    n = np.stack([nx, ny, np.sqrt(np.clip(1 - nx * nx - ny * ny, 0.01, 1))], -1)
    l = np.array([-0.55, 0.6, 0.58], np.float32); l /= np.linalg.norm(l)
    v = np.array([0, 0, 1], np.float32)
    hv = l + v; hv /= np.linalg.norm(hv)
    ndl = np.clip(n @ l, 0, 1); ndh = np.clip(n @ hv, 0, 1); ndv = np.clip(n[..., 2], 0.05, 1)
    r = np.clip(nm[..., 2], 0.08, 1)
    a2 = r ** 4
    D = a2 / (math.pi * (ndh * ndh * (a2 - 1) + 1) ** 2 + 1e-7)
    k = (r + 1) ** 2 / 8
    G = (ndl / (ndl * (1 - k) + k)) * (ndv / (ndv * (1 - k) + k))
    F = 0.04 + 0.96 * (1 - float(hv @ v)) ** 5
    spec = D * G * F / (4 * ndl * ndv + 1e-4)
    ao = hm[..., 1]
    sun = np.array([1.0, 0.93, 0.82], np.float32) * 4.2
    sky = np.array([0.55, 0.68, 0.9], np.float32) * 1.1
    out = (c / math.pi + spec[..., None]) * sun * (ndl * (0.55 + 0.45 * ao))[..., None] + c * sky * (ao * (0.6 + 0.4 * n[..., 2]))[..., None]
    out = out * 1.05
    out = (out * (2.51 * out + 0.03)) / (out * (2.43 * out + 0.59) + 0.14)     # ACES gọn
    img = Image.fromarray((srgb(out) * 255 + 0.5).astype(np.uint8))
    if tiles > 1:
        big = Image.new("RGB", (RES * tiles, RES * tiles))
        for i in range(tiles):
            for j in range(tiles):
                big.paste(img, (i * RES, j * RES))
        img = big
    return img.resize((size, size), Image.LANCZOS)


def preview(name, folder):
    folder.mkdir(parents=True, exist_ok=True)
    shade(name, 1, 1024).save(folder / f"{name}_1o.jpg", quality=92)
    shade(name, 3, 1536).save(folder / f"{name}_3x3.jpg", quality=92)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("layers", nargs="*")
    ap.add_argument("--preview", type=Path, help="thư mục lưu ảnh xem thử có chiếu sáng")
    args = ap.parse_args()
    info_path = OUT / "info.json"
    old = {}
    if info_path.exists():
        old = {l["name"]: l for l in json.loads(info_path.read_text())["layers"]}
    for name, fn, meters, target, ao_r, seed in LAYERS:
        if args.layers and name not in args.layers:
            continue
        hm = bake(name, fn, meters, target, ao_r, seed)
        old[name] = {"name": name, "meters": meters, "heightMeters": hm}
        if args.preview:
            preview(name, args.preview)
    OUT.mkdir(parents=True, exist_ok=True)
    info_path.write_text(json.dumps({"layers": [old[l[0]] for l in LAYERS if l[0] in old]}, indent=2) + "\n")


if __name__ == "__main__":
    main()
