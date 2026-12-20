"""Build a rigged, PBR-shaded, animated modern Vietnamese character GLB in Blender 5.3.

Outputs:
  - assets/models/player_char.glb  (Y-up, facing -Z in Three.js, 1.72 m tall, Idle/Walk/Run/Jump NLA clips)
  - Optional preview PNGs if --preview-dir <dir> is passed.

Run:
  blender.exe --background --python tools/char/build_character.py -- [--preview-dir <dir>]
"""

from __future__ import annotations

import math
import os
import sys

import bpy
import bmesh
from mathutils import Euler, Matrix, Quaternion, Vector


SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_GLB = os.path.join(REPO_ROOT, "assets", "models", "player_char.glb")


def parse_args() -> dict:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    out = {"preview_dir": None}
    i = 0
    while i < len(argv):
        if argv[i] == "--preview-dir" and i + 1 < len(argv):
            out["preview_dir"] = argv[i + 1]
            i += 2
        else:
            i += 1
    return out


def make_mat(name: str, rgb: tuple[float, float, float], roughness: float = 0.7, metallic: float = 0.0, coat: float = 0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
    mat.diffuse_color = (rgb[0], rgb[1], rgb[2], 1.0)
    return mat


def srgb_to_lin(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    vals = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92 for c in vals)


def add_loft(
    bm: bmesh.types.BMesh,
    rings: list[tuple[Vector, float, float, float]],
    segs: int = 18,
    cap_bottom: bool = True,
    cap_top: bool = True,
    mat_index: int = 0,
    axis: str = "Z",
    rot_y: float = 0.0,
) -> list[bmesh.types.BMVert]:
    """Loft a list of (center, rx, ry, twist_rad_or_skew) elliptical rings into bm."""
    ring_verts = []
    created = []
    c_ry = math.cos(rot_y)
    s_ry = math.sin(rot_y)

    for center, rx, ry, front_shift in rings:
        rv = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            ca, sa = math.cos(a), math.sin(a)
            if axis == "Z":
                lx = ca * rx
                ly = sa * ry + (front_shift if sa > 0 else front_shift * 0.35)
                lz = 0.0
                if rot_y != 0.0:
                    nx = lx * c_ry + lz * s_ry
                    nz = -lx * s_ry + lz * c_ry
                    lx, lz = nx, nz
                v = bm.verts.new(center + Vector((lx, ly, lz)))
            else:
                # Axis aligned along a custom direction handled via explicit tilted centers below
                v = bm.verts.new(center + Vector((ca * rx, sa * ry, front_shift)))
            rv.append(v)
            created.append(v)
        ring_verts.append(rv)

    for r in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[r], ring_verts[r + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_index
            f.smooth = True

    if cap_bottom and len(ring_verts) > 0:
        f = bm.faces.new(list(reversed(ring_verts[0])))
        f.material_index = mat_index
        f.smooth = True
    if cap_top and len(ring_verts) > 0:
        f = bm.faces.new(ring_verts[-1])
        f.material_index = mat_index
        f.smooth = True
    return created


def add_loft_along(
    bm: bmesh.types.BMesh,
    rings: list[tuple[Vector, Vector, float, float]],
    segs: int = 14,
    cap_start: bool = True,
    cap_end: bool = True,
    mat_index: int = 0,
) -> list[bmesh.types.BMVert]:
    """Loft rings around arbitrary tangent directions: (center, tangent, rx_side, ry_front)."""
    ring_verts = []
    created = []
    fwd_ref = Vector((0.0, 1.0, 0.0))
    for center, tan, rx, ry in rings:
        t = tan.normalized()
        side = fwd_ref.cross(t)
        if side.length < 1e-4:
            side = Vector((1.0, 0.0, 0.0))
        else:
            side.normalize()
        fwd = t.cross(side).normalized()
        rv = []
        for s in range(segs):
            a = 2.0 * math.pi * s / segs
            p = center + side * (math.cos(a) * rx) + fwd * (math.sin(a) * ry)
            v = bm.verts.new(p)
            rv.append(v)
            created.append(v)
        ring_verts.append(rv)

    for r in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[r], ring_verts[r + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_index
            f.smooth = True
    if cap_start:
        f = bm.faces.new(list(reversed(ring_verts[0])))
        f.material_index = mat_index
        f.smooth = True
    if cap_end:
        f = bm.faces.new(ring_verts[-1])
        f.material_index = mat_index
        f.smooth = True
    return created


def add_uv_sphere(
    bm: bmesh.types.BMesh,
    center: Vector,
    radii: tuple[float, float, float],
    segments: int = 16,
    rings: int = 10,
    mat_index: int = 0,
    rot: Euler | None = None,
) -> list[bmesh.types.BMVert]:
    ret = bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1.0)
    verts = ret["verts"]
    rm = rot.to_matrix().to_4x4() if rot else Matrix.Identity(4)
    for v in verts:
        p = Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2]))
        v.co = center + (rm @ p)
    vset = set(verts)
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_index
            f.smooth = True
    return verts


def add_rounded_box(
    bm: bmesh.types.BMesh,
    center: Vector,
    size: tuple[float, float, float],
    bevel: float = 0.015,
    mat_index: int = 0,
    rot: Euler | None = None,
    segments: int = 2,
) -> list[bmesh.types.BMVert]:
    mat = Matrix.Translation(center)
    if rot:
        mat = mat @ rot.to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = ret["verts"]
    vset = set(verts)
    edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
    if bevel > 0.0:
        b = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segments, affect="EDGES", clamp_overlap=True)
        for v in b.get("verts", []):
            vset.add(v)
        for f in b.get("faces", []):
            f.material_index = mat_index
            f.smooth = True
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            f.material_index = mat_index
            f.smooth = True
    return list(vset)


def make_object(name: str, bm: bmesh.types.BMesh, mats: list, collection):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = max(0.0, min(1.0, (x - edge0) / max(1e-6, edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def set_weights(obj, vg_weights_fn):
    """Assign analytical vertex weights using vg_weights_fn(co: Vector) -> dict[bone_name, weight]."""
    groups = {}
    for v in obj.data.vertices:
        wd = vg_weights_fn(v.co)
        tot = sum(w for w in wd.values() if w > 1e-4)
        if tot <= 1e-6:
            continue
        for bname, w in wd.items():
            if w <= 1e-4:
                continue
            vg = groups.get(bname)
            if vg is None:
                vg = obj.vertex_groups.new(name=bname)
                groups[bname] = vg
            vg.add([v.index], w / tot, "REPLACE")


def build_armature(col):
    arm_data = bpy.data.armatures.new("PlayerArmature")
    arm_obj = bpy.data.objects.new("PlayerArmature", arm_data)
    col.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def bone(name, head, tail, parent=None, connect=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = 0.0
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        return b

    # Facing +Y in Blender => -Z in Three.js (glTF Y-up export)
    # Right side = +X, Left side = -X
    bone("Root", (0, 0, 0), (0, 0, 0.22))
    bone("Hips", (0, 0, 0.89), (0, 0, 1.00), "Root")
    bone("Spine", (0, 0, 1.00), (0, 0, 1.15), "Hips", True)
    bone("Chest", (0, 0, 1.15), (0, 0, 1.40), "Spine", True)
    bone("Neck", (0, 0, 1.40), (0, 0, 1.48), "Chest", True)
    bone("Head", (0, 0, 1.48), (0, 0, 1.72), "Neck", True)

    for side, s in (("L", -1.0), ("R", 1.0)):
        # Relaxed A-pose arms (~17 deg outward)
        bone(f"UpperArm.{side}", (s * 0.19, 0.0, 1.365), (s * 0.275, -0.01, 1.12), "Chest")
        bone(f"Forearm.{side}", (s * 0.275, -0.01, 1.12), (s * 0.315, 0.018, 0.895), f"UpperArm.{side}", True)
        bone(f"Hand.{side}", (s * 0.315, 0.018, 0.895), (s * 0.328, 0.032, 0.78), f"Forearm.{side}", True)

        # Legs
        bone(f"Thigh.{side}", (s * 0.095, 0.0, 0.88), (s * 0.095, 0.0, 0.49), "Hips")
        bone(f"Shin.{side}", (s * 0.095, 0.0, 0.49), (s * 0.095, -0.01, 0.088), f"Thigh.{side}", True)
        bone(f"Foot.{side}", (s * 0.095, -0.01, 0.088), (s * 0.095, 0.135, 0.032), f"Shin.{side}", True)

    bpy.ops.object.mode_set(mode="OBJECT")
    arm_data.display_type = "OCTAHEDRAL"
    return arm_obj


def build_character():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    col = bpy.context.scene.collection

    # Materials (clean modern coastal Nha Trang casual look, tuned matte PBR)
    m_skin = make_mat("Skin", srgb_to_lin("#dca985"), roughness=0.72)
    m_hair = make_mat("Hair", srgb_to_lin("#191b20"), roughness=0.62)
    m_shirt = make_mat("Shirt_Teal", srgb_to_lin("#1b6f82"), roughness=0.88)
    m_navy = make_mat("Navy_Trim", srgb_to_lin("#17324a"), roughness=0.86)
    m_pants = make_mat("Pants_Slate", srgb_to_lin("#263140"), roughness=0.92)
    m_shoe_white = make_mat("Shoe_White", srgb_to_lin("#edf1f5"), roughness=0.58)
    m_shoe_accent = make_mat("Shoe_Navy", srgb_to_lin("#1d3b5c"), roughness=0.66)
    m_dark = make_mat("Dark_Leather", srgb_to_lin("#2a221d"), roughness=0.64)
    m_pack = make_mat("Backpack_Olive", srgb_to_lin("#3a4347"), roughness=0.90)
    m_pack_trim = make_mat("Backpack_Light", srgb_to_lin("#606d73"), roughness=0.84)
    m_metal = make_mat("Metal_Silver", srgb_to_lin("#c4cdd5"), roughness=0.26, metallic=0.88)
    m_eye_w = make_mat("Eye_White", srgb_to_lin("#f2f4f6"), roughness=0.28)
    m_eye_d = make_mat("Eye_Dark", srgb_to_lin("#161515"), roughness=0.14, coat=0.7)
    m_lip = make_mat("Mouth_Tone", srgb_to_lin("#b67565"), roughness=0.68)

    all_mats = [
        m_skin, m_hair, m_shirt, m_navy, m_pants, m_shoe_white,
        m_shoe_accent, m_dark, m_pack, m_pack_trim, m_metal,
        m_eye_w, m_eye_d, m_lip,
    ]
    mid = {m.name: i for i, m in enumerate(all_mats)}

    arm_obj = build_armature(col)

    def bind(obj, wfn):
        set_weights(obj, wfn)
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        mod.use_vertex_groups = True

    # 1. TORSO (Polo shirt + rounded shoulders + collar + flush placket + buttons)
    bm = bmesh.new()
    add_loft(
        bm,
        [
            (Vector((0, 0.002, 0.958)), 0.163, 0.109, 0.004),
            (Vector((0, 0.004, 1.015)), 0.155, 0.102, 0.006),
            (Vector((0, 0.006, 1.095)), 0.162, 0.108, 0.008),
            (Vector((0, 0.008, 1.190)), 0.178, 0.116, 0.012),
            (Vector((0, 0.006, 1.290)), 0.194, 0.118, 0.010),
            (Vector((0, 0.000, 1.355)), 0.196, 0.106, 0.004),
            (Vector((0, -0.004, 1.396)), 0.152, 0.088, 0.000),
            (Vector((0, -0.004, 1.418)), 0.080, 0.068, 0.000),
        ],
        segs=24,
        mat_index=mid["Shirt_Teal"],
    )
    # Shirt bottom hem trim (sits cleanly over the top edge of the belt, zero z-fighting)
    add_loft(
        bm,
        [
            (Vector((0, 0.002, 0.950)), 0.166, 0.111, 0.004),
            (Vector((0, 0.002, 0.972)), 0.163, 0.109, 0.004),
        ],
        segs=24,
        cap_bottom=True,
        cap_top=False,
        mat_index=mid["Navy_Trim"],
    )
    # Polo collar
    add_loft(
        bm,
        [
            (Vector((0, -0.003, 1.406)), 0.084, 0.072, 0.002),
            (Vector((0, -0.005, 1.448)), 0.080, 0.070, 0.002),
            (Vector((0, -0.003, 1.454)), 0.068, 0.060, 0.002),
            (Vector((0, -0.002, 1.410)), 0.064, 0.056, 0.000),
        ],
        segs=20,
        cap_bottom=False,
        cap_top=False,
        mat_index=mid["Navy_Trim"],
    )
    # Flush front placket & 2 buttons hugging chest slope
    add_rounded_box(bm, Vector((0, 0.116, 1.334)), (0.036, 0.018, 0.148), bevel=0.004, mat_index=mid["Navy_Trim"], rot=Euler((0.18, 0, 0)))
    add_uv_sphere(bm, Vector((0, 0.121, 1.368)), (0.006, 0.005, 0.006), segments=10, rings=6, mat_index=mid["Shoe_White"])
    add_uv_sphere(bm, Vector((0, 0.129, 1.320)), (0.006, 0.005, 0.006), segments=10, rings=6, mat_index=mid["Shoe_White"])

    # Short polo sleeves + smooth rounded deltoid shoulder caps
    for side, s in (("L", -1.0), ("R", 1.0)):
        add_uv_sphere(bm, Vector((s * 0.180, -0.002, 1.345)), (0.076, 0.078, 0.074), segments=16, rings=10, mat_index=mid["Shirt_Teal"])
        p0 = Vector((s * 0.165, -0.002, 1.345))
        p1 = Vector((s * 0.214, -0.005, 1.298))
        p2 = Vector((s * 0.249, -0.009, 1.236))
        t = (p2 - p0).normalized()
        add_loft_along(
            bm,
            [
                (p0, t, 0.074, 0.072),
                (p1, t, 0.070, 0.068),
                (p2, t, 0.064, 0.062),
            ],
            segs=16,
            cap_start=True,
            cap_end=False,
            mat_index=mid["Shirt_Teal"],
        )
        # Navy sleeve cuff
        add_loft_along(
            bm,
            [
                (p2 + t * (-0.012), t, 0.067, 0.065),
                (p2 + t * 0.014, t, 0.065, 0.063),
            ],
            segs=16,
            cap_start=False,
            cap_end=True,
            mat_index=mid["Navy_Trim"],
        )

    torso_obj = make_object("Char_Torso", bm, all_mats, col)

    def torso_w(co: Vector):
        z = co.z
        ax = abs(co.x)
        if ax > 0.175 and z > 1.18 and z < 1.40:
            side = "L" if co.x < 0 else "R"
            arm_t = smoothstep(0.175, 0.238, ax)
            return {"Chest": 1.0 - arm_t, f"UpperArm.{side}": arm_t}
        if z < 1.00:
            return {"Hips": 1.0}
        if z < 1.09:
            t = smoothstep(1.00, 1.09, z)
            return {"Hips": 1.0 - t, "Spine": t}
        if z < 1.19:
            t = smoothstep(1.09, 1.19, z)
            return {"Spine": 1.0 - t, "Chest": t}
        if z < 1.41:
            return {"Chest": 1.0}
        t = smoothstep(1.41, 1.46, z)
        return {"Chest": 1.0 - t, "Neck": t * 0.7}

    bind(torso_obj, torso_w)

    # 2. BACKPACK + CONTINUOUS CONTOURED STRAPS (rigid on Chest)
    bm = bmesh.new()
    add_rounded_box(bm, Vector((0, -0.170, 1.215)), (0.268, 0.122, 0.348), bevel=0.036, mat_index=mid["Backpack_Olive"], segments=3)
    add_rounded_box(bm, Vector((0, -0.228, 1.158)), (0.212, 0.042, 0.178), bevel=0.018, mat_index=mid["Backpack_Light"], segments=2)
    # Zip accent bar & top handle
    add_rounded_box(bm, Vector((0, -0.249, 1.224)), (0.168, 0.010, 0.014), bevel=0.003, mat_index=mid["Shirt_Teal"], segments=1)
    add_rounded_box(bm, Vector((0, -0.150, 1.398)), (0.088, 0.020, 0.020), bevel=0.008, mat_index=mid["Dark_Leather"], segments=2)
    # Continuous ribbon shoulder straps hugging the shirt silhouette cleanly
    for s in (-1.0, 1.0):
        pts = [
            Vector((s * 0.095, -0.122, 1.355)),
            Vector((s * 0.104, -0.072, 1.402)),
            Vector((s * 0.112, 0.000, 1.414)),
            Vector((s * 0.120, 0.068, 1.390)),
            Vector((s * 0.126, 0.108, 1.320)),
            Vector((s * 0.128, 0.118, 1.235)),
            Vector((s * 0.140, 0.108, 1.155)),
            Vector((s * 0.162, 0.055, 1.095)),
            Vector((s * 0.164, -0.020, 1.072)),
            Vector((s * 0.132, -0.105, 1.068)),
            Vector((s * 0.108, -0.138, 1.068)),
        ]
        rings = []
        for i, p in enumerate(pts):
            if i == 0:
                tan = pts[1] - pts[0]
            elif i == len(pts) - 1:
                tan = pts[-1] - pts[-2]
            else:
                tan = pts[i + 1] - pts[i - 1]
            rings.append((p, tan, 0.020, 0.009))
        # Build flat strap ribbons oriented perpendicular to surface normal (custom loft)
        rverts = []
        for p, tan, half_w, half_t in rings:
            t = tan.normalized()
            side = Vector((1.0, 0.0, 0.0))
            nrm = side.cross(t)
            if nrm.length < 1e-4:
                nrm = Vector((0.0, 1.0, 0.0))
            else:
                nrm.normalize()
            side_o = t.cross(nrm).normalized()
            # 6-point rounded ribbon cross section
            prof = [
                (-half_w, -half_t * 0.5),
                (0.0, -half_t),
                (half_w, -half_t * 0.5),
                (half_w, half_t * 0.5),
                (0.0, half_t),
                (-half_w, half_t * 0.5),
            ]
            rverts.append([bm.verts.new(p + side_o * pw + nrm * pt) for pw, pt in prof])
        for r in range(len(rverts) - 1):
            r0, r1 = rverts[r], rverts[r + 1]
            n = len(r0)
            for k in range(n):
                kn = (k + 1) % n
                f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
                f.material_index = mid["Dark_Leather"]
                f.smooth = True

    pack_obj = make_object("Char_Backpack", bm, all_mats, col)
    bind(pack_obj, lambda co: {"Chest": 1.0})

    # 3. PELVIS + BELT + LEGS (continuous smooth pants mesh, zero step at hips)
    bm = bmesh.new()
    add_loft(
        bm,
        [
            (Vector((0, 0.0, 0.785)), 0.168, 0.104, 0.0),
            (Vector((0, 0.0, 0.855)), 0.174, 0.111, 0.0),
            (Vector((0, 0.0, 0.922)), 0.164, 0.107, 0.0),
        ],
        segs=24,
        mat_index=mid["Pants_Slate"],
    )
    # Belt & buckle (clean band between pelvis 0.922 and shirt hem 0.950)
    add_loft(
        bm,
        [
            (Vector((0, 0.002, 0.920)), 0.164, 0.108, 0.004),
            (Vector((0, 0.002, 0.952)), 0.163, 0.108, 0.004),
        ],
        segs=24,
        mat_index=mid["Dark_Leather"],
    )
    add_rounded_box(bm, Vector((0, 0.115, 0.936)), (0.044, 0.016, 0.032), bevel=0.004, mat_index=mid["Metal_Silver"], segments=2)

    for s in (-1.0, 1.0):
        lx = s * 0.089
        add_loft(
            bm,
            [
                (Vector((lx, -0.008, 0.105)), 0.045, 0.048, 0.002),
                (Vector((lx, -0.012, 0.220)), 0.052, 0.055, -0.004),
                (Vector((lx, -0.014, 0.340)), 0.061, 0.065, -0.006),
                (Vector((lx, -0.004, 0.455)), 0.058, 0.061, 0.004),
                (Vector((lx, 0.002, 0.505)), 0.061, 0.063, 0.006),
                (Vector((lx, 0.000, 0.625)), 0.072, 0.077, 0.004),
                (Vector((lx, -0.002, 0.760)), 0.081, 0.086, 0.000),
                (Vector((lx, -0.004, 0.870)), 0.081, 0.088, -0.004),
            ],
            segs=18,
            mat_index=mid["Pants_Slate"],
        )
        # Rolled sneaker ankle sock rim
        add_loft(
            bm,
            [
                (Vector((lx, -0.008, 0.072)), 0.041, 0.045, 0.002),
                (Vector((lx, -0.008, 0.112)), 0.042, 0.046, 0.002),
            ],
            segs=14,
            mat_index=mid["Shoe_White"],
        )

    pants_obj = make_object("Char_Pants", bm, all_mats, col)

    def pants_w(co: Vector):
        z = co.z
        if z > 0.89:
            return {"Hips": 1.0}
        side = "L" if co.x < 0 else "R"
        hip_blend = smoothstep(0.80, 0.90, z)
        if z > 0.54:
            return {"Hips": hip_blend, f"Thigh.{side}": 1.0 - hip_blend}
        if z > 0.44:
            t = smoothstep(0.44, 0.54, z)
            return {f"Shin.{side}": 1.0 - t, f"Thigh.{side}": t}
        if z < 0.12:
            t = smoothstep(0.08, 0.12, z)
            return {f"Foot.{side}": 1.0 - t, f"Shin.{side}": t}
        return {f"Shin.{side}": 1.0}

    bind(pants_obj, pants_w)

    # 4. SNEAKERS (clean compact proportional sneakers touching z=0.000)
    bm = bmesh.new()
    for s in (-1.0, 1.0):
        lx = s * 0.089
        add_rounded_box(bm, Vector((lx, 0.042, 0.017)), (0.092, 0.228, 0.034), bevel=0.012, mat_index=mid["Shoe_White"], segments=2)
        add_rounded_box(bm, Vector((lx, 0.028, 0.052)), (0.086, 0.190, 0.054), bevel=0.020, mat_index=mid["Shoe_White"], segments=2)
        add_uv_sphere(bm, Vector((lx, 0.106, 0.042)), (0.042, 0.052, 0.028), segments=14, rings=8, mat_index=mid["Shoe_White"])
        add_rounded_box(bm, Vector((lx, -0.050, 0.055)), (0.089, 0.046, 0.052), bevel=0.014, mat_index=mid["Shoe_Navy"], segments=2)
        add_rounded_box(bm, Vector((lx + s * 0.042, 0.034, 0.047)), (0.009, 0.078, 0.020), bevel=0.003, mat_index=mid["Shoe_Navy"], segments=1)
        add_rounded_box(bm, Vector((lx, 0.042, 0.076)), (0.048, 0.068, 0.018), bevel=0.006, mat_index=mid["Shoe_Navy"], rot=Euler((-0.34, 0, 0)), segments=1)
    shoes_obj = make_object("Char_Shoes", bm, all_mats, col)
    bind(shoes_obj, lambda co: {"Foot.L": 1.0} if co.x < 0 else {"Foot.R": 1.0})

    # 5. ARMS & HANDS + WATCH (continuous wrist joint, zero gap!)
    bm = bmesh.new()
    for s in (-1.0, 1.0):
        p_sh = Vector((s * 0.215, -0.003, 1.295))
        p_sl = Vector((s * 0.248, -0.008, 1.235))
        p_el = Vector((s * 0.275, -0.010, 1.120))
        p_fa = Vector((s * 0.296, 0.005, 1.010))
        p_wr = Vector((s * 0.315, 0.018, 0.895))
        t1 = (p_el - p_sh).normalized()
        t2 = (p_wr - p_el).normalized()
        add_loft_along(
            bm,
            [
                (p_sh, t1, 0.052, 0.050),
                (p_sl, t1, 0.049, 0.047),
                (p_el, (t1 + t2).normalized(), 0.044, 0.043),
                (p_fa, t2, 0.040, 0.039),
                (p_wr, t2, 0.031, 0.026),
                (p_wr + t2 * 0.024, t2, 0.027, 0.022),
            ],
            segs=16,
            mat_index=mid["Skin"],
        )
        # Smooth wrist connector sphere so bending never exposes a gap
        add_uv_sphere(bm, p_wr + Vector((s * 0.002, 0.002, -0.004)), (0.028, 0.024, 0.028), segments=12, rings=8, mat_index=mid["Skin"])
        # Palm overlaps wrist cleanly
        palm_c = p_wr + Vector((s * 0.005, 0.008, -0.034))
        add_rounded_box(bm, palm_c, (0.030, 0.068, 0.078), bevel=0.012, mat_index=mid["Skin"], rot=Euler((0.12, -s * 0.14, 0)), segments=2)
        f_c = palm_c + Vector((-s * 0.005, 0.008, -0.050))
        add_rounded_box(bm, f_c, (0.024, 0.060, 0.056), bevel=0.010, mat_index=mid["Skin"], rot=Euler((0.20, s * 0.08, 0)), segments=2)
        th_c = palm_c + Vector((-s * 0.004, 0.036, 0.002))
        add_rounded_box(bm, th_c, (0.020, 0.026, 0.046), bevel=0.008, mat_index=mid["Skin"], rot=Euler((0.46, 0, 0)), segments=1)

        # Wristwatch on left arm (-X)
        if s < 0:
            add_loft_along(
                bm,
                [
                    (p_wr + t2 * (-0.026), t2, 0.034, 0.030),
                    (p_wr + t2 * (-0.004), t2, 0.034, 0.030),
                ],
                segs=14,
                mat_index=mid["Dark_Leather"],
            )
            add_rounded_box(bm, p_wr + Vector((-0.034, 0.0, 0.014)), (0.012, 0.032, 0.032), bevel=0.004, mat_index=mid["Metal_Silver"], segments=2)

    arms_obj = make_object("Char_Arms", bm, all_mats, col)

    def arms_w(co: Vector):
        side = "L" if co.x < 0 else "R"
        z = co.z
        if z > 1.16:
            return {f"UpperArm.{side}": 1.0}
        if z > 1.08:
            t = smoothstep(1.08, 1.16, z)
            return {f"Forearm.{side}": 1.0 - t, f"UpperArm.{side}": t}
        if z > 0.915:
            return {f"Forearm.{side}": 1.0}
        t = smoothstep(0.875, 0.915, z)
        return {f"Hand.{side}": 1.0 - t, f"Forearm.{side}": t}

    bind(arms_obj, arms_w)

    # 6. NECK + HEAD + FACE + HAIR
    bm = bmesh.new()
    # Neck
    add_loft(
        bm,
        [
            (Vector((0, -0.004, 1.395)), 0.062, 0.060, 0.0),
            (Vector((0, -0.002, 1.448)), 0.056, 0.054, 0.0),
            (Vector((0, 0.004, 1.495)), 0.058, 0.058, 0.0),
        ],
        segs=16,
        mat_index=mid["Skin"],
    )
    # Sculpted head (slightly oval cranium + gentle jaw taper forward)
    add_loft(
        bm,
        [
            (Vector((0, 0.036, 1.482)), 0.036, 0.044, 0.010),
            (Vector((0, 0.022, 1.505)), 0.064, 0.078, 0.014),
            (Vector((0, 0.010, 1.545)), 0.082, 0.095, 0.012),
            (Vector((0, 0.004, 1.595)), 0.089, 0.104, 0.008),
            (Vector((0, 0.000, 1.648)), 0.090, 0.105, 0.004),
            (Vector((0, -0.004, 1.690)), 0.076, 0.092, 0.000),
            (Vector((0, -0.006, 1.716)), 0.046, 0.056, 0.000),
        ],
        segs=22,
        mat_index=mid["Skin"],
    )
    # Nose bridge & soft rounded tip
    add_rounded_box(bm, Vector((0, 0.111, 1.576)), (0.026, 0.030, 0.044), bevel=0.010, mat_index=mid["Skin"], rot=Euler((0.28, 0, 0)), segments=2)
    add_uv_sphere(bm, Vector((0, 0.117, 1.558)), (0.015, 0.015, 0.013), segments=10, rings=6, mat_index=mid["Skin"])
    # Ears
    for s in (-1.0, 1.0):
        add_uv_sphere(bm, Vector((s * 0.091, -0.004, 1.584)), (0.014, 0.022, 0.031), segments=10, rings=8, mat_index=mid["Skin"], rot=Euler((0.1, s * 0.15, 0)))
    # Eyes (sclera + iris + tiny catchlight)
    for s in (-1.0, 1.0):
        ex = s * 0.034
        add_uv_sphere(bm, Vector((ex, 0.098, 1.598)), (0.017, 0.010, 0.011), segments=12, rings=8, mat_index=mid["Eye_White"])
        add_uv_sphere(bm, Vector((ex, 0.105, 1.598)), (0.009, 0.006, 0.009), segments=10, rings=6, mat_index=mid["Eye_Dark"])
        # Eyebrow
        add_rounded_box(bm, Vector((ex, 0.104, 1.622)), (0.038, 0.011, 0.009), bevel=0.003, mat_index=mid["Hair"], rot=Euler((0, -s * 0.12, -s * 0.16)), segments=1)
    # Subtle mouth smile line
    add_rounded_box(bm, Vector((0, 0.100, 1.528)), (0.042, 0.012, 0.008), bevel=0.003, mat_index=mid["Mouth_Tone"], segments=1)

    # Modern smooth layered short Vietnamese hair (no boxy ledge at back!)
    add_uv_sphere(bm, Vector((0, -0.016, 1.644)), (0.095, 0.114, 0.088), segments=22, rings=14, mat_index=mid["Hair"], rot=Euler((-0.14, 0, 0)))
    # Smooth tapered nape/back sphere wrapping seamlessly down behind ears
    add_uv_sphere(bm, Vector((0, -0.056, 1.592)), (0.080, 0.058, 0.072), segments=18, rings=12, mat_index=mid["Hair"], rot=Euler((0.20, 0, 0)))
    # Swept front volume / fringe blended closer to forehead
    add_uv_sphere(bm, Vector((0.012, 0.048, 1.678)), (0.084, 0.070, 0.044), segments=18, rings=10, mat_index=mid["Hair"], rot=Euler((-0.24, 0.14, -0.14)))
    add_uv_sphere(bm, Vector((-0.022, 0.068, 1.658)), (0.064, 0.046, 0.030), segments=14, rings=8, mat_index=mid["Hair"], rot=Euler((0.12, -0.18, 0.18)))
    # Smooth sideburns blending behind ears
    for s in (-1.0, 1.0):
        add_uv_sphere(bm, Vector((s * 0.082, 0.008, 1.608)), (0.016, 0.026, 0.038), segments=10, rings=8, mat_index=mid["Hair"])

    head_obj = make_object("Char_Head", bm, all_mats, col)

    def head_w(co: Vector):
        z = co.z
        if z < 1.445:
            return {"Neck": 1.0}
        if z < 1.495:
            t = smoothstep(1.445, 1.495, z)
            return {"Neck": 1.0 - t, "Head": t}
        return {"Head": 1.0}

    bind(head_obj, head_w)

    # Set clean pose animation helper: apply world-space Euler delta around bone head!
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    arm_obj.animation_data_create()

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Precompute bone local 3x3 basis matrices (for exact world-axis Euler rotation!)
    bone_rest = {b.name: b.matrix_local.to_3x3().copy() for b in arm_obj.data.bones}
    bone_rest_inv = {k: v.inverted() for k, v in bone_rest.items()}

    def set_pose_world(name: str, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0, loc=None):
        pb = arm_obj.pose.bones[name]
        rw = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ").to_matrix()
        ql = (bone_rest_inv[name] @ rw @ bone_rest[name]).to_quaternion()
        pb.rotation_quaternion = ql
        if loc is not None:
            pb.location = bone_rest_inv[name] @ Vector(loc)

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
            pb.location = Vector((0, 0, 0))

    def key_all(frame: int):
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=frame)

    def make_clip(clip_name: str, n_frames: int, sample_fn):
        act = bpy.data.actions.new(name=clip_name)
        arm_obj.animation_data.action = act
        bpy.context.scene.frame_start = 1
        bpy.context.scene.frame_end = n_frames
        for f in range(1, n_frames + 1):
            t = (f - 1) / max(1, n_frames - 1)
            reset_pose()
            sample_fn(t)
            key_all(f)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = clip_name
        strip = track.strips.new(clip_name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = n_frames
        track.mute = False
        arm_obj.animation_data.action = None
        return act

    # Note: Facing +Y in Blender!
    # World X axis rotation: +rx rotates +Z toward -Y (tips head/torso BACK, swings hanging leg FORWARD to +Y? Check right-hand rule!)
    # Right-hand rule around +X: thumb right (+X), fingers curl +Y -> +Z -> -Y -> -Z!
    # So:
    #   +rx on hanging bone (dir -Z): moves -Z toward +Y (FORWARD swing! Thigh forward, Arm forward!)
    #   -rx on hanging bone (dir -Z): moves -Z toward -Y (BACKWARD swing! Knee bend backward!)
    #   +rx on upward bone (dir +Z): moves +Z toward -Y (lean BACK)
    #   -rx on upward bone (dir +Z): moves +Z toward +Y (lean FORWARD)

    # 1. IDLE (2.5 s loop @ 24 fps -> 61 frames)
    def anim_idle(t):
        ph = t * 2.0 * math.pi
        br = math.sin(ph)
        sw = math.sin(ph * 0.5)
        set_pose_world("Hips", ry_deg=sw * 1.2, loc=(sw * 0.008, 0.0, br * 0.005))
        set_pose_world("Spine", rx_deg=br * -1.4, ry_deg=-sw * 1.0)
        set_pose_world("Chest", rx_deg=br * 2.0, rz_deg=math.sin(ph * 0.5 + 0.6) * 1.8)
        set_pose_world("Head", rx_deg=-br * 1.2, rz_deg=math.sin(ph * 0.5 + 1.0) * 3.5)
        set_pose_world("UpperArm.L", rx_deg=3.0 + br * 1.8, ry_deg=-3.0 - br * 1.2)
        set_pose_world("UpperArm.R", rx_deg=3.0 + br * 1.8, ry_deg=3.0 + br * 1.2)
        set_pose_world("Forearm.L", rx_deg=12.0 + br * 2.0)
        set_pose_world("Forearm.R", rx_deg=12.0 + br * 2.0)

    # 2. WALK (1.0 s loop @ 24 fps -> 25 frames)
    def anim_walk(t):
        ph = t * 2.0 * math.pi
        s = math.sin(ph)
        c = math.cos(ph)
        bounce = abs(math.sin(ph)) * 0.028 - 0.018
        set_pose_world("Hips", rx_deg=-2.5, ry_deg=s * 2.2, rz_deg=-s * 4.5, loc=(s * 0.014, 0.0, bounce))
        set_pose_world("Spine", rx_deg=-3.0, rz_deg=s * 4.0)
        set_pose_world("Chest", rx_deg=-1.5, rz_deg=s * 5.0)
        set_pose_world("Head", rx_deg=2.0, rz_deg=-s * 3.5)

        for side, sg in (("L", 1.0), ("R", -1.0)):
            ps = math.sin(ph + (0.0 if sg > 0 else math.pi))
            pc = math.cos(ph + (0.0 if sg > 0 else math.pi))
            thigh_rx = ps * 27.0
            knee_bend = max(0.0, -pc) * 42.0 + max(0.0, -ps) * 10.0
            foot_rx = -knee_bend * 0.35 + pc * 12.0
            set_pose_world(f"Thigh.{side}", rx_deg=thigh_rx)
            set_pose_world(f"Shin.{side}", rx_deg=-knee_bend)
            set_pose_world(f"Foot.{side}", rx_deg=foot_rx)

            # Arms swing opposite legs
            arm_rx = -ps * 22.0
            elbow_rx = 16.0 + max(0.0, -ps) * 20.0
            set_pose_world(f"UpperArm.{side}", rx_deg=arm_rx, ry_deg=(-4.0 if side == "L" else 4.0))
            set_pose_world(f"Forearm.{side}", rx_deg=elbow_rx)

    # 3. RUN (0.67 s loop @ 24 fps -> 17 frames)
    def anim_run(t):
        ph = t * 2.0 * math.pi
        s = math.sin(ph)
        bounce = abs(math.sin(ph)) * 0.068 - 0.028
        set_pose_world("Hips", rx_deg=-9.0, ry_deg=s * 3.5, rz_deg=-s * 7.5, loc=(s * 0.016, 0.0, bounce))
        set_pose_world("Spine", rx_deg=-7.5, rz_deg=s * 6.5)
        set_pose_world("Chest", rx_deg=-4.5, rz_deg=s * 9.0)
        set_pose_world("Head", rx_deg=11.0, rz_deg=-s * 6.5)

        for side, sg in (("L", 1.0), ("R", -1.0)):
            ps = math.sin(ph + (0.0 if sg > 0 else math.pi))
            pc = math.cos(ph + (0.0 if sg > 0 else math.pi))
            thigh_rx = ps * 48.0 + 4.0
            knee_bend = max(0.0, -pc) * 78.0 + max(0.0, -ps) * 24.0
            set_pose_world(f"Thigh.{side}", rx_deg=thigh_rx)
            set_pose_world(f"Shin.{side}", rx_deg=-knee_bend)
            set_pose_world(f"Foot.{side}", rx_deg=-6.0 + pc * 10.0)

            arm_rx = -ps * 46.0
            elbow_rx = 72.0 + max(0.0, -ps) * 18.0
            set_pose_world(f"UpperArm.{side}", rx_deg=arm_rx, ry_deg=(-6.0 if side == "L" else 6.0))
            set_pose_world(f"Forearm.{side}", rx_deg=elbow_rx)

    # 4. JUMP (0.83 s -> 21 frames)
    def anim_jump(t):
        if t < 0.25:
            u = t / 0.25
            k = math.sin(u * math.pi * 0.5)
            set_pose_world("Hips", rx_deg=-10.0 * k, loc=(0, 0, -0.14 * k))
            set_pose_world("Spine", rx_deg=-10.0 * k)
            set_pose_world("Thigh.L", rx_deg=34.0 * k)
            set_pose_world("Thigh.R", rx_deg=34.0 * k)
            set_pose_world("Shin.L", rx_deg=-58.0 * k)
            set_pose_world("Shin.R", rx_deg=-58.0 * k)
            set_pose_world("UpperArm.L", rx_deg=-28.0 * k)
            set_pose_world("UpperArm.R", rx_deg=-28.0 * k)
            set_pose_world("Forearm.L", rx_deg=32.0 * k)
            set_pose_world("Forearm.R", rx_deg=32.0 * k)
        elif t < 0.72:
            u = (t - 0.25) / 0.47
            k = math.sin(u * math.pi)
            set_pose_world("Hips", rx_deg=-6.0 * k, loc=(0, 0, 0.08 * k))
            set_pose_world("Spine", rx_deg=-4.0 * k)
            set_pose_world("Thigh.L", rx_deg=42.0 * k)
            set_pose_world("Shin.L", rx_deg=-68.0 * k)
            set_pose_world("Thigh.R", rx_deg=-16.0 * k)
            set_pose_world("Shin.R", rx_deg=-38.0 * k)
            set_pose_world("UpperArm.L", rx_deg=42.0 * k, ry_deg=-18.0 * k)
            set_pose_world("UpperArm.R", rx_deg=32.0 * k, ry_deg=18.0 * k)
            set_pose_world("Forearm.L", rx_deg=48.0 * k)
            set_pose_world("Forearm.R", rx_deg=42.0 * k)
        else:
            u = (t - 0.72) / 0.28
            k = math.sin(u * math.pi)
            set_pose_world("Hips", rx_deg=-8.0 * k, loc=(0, 0, -0.10 * k))
            set_pose_world("Thigh.L", rx_deg=26.0 * k)
            set_pose_world("Thigh.R", rx_deg=26.0 * k)
            set_pose_world("Shin.L", rx_deg=-42.0 * k)
            set_pose_world("Shin.R", rx_deg=-42.0 * k)
            set_pose_world("UpperArm.L", rx_deg=12.0 * k)
            set_pose_world("UpperArm.R", rx_deg=12.0 * k)

    bpy.context.scene.render.fps = 24
    make_clip("Idle", 61, anim_idle)
    make_clip("Walk", 25, anim_walk)
    make_clip("Run", 17, anim_run)
    make_clip("Jump", 21, anim_jump)
    reset_pose()
    bpy.ops.object.mode_set(mode="OBJECT")

    # Quick stats
    total_tris = 0
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            obj.data.calc_loop_triangles()
            total_tris += len(obj.data.loop_triangles)
    print(f"[char] built meshes={sum(1 for o in bpy.data.objects if o.type=='MESH')} tris={total_tris} bones={len(arm_obj.data.bones)}")

    # Export GLB
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        export_yup=True,
        export_skins=True,
        export_def_bones=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="Idle",
        export_optimize_animation_size=True,
        export_materials="EXPORT",
    )
    print(f"[char] exported {OUT_GLB} ({os.path.getsize(OUT_GLB)/1024:.1f} KB)")
    return arm_obj


def render_previews(preview_dir: str, arm_obj):
    os.makedirs(preview_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_specular_highlight = True
    scene.render.resolution_x = 640
    scene.render.resolution_y = 760
    scene.render.image_settings.file_format = "PNG"

    # Subtle neutral floor for grounding check
    bpy.ops.mesh.primitive_plane_add(size=4.0, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.data.materials.append(make_mat("Floor", srgb_to_lin("#6e7782"), roughness=0.9))

    cam_data = bpy.data.cameras.new("PrevCam")
    cam_data.lens = 50
    cam_obj = bpy.data.objects.new("PrevCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    def look_at(pos, target):
        cam_obj.location = Vector(pos)
        d = Vector(target) - Vector(pos)
        cam_obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()

    # Rest views (character faces +Y!)
    target = (0, 0, 0.88)
    views = [
        ("char_front.png", (0.0, 3.2, 1.05)),
        ("char_3q.png", (2.0, 2.5, 1.25)),
        ("char_back.png", (-0.8, -3.1, 1.15)),
    ]
    for fname, pos in views:
        look_at(pos, target)
        scene.render.filepath = os.path.join(preview_dir, fname)
        bpy.ops.render.render(write_still=True)

    # Walk mid-stride preview (frame 7 of Walk action)
    walk_act = bpy.data.actions.get("Walk")
    if walk_act:
        arm_obj.animation_data.action = walk_act
        scene.frame_set(7)
        look_at((2.8, 0.9, 1.15), (0, 0, 0.85))
        scene.render.filepath = os.path.join(preview_dir, "char_walk.png")
        bpy.ops.render.render(write_still=True)

        # Also check Run pose
        run_act = bpy.data.actions.get("Run")
        if run_act:
            arm_obj.animation_data.action = run_act
            scene.frame_set(5)
            look_at((2.9, 1.0, 1.10), (0, 0, 0.85))
            scene.render.filepath = os.path.join(preview_dir, "char_run.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = parse_args()
    arm = build_character()
    if args["preview_dir"]:
        render_previews(args["preview_dir"], arm)
