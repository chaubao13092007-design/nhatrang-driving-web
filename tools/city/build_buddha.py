"""Sculpted Kim Thân Phật Tổ (Chùa Long Sơn, Nha Trang) — dignified seated statue on double lotus throne.

Exports: assets/models/longson_buddha.glb (Three.js Y-up, +Z facing south-east forward, base at Y=0).
In Blender Z-up: -Y is forward (+Z in Three.js), total height ~15.8 m matching drum top y = by + 6.15.
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

OUT_GLB = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models", "longson_buddha.glb")
)

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


def make_mat(name, color, roughness=0.72, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return m


mat_white = make_mat("Buddha_White", (0.94, 0.94, 0.92), roughness=0.72)
mat_lotus = make_mat("Buddha_Lotus", (0.92, 0.92, 0.90), roughness=0.75)
mat_hair = make_mat("Buddha_Hair", (0.14, 0.16, 0.19), roughness=0.82)


def finalize(name, bm, mat):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def add_loft(bm, rings_spec, segs=24, cap_bot=True, cap_top=True):
    """rings_spec: list of (Vector center, rx, ry, twist_rad)."""
    rings = []
    for c, rx, ry, tw in rings_spec:
        ring = []
        for i in range(segs):
            a = (i / segs) * math.tau + tw
            ring.append(bm.verts.new(Vector((c.x + math.cos(a) * rx, c.y + math.sin(a) * ry, c.z))))
        rings.append(ring)
    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for i in range(segs):
            inext = (i + 1) % segs
            bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
    if cap_bot:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top:
        bm.faces.new(rings[-1])


def add_sphere(bm, center, scale, u=20, v=14):
    mat = Matrix.Translation(center) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0, matrix=mat)


# ============================================================
# 1. Double-tier 16-petal lotus throne (Z = 0.0 .. 1.95 m)
# ============================================================
bm_lot = bmesh.new()
add_loft(
    bm_lot,
    [
        (Vector((0, 0, 0.0)), 5.8, 5.8, 0.0),
        (Vector((0, 0, 0.45)), 6.1, 6.1, 0.0),
        (Vector((0, 0, 1.05)), 5.7, 5.7, 0.0),
        (Vector((0, 0, 1.75)), 6.35, 6.35, 0.0),
        (Vector((0, 0, 1.98)), 6.05, 6.05, 0.0),
    ],
    segs=32,
)
# Upper & lower carved lotus petals radiating smoothly around the seat rim
for tier, (z_c, r_c, tilt, sx, sy, sz, phase) in enumerate([
    (1.38, 5.95, 0.48, 0.92, 0.56, 1.15, 0.0),
    (0.75, 5.72, 2.55, 0.88, 0.52, 0.98, math.pi / 16.0),
]):
    for i in range(16):
        a = (i / 16.0) * math.tau + phase
        px, py = math.cos(a) * r_c, math.sin(a) * r_c
        rot = Euler((tilt, 0.0, a - math.pi * 0.5), "XYZ").to_matrix().to_4x4()
        mat = Matrix.Translation((px, py, z_c)) @ rot @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_uvsphere(bm_lot, u_segments=12, v_segments=8, radius=1.0, matrix=mat)
finalize("Buddha_Lotus", bm_lot, mat_lotus)

# ============================================================
# 2. Seated Statue Body (Padmasana crossed legs, draped robe, mudra, head)
#    Z = 1.85 .. 15.2 m
# ============================================================
bm_b = bmesh.new()

# Crossed legs base (padmasana triangle cushion smoothly tapering into waist)
add_loft(
    bm_b,
    [
        (Vector((0, -0.35, 1.85)), 5.35, 3.85, 0.0),
        (Vector((0, -0.55, 2.65)), 5.55, 4.10, 0.0),
        (Vector((0, -0.42, 3.45)), 4.95, 3.55, 0.0),
        (Vector((0, -0.18, 4.20)), 3.95, 2.75, 0.0),
        (Vector((0, 0.02, 5.05)), 3.25, 2.25, 0.0),
    ],
    segs=28,
)
# Knees & folded shins across front lap (-Y forward)
for s in (-1.0, 1.0):
    add_sphere(bm_b, Vector((s * 3.85, -1.55, 2.75)), (2.05, 1.95, 1.38), u=18, v=12)
    add_sphere(bm_b, Vector((s * 2.05, -2.55, 2.55)), (2.25, 1.32, 1.08), u=16, v=10)

# Draped kasaya torso (graceful bell-shaped shoulders to serene waist)
add_loft(
    bm_b,
    [
        (Vector((0, 0.05, 4.35)), 3.18, 2.18, 0.0),
        (Vector((0, 0.08, 5.65)), 2.95, 2.08, 0.0),
        (Vector((0, 0.04, 7.15)), 3.10, 2.18, 0.0),
        (Vector((0, 0.00, 8.60)), 3.48, 2.22, 0.0),
        (Vector((0, 0.05, 9.75)), 3.18, 1.96, 0.0),
        (Vector((0, 0.08, 10.45)), 2.30, 1.56, 0.0),
        (Vector((0, 0.06, 10.95)), 1.25, 1.18, 0.0),
    ],
    segs=28,
)

# Subtle sculpted draped robe diagonal fold across chest
for s in (-1.0, 1.0):
    fold_pts = []
    for k in range(8):
        t = k / 7.0
        fx = s * (1.2 + t * 1.45)
        fy = -1.78 - 0.35 * math.sin(t * math.pi)
        fz = 5.4 + t * 4.5
        fold_pts.append((Vector((fx, fy, fz)), 0.44, 0.34, 0.0))
    add_loft(bm_b, fold_pts, segs=10)

# Draped arms descending gracefully into Dhyana meditation mudra on the lap
for s in (-1.0, 1.0):
    arm_pts = [
        (Vector((s * 2.75, 0.05, 9.55)), 1.08, 1.06, 0.0),
        (Vector((s * 3.32, -0.10, 8.20)), 1.02, 1.04, 0.0),
        (Vector((s * 3.45, -0.45, 6.45)), 0.96, 1.00, 0.0),
        (Vector((s * 3.02, -1.20, 4.95)), 0.88, 0.90, 0.0),
        (Vector((s * 1.85, -2.18, 4.32)), 0.74, 0.72, 0.0),
        (Vector((s * 0.55, -2.42, 4.25)), 0.58, 0.52, 0.0),
    ]
    add_loft(bm_b, arm_pts, segs=16)
# Stacked cupped hands in lap (dhyana mudra)
add_sphere(bm_b, Vector((0.0, -2.45, 4.30)), (1.18, 0.72, 0.46), u=16, v=10)
add_sphere(bm_b, Vector((0.0, -2.42, 4.58)), (0.96, 0.58, 0.34), u=14, v=8)

# Neck & serene oval head
add_loft(
    bm_b,
    [
        (Vector((0, 0.04, 10.65)), 1.22, 1.18, 0.0),
        (Vector((0, 0.00, 11.45)), 1.02, 1.00, 0.0),
        (Vector((0, -0.05, 11.95)), 1.15, 1.18, 0.0),
    ],
    segs=20,
)
# Head
add_sphere(bm_b, Vector((0, -0.06, 13.35)), (1.68, 1.76, 2.02), u=28, v=20)
# Nose bridge & soft chin contour
add_loft(
    bm_b,
    [
        (Vector((0, -1.78, 13.55)), 0.18, 0.14, 0.0),
        (Vector((0, -1.94, 13.02)), 0.24, 0.20, 0.0),
        (Vector((0, -1.80, 12.82)), 0.22, 0.14, 0.0),
    ],
    segs=10,
)
# Softly curved brow & closed eyelids (white stone relief!) + serene smile
for s in (-1.0, 1.0):
    add_sphere(bm_b, Vector((s * 0.56, -1.66, 13.62)), (0.36, 0.16, 0.12), u=10, v=6)  # brow ridge
    add_sphere(bm_b, Vector((s * 0.54, -1.64, 13.34)), (0.30, 0.15, 0.11), u=10, v=6)  # closed eyelid
    # Elongated serene earlobes
    add_loft(
        bm_b,
        [
            (Vector((s * 1.66, -0.02, 13.60)), 0.24, 0.34, 0.0),
            (Vector((s * 1.78, 0.00, 12.80)), 0.22, 0.30, 0.0),
            (Vector((s * 1.68, -0.04, 11.78)), 0.18, 0.22, 0.0),
        ],
        segs=10,
    )
add_sphere(bm_b, Vector((0, -1.62, 12.42)), (0.42, 0.18, 0.10), u=10, v=6)  # gentle lips
finalize("Buddha_Body", bm_b, mat_white)

# ============================================================
# 3. Curly dark hair cap + Ushnisha cranial bun
# ============================================================
bm_h = bmesh.new()
ret = bmesh.ops.create_uvsphere(
    bm_h, u_segments=26, v_segments=18, radius=1.0,
    matrix=Matrix.Translation((0.0, 0.10, 13.95)) @ Matrix.Diagonal((1.72, 1.78, 1.62, 1.0))
)
# Trim lower front vertices below hairline so white forehead shines cleanly
to_del = [v for v in bm_h.verts if v.co.z < 13.65 and v.co.y < -0.55]
bmesh.ops.delete(bm_h, geom=to_del, context="VERTS")
# Top ushnisha bun
add_sphere(bm_h, Vector((0.0, 0.14, 15.55)), (0.86, 0.86, 0.78), u=18, v=12)
finalize("Buddha_Hair", bm_h, mat_hair)

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_apply=True,
    export_texcoords=False,
    export_normals=True,
    export_materials="EXPORT",
    export_yup=True,
)
print(f"DONE export: {OUT_GLB} ({round(os.path.getsize(OUT_GLB) / 1024.0, 1)} KB)")
