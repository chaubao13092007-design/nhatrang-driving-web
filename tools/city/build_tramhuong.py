"""Build a museum-grade, real-world-accurate 1:1 Tháp Trầm Hương (post-2023 renovation) GLB in Blender 5.3.

Coordinate mapping:
  - Blender Z-up -> glTF/Three.js Y-up (`export_yup=True`: (bx, by, bz) -> (bx, bz, -by)).
  - Exported directly in 1:1 real meters (scale = 1.0, plinth base seated dead flat at y = 0.0).
  - 5-fold radial symmetry aligned to OSM way 232454020 (nt_city.json `tram_huong`):
    Three.js wing peak offset = +26° (every 72°).
  - Total height ~28.6 m, footprint diameter ~24.8 m (matches @dinhlove79 & @nhadatkhanhhoa aerial photos).

Named meshes consumed by `src/landmark_tramhuong.js`:
  - TT_Plinth         : stepped 5-lobe star granite plinth + 5 wide entrance step aprons
  - TT_Petals         : 5 sculptural double-curved thick white lotus-sail petals tapering to pointed tips
  - TT_PetalGoldTrim  : flush warm champagne-gold reveal strip embedded along the inner petal bevels
  - TT_GlassCore      : 5 recessed deep cobalt-blue glazed bays + clean drum roof cap (UV-mapped!)
  - TT_Mullions       : crisp 3D horizontal white-silver floor slabs (5 floors) + sparse slim vertical mullions + canopies
  - TT_Waves          : 5 lush wide multi-tiered sculpted ivory ocean-wave billows hugging each wing base
  - TT_BudFrames      : sleek inner agarwood/lotus-bud observation crown fusing into one sharp pointed spire
  - TT_BudWindows     : 5 recessed pointed lancet cobalt-blue viewing-gallery windows (UV-mapped!)
  - TT_Swallows       : subtle flush bas-relief Nha Trang swiftlet (`Chim Yến`) arcs on the petals

Run:
  blender.exe --background --python-exit-code 1 --python tools/city/build_tramhuong.py -- [--preview-dir <dir>]
"""

from __future__ import annotations

import math
import os
import sys

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_GLB = os.path.join(REPO_ROOT, "assets", "models", "tram_huong.glb")

WING_OFFSET_3JS = math.radians(26.0)
N_WINGS = 5


def parse_args() -> dict:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out = {"preview_dir": None}
    i = 0
    while i < len(argv):
        if argv[i] == "--preview-dir" and i + 1 < len(argv):
            out["preview_dir"] = argv[i + 1]
            i += 2
        else:
            i += 1
    return out


def srgb_to_lin(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    vals = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92 for c in vals)


def make_mat(name: str, hex_col: str, roughness: float = 0.5, metallic: float = 0.0, alpha: float = 1.0):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    rgb = srgb_to_lin(hex_col)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
    mat.diffuse_color = (rgb[0], rgb[1], rgb[2], alpha)
    return mat


def wing_angle_bl(i: int) -> float:
    return -(WING_OFFSET_3JS + i * (2.0 * math.pi / N_WINGS))


def polar_bl(r: float, ang_bl: float, z: float) -> Vector:
    return Vector((r * math.cos(ang_bl), r * math.sin(ang_bl), z))


def smoothstep(e0: float, e1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - e0) / max(1e-6, e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def ensure_uv_layer(bm: bmesh.types.BMesh):
    uv = bm.loops.layers.uv.get("UVMap")
    if uv is None:
        uv = bm.loops.layers.uv.new("UVMap")
    return uv


def apply_cylindrical_uv(bm: bmesh.types.BMesh, height_scale: float = 28.0, ang_tiles: float = 1.0):
    uv = ensure_uv_layer(bm)
    for f in bm.faces:
        us, vs = [], []
        for loop in f.loops:
            co = loop.vert.co
            u = (math.atan2(co.y, co.x) + math.pi) / (2.0 * math.pi) * ang_tiles
            v = co.z / height_scale
            us.append(u)
            vs.append(v)
        if max(us) - min(us) > 0.5 * ang_tiles:
            us = [u + ang_tiles if u < 0.5 * ang_tiles else u for u in us]
        for loop, u, v in zip(f.loops, us, vs):
            loop[uv].uv = (u, v)


def finalize_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat,
    col,
    edge_split_deg: float | None = 42.0,
    uv_cyl_height: float | None = 28.0,
    ang_tiles: float = 1.0,
):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if uv_cyl_height is not None:
        apply_cylindrical_uv(bm, uv_cyl_height, ang_tiles)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    if edge_split_deg is not None:
        mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
        mod.split_angle = math.radians(edge_split_deg)
        mod.use_edge_angle = True
        mod.use_edge_sharp = False
    return obj


def add_closed_shell_strip(
    bm: bmesh.types.BMesh,
    outer_rows: list[list[Vector]],
    inner_rows: list[list[Vector]],
    cap_bottom: bool = True,
    cap_top: bool = True,
    uv_layer=None,
    v_vals: list[float] | None = None,
):
    n_r = len(outer_rows)
    n_c = len(outer_rows[0])
    ov = [[bm.verts.new(p) for p in row] for row in outer_rows]
    iv = [[bm.verts.new(p) for p in row] for row in inner_rows]

    def set_uv(face, u0, u1, v0, v1):
        if uv_layer is None:
            return
        for loop, uv_pt in zip(face.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            loop[uv_layer].uv = uv_pt

    for r in range(n_r - 1):
        v0 = v_vals[r] if v_vals else r / max(1, n_r - 1)
        v1 = v_vals[r + 1] if v_vals else (r + 1) / max(1, n_r - 1)
        for c in range(n_c - 1):
            u0 = c / max(1, n_c - 1)
            u1 = (c + 1) / max(1, n_c - 1)
            fo = bm.faces.new((ov[r][c], ov[r][c + 1], ov[r + 1][c + 1], ov[r + 1][c]))
            fo.smooth = True
            set_uv(fo, u0, u1, v0, v1)
            fi = bm.faces.new((iv[r][c + 1], iv[r][c], iv[r + 1][c], iv[r + 1][c + 1]))
            fi.smooth = True
            set_uv(fi, u1, u0, v0, v1)

        fl = bm.faces.new((iv[r][0], ov[r][0], ov[r + 1][0], iv[r + 1][0]))
        fl.smooth = True
        set_uv(fl, 0.0, 0.04, v0, v1)
        fr = bm.faces.new((ov[r][n_c - 1], iv[r][n_c - 1], iv[r + 1][n_c - 1], ov[r + 1][n_c - 1]))
        fr.smooth = True
        set_uv(fr, 0.96, 1.0, v0, v1)

    if cap_bottom:
        for c in range(n_c - 1):
            fb = bm.faces.new((iv[0][c], iv[0][c + 1], ov[0][c + 1], ov[0][c]))
            fb.smooth = False
            set_uv(fb, c / (n_c - 1), (c + 1) / (n_c - 1), 0.0, 0.03)
    if cap_top:
        for c in range(n_c - 1):
            ft = bm.faces.new((ov[-1][c], ov[-1][c + 1], iv[-1][c + 1], iv[-1][c]))
            ft.smooth = False
            set_uv(ft, c / (n_c - 1), (c + 1) / (n_c - 1), 0.97, 1.0)


def add_tube_along(
    bm: bmesh.types.BMesh,
    pts: list[Vector],
    radii_w: list[float],
    radii_d: list[float],
    segs: int = 6,
    cap_ends: bool = True,
):
    rings = []
    n = len(pts)
    prev_side = None
    for i, p in enumerate(pts):
        if i == 0:
            tan = pts[1] - pts[0]
        elif i == n - 1:
            tan = pts[-1] - pts[-2]
        else:
            tan = pts[i + 1] - pts[i - 1]
        t = tan.normalized()
        up = Vector((0.0, 0.0, 1.0)) if abs(t.z) < 0.94 else Vector((1.0, 0.0, 0.0))
        side = t.cross(up).normalized()
        if prev_side is not None and side.dot(prev_side) < 0.0:
            side = -side
        prev_side = side
        norm = side.cross(t).normalized()
        rw, rd = radii_w[i], radii_d[i]
        rings.append([
            bm.verts.new(p + side * (math.cos(2.0 * math.pi * s / segs) * rw) + norm * (math.sin(2.0 * math.pi * s / segs) * rd))
            for s in range(segs)
        ])
    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.smooth = True
    if cap_ends:
        bm.faces.new(list(reversed(rings[0]))).smooth = False
        bm.faces.new(rings[-1]).smooth = False


def add_wave_crest(
    bm: bmesh.types.BMesh,
    base_pt: Vector,
    radial: Vector,
    tang: Vector,
    length_r: float,
    half_w_t: float,
    height_z: float,
    u_seg: int = 16,
    v_seg: int = 8,
):
    """Build a broad, sleek, stylized ocean-wave surf curl sweeping horizontally outward.

    Replaces pointy Hershey-kiss bulbs with smooth sculpted cream wave scrolls matching
    real Tháp Trầm Hương (@dinhlove79): rising gracefully against the wing foot, rounding
    into a wide soft horizontal crest, and cascading smoothly outward onto the star plinth.
    """
    # Build a lofted ribbon from inner foot (u=0) arching forward and rolling into a rounded outer crest (u=1)
    rows_l = []
    rows_r = []
    for iu in range(u_seg):
        u = iu / (u_seg - 1)  # 0 inner -> 1 outer
        # Arch curve height across length: swells smoothly and closes cleanly into the plinth at both ends!
        arch = math.sin(u * math.pi) ** 0.68
        z_arch = height_z * (0.04 + 0.96 * arch) * (1.0 - 0.52 * (u ** 1.65))
        if iu == u_seg - 1:
            z_arch = 0.0
        # Lateral width narrows gently toward rounded outer nose
        w_u = half_w_t * (0.94 + 0.18 * math.sin(u * math.pi)) * (1.0 - 0.48 * (u ** 1.9))
        r_off = u * length_r
        # Subtle upward lip curl right near outer third
        lip_curl = 0.18 * height_z * math.sin(max(0.0, (u - 0.42) / 0.58) * math.pi) * (1.0 if iu < u_seg - 1 else 0.0)
        rl, rr = [], []
        for iv in range(v_seg):
            v = iv / (v_seg - 1)  # 0 plinth bottom -> 1 rounded upper foam ridge
            # Rounded full pillow cross-section (NO sharp vertical spikes!)
            ang_p = v * math.pi * 0.5
            z = base_pt.z + (z_arch + lip_curl) * math.sin(ang_p)
            if iv == 0:
                z = base_pt.z
            # Cross-sectional half-width swells smoothly mid-side and rounds cleanly to center ridge
            hw = w_u * math.cos(ang_p * 0.90)
            # Outer lip rolls slightly forward as v rises
            r_here = r_off + 0.28 * length_r * 0.22 * (v ** 1.5) * u
            c_pt = base_pt + radial * r_here
            rl.append(Vector((c_pt.x, c_pt.y, z)) - tang * hw)
            rr.append(Vector((c_pt.x, c_pt.y, z)) + tang * hw)
        rows_l.append(rl)
        rows_r.append(rr)

    # Stitch left & right smooth rounded sides + closed bottom (ridge seam closes naturally at v=1!)
    ov = [[bm.verts.new(p) for p in row] for row in rows_l]
    iv = [[bm.verts.new(p) for p in row] for row in rows_r]
    for iu in range(u_seg - 1):
        for iv_i in range(v_seg - 1):
            bm.faces.new((ov[iu][iv_i], ov[iu + 1][iv_i], ov[iu + 1][iv_i + 1], ov[iu][iv_i + 1])).smooth = True
            bm.faces.new((iv[iu + 1][iv_i], iv[iu][iv_i], iv[iu][iv_i + 1], iv[iu + 1][iv_i + 1])).smooth = True
        # Seal rounded top ridge gap
        bm.faces.new((ov[iu][-1], ov[iu + 1][-1], iv[iu + 1][-1], iv[iu][-1])).smooth = True
        # Seal flat bottom
        bm.faces.new((iv[iu][0], iv[iu + 1][0], ov[iu + 1][0], ov[iu][0])).smooth = False
    # Seal rounded front (iu=u_seg-1) and inner foot (iu=0)
    for iv_i in range(v_seg - 1):
        bm.faces.new((ov[-1][iv_i], iv[-1][iv_i], iv[-1][iv_i + 1], ov[-1][iv_i + 1])).smooth = True
        bm.faces.new((iv[0][iv_i], ov[0][iv_i], ov[0][iv_i + 1], iv[0][iv_i + 1])).smooth = True


def build_plinth(col, mat):
    """Low stepped 5-lobe star granite plinth seated dead flat at z = 0.0."""
    bm = bmesh.new()

    def add_star_prism(z0: float, z1: float, r_base: float, r_lobe: float, segs: int = 55):
        bot, top = [], []
        for k in range(segs):
            a = 2.0 * math.pi * k / segs
            w = max(0.0, math.cos(5.0 * (a - wing_angle_bl(0))))
            r = r_base + r_lobe * (w ** 1.45)
            bot.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z0)))
            top.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z1)))
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm.faces.new((bot[k], bot[kn], top[kn], top[k]))
            f.smooth = True
        bm.faces.new(top).smooth = False
        bm.faces.new(list(reversed(bot))).smooth = False

    add_star_prism(0.00, 0.24, 10.6, 2.35, 55)
    add_star_prism(0.24, 0.48, 9.5, 1.95, 55)
    add_star_prism(0.48, 0.72, 8.2, 1.35, 55)

    for i in range(N_WINGS):
        ang = wing_angle_bl(i) + math.pi / N_WINGS
        for dist, w, h, d in (
            (8.65, 4.6, 0.24, 1.25),
            (7.95, 4.1, 0.48, 0.98),
            (7.35, 3.6, 0.72, 0.72),
        ):
            m = (
                Matrix.Translation(polar_bl(dist, ang, h * 0.5))
                @ Euler((0.0, 0.0, ang)).to_matrix().to_4x4()
                @ Matrix.Diagonal((d, w, h, 1.0))
            )
            bmesh.ops.create_cube(bm, size=1.0, matrix=m)

    return finalize_obj("TT_Plinth", bm, mat, col, edge_split_deg=35.0, uv_cyl_height=12.0)


def petal_outer_profile(t: float) -> tuple[float, float, float, float]:
    """Parametric profile for the 5 iconic thick white lotus-sail petals (post-2023 photo match).

    Sweeps gracefully outward around z = 8–10 m, then curves smoothly INWARD to razor-pointed
    tips hugging the inner lotus-bud crown at z = 23.8 m (r = 3.05 m).
    """
    z = 0.52 + 23.28 * (t ** 1.02)
    r_belly = 1.18 * math.sin(math.pi * (t ** 0.72))
    r_base = 6.95 - 3.92 * (t ** 1.50)
    r = r_base + r_belly
    # Broad sturdy base narrowing smoothly to a sharp sculpted lotus point at t = 1
    half_ang = math.radians(23.5 * ((1.0 - t) ** 0.70) + 2.2 * math.sin(math.pi * t) * (1.0 - t))
    half_ang = max(math.radians(0.18), half_ang)
    # Taper thickness down razor-clean at tip so zero blunt flat notch shows in aerial views!
    thick = 0.72 * ((1.0 - t) ** 0.85) + 0.035
    return z, r, half_ang, thick


def build_petals_and_trim(col, mat_petal, mat_gold):
    """5 sculptural double-curved white lotus petals + flush champagne-gold inner bevel trim."""
    bm_p = bmesh.new()
    uv_p = ensure_uv_layer(bm_p)
    bm_g = bmesh.new()

    n_r = 22
    n_c = 11

    for i in range(N_WINGS):
        ang_c = wing_angle_bl(i)
        outer_rows, inner_rows, v_vals = [], [], []
        left_o, left_i, right_o, right_i = [], [], [], []

        for r_idx in range(n_r):
            t = r_idx / (n_r - 1)
            z, rad_mid, half_ang, thick = petal_outer_profile(t)
            z_center_lift = 1.25 * (t ** 3.0)
            base_skirt = 0.42 * max(0.0, 1.0 - t * 5.2) ** 2
            o_row, i_row = [], []
            for c_idx in range(n_c):
                s = (c_idx / (n_c - 1)) * 2.0 - 1.0
                a = ang_c + s * half_ang
                crown = math.cos(s * math.pi * 0.5)
                r_out = rad_mid + base_skirt + 0.80 * crown * (0.35 + 0.65 * (1.0 - t * 0.80))
                loc_thick = thick * (0.50 + 0.50 * crown)
                r_in = r_out - loc_thick
                z_here = 0.50 if r_idx == 0 else z + z_center_lift * (crown ** 1.4)
                o_row.append(polar_bl(r_out, a, z_here))
                i_row.append(polar_bl(r_in, a, z_here))

            outer_rows.append(o_row)
            inner_rows.append(i_row)
            v_vals.append(t)

            # Flush thin golden bevel ribbon seated RIGHT ALONG the inner petal edge (zero floating gap!)
            if r_idx >= 1 and t <= 0.96:
                edge_l_out = o_row[0].lerp(i_row[0], 0.42)
                edge_l_in = o_row[0].lerp(i_row[0], 0.96)
                tan_l = Vector((math.sin(ang_c - half_ang), -math.cos(ang_c - half_ang), 0.0)) * 0.028
                left_o.append(edge_l_out + tan_l)
                left_i.append(edge_l_in + tan_l)

                edge_r_out = o_row[-1].lerp(i_row[-1], 0.42)
                edge_r_in = o_row[-1].lerp(i_row[-1], 0.96)
                tan_r = Vector((-math.sin(ang_c + half_ang), math.cos(ang_c + half_ang), 0.0)) * 0.028
                right_o.append(edge_r_out + tan_r)
                right_i.append(edge_r_in + tan_r)

        add_closed_shell_strip(bm_p, outer_rows, inner_rows, cap_bottom=True, cap_top=True, uv_layer=uv_p, v_vals=v_vals)

        # Flush thin gold chamfer reveal strips embedded right on the side faces of each petal
        for side_o, side_i in ((left_o, left_i), (right_o, right_i)):
            ov_s = [bm_g.verts.new(p) for p in side_o]
            iv_s = [bm_g.verts.new(p) for p in side_i]
            for k in range(len(ov_s) - 1):
                f = bm_g.faces.new((ov_s[k], ov_s[k + 1], iv_s[k + 1], iv_s[k]))
                f.smooth = True

    obj_petals = finalize_obj("TT_Petals", bm_p, mat_petal, col, edge_split_deg=44.0, uv_cyl_height=None)
    obj_gold = finalize_obj("TT_PetalGoldTrim", bm_g, mat_gold, col, edge_split_deg=50.0, uv_cyl_height=24.0)
    return obj_petals, obj_gold


def build_glass_core_and_mullions(col, mat_glass, mat_mullion, mat_deck):
    """Recessed 5-bay deep cobalt-blue glazed curtain wall + 5 crisp floor rings + sparse slim mullions."""
    bm_gl = bmesh.new()
    bm_mu = bmesh.new()
    bm_dk = bmesh.new()

    def core_r(z: float) -> float:
        t = max(0.0, min(1.0, (z - 0.65) / 18.85))
        return 5.92 + 0.50 * math.sin(math.pi * (t ** 0.78)) - 1.50 * (t ** 1.85)

    n_seg = 50
    z_levels = [0.65 + i * (18.85 / 14.0) for i in range(15)]
    rings = [[bm_gl.verts.new(polar_bl(core_r(z), 2.0 * math.pi * s / n_seg, z)) for s in range(n_seg)] for z in z_levels]
    for iz in range(len(rings) - 1):
        r0, r1 = rings[iz], rings[iz + 1]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            f = bm_gl.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.smooth = True
    bm_gl.faces.new(rings[-1]).smooth = False

    # 5 crisp architectural horizontal floor slab rings (matching 6 levels cleanly, leaving bold blue glass bays!)
    floor_zs = [4.00, 7.65, 11.30, 14.95, 18.45]
    for fz in floor_zs:
        r = core_r(fz) + 0.06
        pts = [polar_bl(r, 2.0 * math.pi * s / n_seg, fz) for s in range(n_seg + 1)]
        add_tube_along(bm_mu, pts, [0.11] * len(pts), [0.13] * len(pts), segs=5, cap_ends=False)

    # Solid circular white upper observation terrace parapet sealing top of drum cleanly (z = 18.95 -> 19.65 m)
    r_par = core_r(19.3) + 0.16
    ret = bmesh.ops.create_cone(
        bm_dk, cap_ends=True, cap_tris=False, segments=45,
        radius1=r_par, radius2=r_par - 0.05, depth=0.68,
        matrix=Matrix.Translation((0.0, 0.0, 19.35)),
    )
    for f in bm_dk.faces:
        if all(v in ret["verts"] for v in f.verts):
            f.smooth = True

    # Only 3 slim vertical mullions per bay (center + ±14°) so the deep cobalt glass reads vividly!
    for i in range(N_WINGS):
        bay_ang = wing_angle_bl(i) + math.pi / N_WINGS
        for sub_deg in (-13.0, 0.0, 13.0):
            a = bay_ang + math.radians(sub_deg)
            pts = [polar_bl(core_r(z) + 0.055, a, z) for z in z_levels]
            add_tube_along(bm_mu, pts, [0.055] * len(pts), [0.062] * len(pts), segs=4, cap_ends=True)

        # Clean minimalist cantilevered entrance canopy + door frame
        a = bay_ang
        r_door = core_r(1.5) + 0.06
        m_can = (
            Matrix.Translation(polar_bl(r_door + 0.72, a, 3.92))
            @ Euler((0.0, 0.0, a)).to_matrix().to_4x4()
            @ Matrix.Diagonal((1.42, 3.25, 0.14, 1.0))
        )
        bmesh.ops.create_cube(bm_mu, size=1.0, matrix=m_can)
        for dy in (-1.28, 0.0, 1.28):
            r_pos = polar_bl(r_door + 0.06, a, 2.30)
            side_v = Vector((-math.sin(a), math.cos(a), 0.0)) * dy
            m_j = (
                Matrix.Translation(r_pos + side_v)
                @ Euler((0.0, 0.0, a)).to_matrix().to_4x4()
                @ Matrix.Diagonal((0.14, 0.10, 3.12, 1.0))
            )
            bmesh.ops.create_cube(bm_mu, size=1.0, matrix=m_j)

    obj_gl = finalize_obj("TT_GlassCore", bm_gl, mat_glass, col, edge_split_deg=55.0, uv_cyl_height=20.0, ang_tiles=5.0)
    obj_mu = finalize_obj("TT_Mullions", bm_mu, mat_mullion, col, edge_split_deg=38.0, uv_cyl_height=20.0)
    obj_dk = finalize_obj("TT_RoofParapet", bm_dk, mat_deck, col, edge_split_deg=38.0, uv_cyl_height=6.0)
    return obj_gl, obj_mu, obj_dk


def build_base_waves(col, mat_wave):
    """5 broad, stepped, rounded ivory ocean-wave scrolls fanning cleanly out to r ~ 11.6 m.

    Matches real @dinhlove79 drone photo: sweeping curved coastal foam terraces cradling
    each wing base (NO thin bread-slices, NO garlic-bulb/Hershey-kiss spikes!).
    """
    bm = bmesh.new()

    for i in range(N_WINGS):
        ang = wing_angle_bl(i)
        radial = Vector((math.cos(ang), math.sin(ang), 0.0))
        tang = Vector((-math.sin(ang), math.cos(ang), 0.0))

        # Tier 1: central tall broad sweeping crest cascading outward onto star lobe
        add_wave_crest(bm, radial * 6.55 + Vector((0, 0, 0.24)), radial, tang, length_r=5.25, half_w_t=1.45, height_z=3.85, u_seg=14, v_seg=7)
        # Tier 2: twin embracing flanking wave scrolls fanning gracefully sideways
        for s in (-1.0, 1.0):
            r_dir = (radial + tang * (s * 0.42)).normalized()
            t_dir = Vector((-r_dir.y, r_dir.x, 0.0))
            add_wave_crest(
                bm,
                radial * 6.85 + tang * (s * 1.45) + Vector((0, 0, 0.24)),
                r_dir, t_dir,
                length_r=4.15, half_w_t=1.18, height_z=2.75, u_seg=12, v_seg=7,
            )
        # Tier 3: low outer stepped foam-scroll apron wrapping the front star tip
        for s in (-1.0, 1.0):
            r_dir = (radial + tang * (s * 0.68)).normalized()
            t_dir = Vector((-r_dir.y, r_dir.x, 0.0))
            add_wave_crest(
                bm,
                radial * 7.25 + tang * (s * 2.35) + Vector((0, 0, 0.20)),
                r_dir, t_dir,
                length_r=3.15, half_w_t=0.95, height_z=1.75, u_seg=10, v_seg=6,
            )
        # Low front surf cushion capping the outer star tip cleanly
        add_wave_crest(bm, radial * 9.05 + Vector((0, 0, 0.16)), radial, tang, length_r=2.85, half_w_t=1.75, height_z=1.42, u_seg=10, v_seg=6)

    return finalize_obj("TT_Waves", bm, mat_wave, col, edge_split_deg=52.0, uv_cyl_height=8.0)


def build_lotus_bud_crown(col, mat_bud_frame, mat_bud_win):
    """Sleek inner agarwood incense-bud crown (z = 19.0 -> 28.8 m) with 5 crisp lancet cobalt windows."""
    bm_fr = bmesh.new()
    bm_wi = bmesh.new()

    def bud_radius(t: float) -> float:
        return 3.05 * (math.sin((1.0 - t) * math.pi * 0.5) ** 0.72) * (0.95 + 0.14 * math.sin(t * math.pi)) + 0.035

    z0, z1 = 19.05, 28.85
    n_seg = 40
    n_z = 18
    rings = []
    for iz in range(n_z):
        t = iz / (n_z - 1)
        z = z0 + (z1 - 0.55 - z0) * t
        r = max(0.06, bud_radius(t * 0.94) - 0.20)
        rings.append([bm_wi.verts.new(polar_bl(r, 2.0 * math.pi * s / n_seg, z)) for s in range(n_seg)])
    for iz in range(n_z - 1):
        r0, r1 = rings[iz], rings[iz + 1]
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            f = bm_wi.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.smooth = True
    bm_wi.faces.new(rings[-1]).smooth = False

    # 5 sleek white curved ribs framing tall pointed teardrop viewing windows & merging cleanly into apex
    n_pr = 18
    n_pc = 7
    for i in range(N_WINGS):
        ang_c = wing_angle_bl(i)
        o_rows, i_rows = [], []
        for ir in range(n_pr):
            t = ir / (n_pr - 1)
            z = z0 + (z1 - z0) * t
            r_mid = bud_radius(t)
            if t < 0.70:
                half_ang = math.radians(17.5 + 10.5 * smoothstep(0.28, 0.70, t))
            else:
                half_ang = math.radians(36.2)
            thick = 0.36 * (1.0 - 0.50 * t) + 0.07
            ro, ri = [], []
            for ic in range(n_pc):
                s = (ic / (n_pc - 1)) * 2.0 - 1.0
                a = ang_c + s * half_ang
                crown = math.cos(s * math.pi * 0.5)
                r_out = r_mid + 0.22 * crown * (1.0 - t * 0.65)
                r_in = max(0.02, r_out - thick * (0.62 + 0.38 * crown))
                ro.append(polar_bl(r_out, a, z))
                ri.append(polar_bl(r_in, a, z))
            o_rows.append(ro)
            i_rows.append(ri)
        add_closed_shell_strip(bm_fr, o_rows, i_rows, cap_bottom=True, cap_top=True)

    # Seamless unified pointed lotus-bud flame pinnacle (z = 25.4 -> 29.1 m)
    tip_rings = []
    n_ts = 24
    for iz in range(9):
        t = iz / 8.0
        z = 25.4 + 3.55 * t
        r = max(0.02, 1.38 * ((1.0 - t) ** 0.76))
        tip_rings.append([bm_fr.verts.new(polar_bl(r, 2.0 * math.pi * s / n_ts, z)) for s in range(n_ts)])
    for iz in range(8):
        r0, r1 = tip_rings[iz], tip_rings[iz + 1]
        for s in range(n_ts):
            sn = (s + 1) % n_ts
            f = bm_fr.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.smooth = True
    tip_apex = bm_fr.verts.new((0.0, 0.0, 29.15))
    for s in range(n_ts):
        sn = (s + 1) % n_ts
        f = bm_fr.faces.new((tip_rings[-1][s], tip_rings[-1][sn], tip_apex))
        f.smooth = True

    obj_fr = finalize_obj("TT_BudFrames", bm_fr, mat_bud_frame, col, edge_split_deg=44.0, uv_cyl_height=12.0)
    obj_wi = finalize_obj("TT_BudWindows", bm_wi, mat_bud_win, col, edge_split_deg=55.0, uv_cyl_height=12.0, ang_tiles=5.0)
    return obj_fr, obj_wi


def build_swallows(col, mat_swallow):
    """Subtle clean bas-relief Nha Trang swiftlets (`Chim Yến`) flush on each outer petal."""
    bm = bmesh.new()
    for i in range(N_WINGS):
        ang_c = wing_angle_bl(i)
        for t, s_off, sc in ((0.40, -0.22, 0.92), (0.53, 0.16, 0.74)):
            z, r_mid, half_ang, _ = petal_outer_profile(t)
            a = ang_c + s_off * half_ang
            crown = math.cos(s_off * math.pi * 0.5)
            r_surf = r_mid + 0.80 * crown * (0.35 + 0.65 * (1.0 - t * 0.80)) + 0.015
            center = polar_bl(r_surf, a, z)
            out_n = Vector((math.cos(a), math.sin(a), 0.0))
            tang = Vector((-math.sin(a), math.cos(a), 0.0))
            up = Vector((0.0, 0.0, 1.0))
            pts = [
                center + (-tang * 0.72 - up * 0.14 + out_n * 0.005) * sc,
                center + (-tang * 0.32 + up * 0.18 + out_n * 0.018) * sc,
                center + (up * 0.02 + out_n * 0.026) * sc,
                center + (tang * 0.32 + up * 0.20 + out_n * 0.018) * sc,
                center + (tang * 0.76 - up * 0.12 + out_n * 0.005) * sc,
            ]
            add_tube_along(
                bm,
                pts,
                [0.02 * sc, 0.065 * sc, 0.08 * sc, 0.065 * sc, 0.02 * sc],
                [0.012, 0.022, 0.028, 0.022, 0.012],
                segs=5,
                cap_ends=True,
            )
    return finalize_obj("TT_Swallows", bm, mat_swallow, col, edge_split_deg=45.0, uv_cyl_height=20.0)


def build_tram_huong():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    col = bpy.context.scene.collection

    m_plinth = make_mat("TT_PlinthMat", "#d8dce0", roughness=0.72)
    m_petal = make_mat("TT_PetalMat", "#f7f5f0", roughness=0.44)
    m_gold = make_mat("TT_GoldTrimMat", "#e2be76", roughness=0.38, metallic=0.36)
    m_wave = make_mat("TT_WaveMat", "#f2ecdf", roughness=0.56)
    m_glass = make_mat("TT_GlassMat", "#0a4c86", roughness=0.08, metallic=0.35, alpha=0.94)
    m_mullion = make_mat("TT_MullionMat", "#dce2e8", roughness=0.32, metallic=0.50)
    m_bud_win = make_mat("TT_BudWinMat", "#0d5996", roughness=0.10, metallic=0.32)
    m_swallow = make_mat("TT_SwallowMat", "#ffffff", roughness=0.40)

    objs = [
        build_plinth(col, m_plinth),
        *build_petals_and_trim(col, m_petal, m_gold),
        *build_glass_core_and_mullions(col, m_glass, m_mullion, m_petal),
        build_base_waves(col, m_wave),
        *build_lotus_bud_crown(col, m_petal, m_bud_win),
        build_swallows(col, m_swallow),
    ]

    total_tris = 0
    deps = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        eo = o.evaluated_get(deps)
        me = eo.to_mesh()
        me.calc_loop_triangles()
        tris = len(me.loop_triangles)
        total_tris += tris
        print(f"  {o.name:18s}: {len(me.vertices):5d} verts, {tris:5d} tris, uv={bool(me.uv_layers)}")
        eo.to_mesh_clear()
    print(f"[tram_huong] total tris = {total_tris}")

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    print(f"[tram_huong] exported {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024:.1f} KB)")
    return objs


def render_previews(preview_dir: str):
    os.makedirs(preview_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_specular_highlight = True
    scene.render.resolution_x = 960
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"

    bpy.ops.mesh.primitive_plane_add(size=70.0, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.data.materials.append(make_mat("PrevFloor", "#5d6670", roughness=0.82))

    cam_data = bpy.data.cameras.new("PrevCam")
    cam_data.lens = 35
    cam_obj = bpy.data.objects.new("PrevCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    def look_at(pos, target):
        cam_obj.location = Vector(pos)
        cam_obj.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()

    for fname, pos, target in (
        ("th_v3_front.png", (0.0, -40.0, 12.5), (0.0, 0.0, 12.5)),
        ("th_v3_aerial.png", (16.0, -34.0, 32.0), (0.0, 0.0, 11.5)),
        ("th_v4_base.png", (13.0, -18.0, 5.2), (0.0, 0.0, 3.2)),
    ):
        look_at(pos, target)
        scene.render.filepath = os.path.join(preview_dir, fname)
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = parse_args()
    build_tram_huong()
    if args["preview_dir"]:
        render_previews(args["preview_dir"])
