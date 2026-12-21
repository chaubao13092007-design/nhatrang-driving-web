"""Sculpted lightweight AI traffic kit (Sedan, 45-seat Tour Coach, Scooter + separate Rider).

Exports: assets/models/nt_traffic_kit.glb (Y-up in Three.js, +Z forward, wheels grounded on Y=0).
In Blender Z-up before glTF Y-up conversion:
  Blender X -> Three X
  Blender -Y -> Three Z  (so Blender -Y = FORWARD!)
  Blender Z -> Three Y   (up!)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

OUT_GLB = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models", "nt_traffic_kit.glb")
)

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


def make_mat(name, color, roughness=0.5, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return m


mat_body = make_mat("Body", (0.85, 0.85, 0.88), roughness=0.22, metallic=0.45)
mat_glass = make_mat("Glass", (0.08, 0.14, 0.22), roughness=0.06, metallic=0.30)
mat_tire = make_mat("Tire", (0.08, 0.085, 0.095), roughness=0.92, metallic=0.0)
mat_trim = make_mat("Trim", (0.82, 0.85, 0.88), roughness=0.22, metallic=0.85)
mat_head = make_mat("Head", (1.0, 0.96, 0.85), roughness=0.20, metallic=0.0)
mat_tail = make_mat("Tail", (0.72, 0.08, 0.08), roughness=0.22, metallic=0.0)
mat_rider = make_mat("Rider", (0.85, 0.85, 0.85), roughness=0.80, metallic=0.0)


def finalize(name, bm, mat, edge_split_deg=38.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    if edge_split_deg is not None:
        mod = obj.modifiers.new("ES", "EDGE_SPLIT")
        mod.split_angle = math.radians(edge_split_deg)
    return obj


def add_box(bm, cx, cy, cz, sx, sy, sz, bevel_w=0.0, rot=None):
    mat = Matrix.Translation((cx, cy, cz))
    if rot is not None:
        mat = mat @ rot.to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    if bevel_w > 0:
        edges = list({e for v in ret["verts"] for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel_w, segments=2, affect="EDGES", clamp_overlap=True)
    return ret["verts"]


def add_cyl_x(bm, cx, cy, cz, r, width, segs=16):
    rot = Matrix.Rotation(math.pi * 0.5, 4, "Y")
    mat = Matrix.Translation((cx, cy, cz)) @ rot
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=width, matrix=mat
    )
    return ret["verts"]


def add_loft_sections(bm, sections, cap_ends=True):
    """Loft a list of cross-sections (each list of Vector points around a closed loop)."""
    rings = [[bm.verts.new(p) for p in sec] for sec in sections]
    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(n):
            kn = (k + 1) % n
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    if cap_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def rect_loop(y, half_w_bot, z_bot, half_w_mid, z_mid, half_w_top, z_top):
    """8-point automotive cross-section loop in XZ plane at Blender Y."""
    return [
        Vector((-half_w_bot, y, z_bot)),
        Vector((0.0, y, z_bot)),
        Vector((half_w_bot, y, z_bot)),
        Vector((half_w_mid, y, z_mid)),
        Vector((half_w_top, y, z_top)),
        Vector((0.0, y, z_top + 0.02)),
        Vector((-half_w_top, y, z_top)),
        Vector((-half_w_mid, y, z_mid)),
    ]


# ============================================================
# 1. MODERN SEDAN (Toyota Vios / Xanh SM VF5 style, -Y forward)
#    Length ~4.46 m (Y in [-2.23, 2.23]), Width ~1.78 m
# ============================================================
bm_body = bmesh.new()
# Sculpted lower body + hood + trunk + inward cabin tumblehome!
sedan_sections = [
    # y,       hw_b, z_b,  hw_m, z_m,  hw_t, z_t
    rect_loop(-2.22, 0.72, 0.24, 0.80, 0.50, 0.72, 0.70),   # front bumper tip
    rect_loop(-2.00, 0.84, 0.22, 0.89, 0.58, 0.84, 0.79),   # nose / headlights
    rect_loop(-1.12, 0.87, 0.20, 0.91, 0.62, 0.84, 0.90),   # cowl / windshield base
    rect_loop(-0.48, 0.86, 0.20, 0.90, 0.64, 0.69, 1.40),   # A-pillar top / front roof
    rect_loop(0.56,  0.86, 0.20, 0.90, 0.65, 0.68, 1.42),   # rear roof / C-pillar top
    rect_loop(1.42,  0.86, 0.22, 0.89, 0.66, 0.80, 0.97),   # rear decklid base
    rect_loop(2.04,  0.82, 0.24, 0.86, 0.64, 0.78, 0.92),   # trunk lip
    rect_loop(2.22,  0.70, 0.28, 0.77, 0.54, 0.70, 0.82),   # rear bumper tip
]
add_loft_sections(bm_body, sedan_sections, cap_ends=True)
# Subtle flared fender lips over wheels + side mirrors on stalks!
for sx in (-1.0, 1.0):
    add_box(bm_body, sx * 0.88, -0.68, 0.93, 0.08, 0.05, 0.06, bevel_w=0.01)  # mirror stalk
    add_box(bm_body, sx * 0.96, -0.68, 0.95, 0.14, 0.14, 0.10, bevel_w=0.025) # mirror cap
# Recessed tinted windshield, rear window, and tapered side windows framed INSIDE body tumblehome!
for sx in (-1.0, 1.0):
    add_box(bm_body, sx * 0.725, 0.04, 1.16, 0.035, 0.11, 0.44, rot=Euler((0.0, sx * -0.32, 0.0)))
finalize("Car_Body", bm_body, mat_body, 38.0)

bm_glass = bmesh.new()
# Tapered tinted windshield, rear window & crisp flush side windows emerging cleanly from cabin tumblehome
win_sections = [
    rect_loop(-1.07, 0.78, 0.92, 0.82, 1.07, 0.67, 1.35),
    rect_loop(-0.46, 0.81, 0.93, 0.84, 1.12, 0.67, 1.37),
    rect_loop(0.55,  0.81, 0.94, 0.84, 1.13, 0.66, 1.38),
    rect_loop(1.34,  0.76, 0.97, 0.79, 1.08, 0.66, 1.34),
]
add_loft_sections(bm_glass, win_sections, cap_ends=True)
# Dark front lower grille + rear diffuser recessed smoothly
add_box(bm_glass, 0.0, -2.20, 0.44, 1.02, 0.08, 0.20, bevel_w=0.015)
add_box(bm_glass, 0.0, 2.20, 0.36, 1.16, 0.08, 0.14, bevel_w=0.015)
finalize("Car_Glass", bm_glass, mat_glass, 30.0)

bm_tire = bmesh.new()
bm_trim = bmesh.new()
for wx, wy in [(-0.82, -1.32), (0.82, -1.32), (-0.82, 1.34), (0.82, 1.34)]:
    add_cyl_x(bm_tire, wx, wy, 0.32, 0.32, 0.22, segs=18)
    s = -1.0 if wx < 0 else 1.0
    add_cyl_x(bm_trim, wx + s * 0.095, wy, 0.32, 0.20, 0.05, segs=12)
# Chrome grille bar + front/rear plates
add_box(bm_trim, 0.0, -2.21, 0.60, 1.06, 0.06, 0.04, bevel_w=0.008)
add_box(bm_trim, 0.0, -2.23, 0.40, 0.44, 0.03, 0.11)
add_box(bm_trim, 0.0, 2.22, 0.68, 0.44, 0.03, 0.11)
finalize("Car_Tire", bm_tire, mat_tire, 45.0)
finalize("Car_Trim", bm_trim, mat_trim, 40.0)

bm_head = bmesh.new()
for sx in (-1.0, 1.0):
    add_box(bm_head, sx * 0.62, -2.14, 0.66, 0.34, 0.14, 0.10, bevel_w=0.02, rot=Euler((0.0, 0.0, sx * 0.16)))
finalize("Car_Head", bm_head, mat_head, 40.0)

bm_tail = bmesh.new()
for sx in (-1.0, 1.0):
    add_box(bm_tail, sx * 0.62, 2.13, 0.74, 0.38, 0.12, 0.11, bevel_w=0.02, rot=Euler((0.0, 0.0, -sx * 0.10)))
finalize("Car_Tail", bm_tail, mat_tail, 40.0)


# ============================================================
# 2. 45-SEAT TOURIST COACH (Hyundai Universe style, -Y forward)
#    Length ~9.6 m (Y in [-4.8, 4.8]), Width ~2.48 m, Height ~3.26 m
# ============================================================
bm_b = bmesh.new()
bus_sections = [
    rect_loop(-4.78, 1.08, 0.38, 1.20, 1.35, 1.12, 2.95),
    rect_loop(-4.42, 1.20, 0.36, 1.24, 1.65, 1.18, 3.16),
    rect_loop(0.0,   1.22, 0.36, 1.25, 1.75, 1.20, 3.20),
    rect_loop(4.42,  1.20, 0.36, 1.24, 1.65, 1.18, 3.16),
    rect_loop(4.76,  1.06, 0.42, 1.18, 1.45, 1.12, 2.96),
]
add_loft_sections(bm_b, bus_sections, cap_ends=True)
# Rooftop aerodynamic AC unit + side mirrors on arms
add_box(bm_b, 0.0, -0.35, 3.30, 1.82, 3.20, 0.28, bevel_w=0.06)
for sx in (-1.0, 1.0):
    add_box(bm_b, sx * 1.28, -4.45, 2.02, 0.18, 0.14, 0.06)
    add_box(bm_b, sx * 1.36, -4.50, 1.92, 0.12, 0.18, 0.36, bevel_w=0.025)
finalize("Bus_Body", bm_b, mat_body, 36.0)

bm_bg = bmesh.new()
# Curved front panoramic windshield + recessed side window band + dark mullions
add_box(bm_bg, 0.0, -4.74, 2.02, 2.18, 0.16, 1.32, bevel_w=0.04)
add_box(bm_bg, 0.0, 0.12, 2.18, 2.53, 8.20, 1.02, bevel_w=0.02)
add_box(bm_bg, 0.0, -4.77, 0.62, 1.64, 0.08, 0.28, bevel_w=0.015)
finalize("Bus_Glass", bm_bg, mat_glass, 30.0)

bm_bt = bmesh.new()
bm_btr = bmesh.new()
for wx, wy in [(-1.14, -2.92), (1.14, -2.92), (-1.14, 2.75), (1.14, 2.75)]:
    add_cyl_x(bm_bt, wx, wy, 0.48, 0.48, 0.32, segs=18)
    s = -1.0 if wx < 0 else 1.0
    add_cyl_x(bm_btr, wx + s * 0.13, wy, 0.48, 0.28, 0.06, segs=12)
add_box(bm_btr, 0.0, -4.79, 0.46, 0.50, 0.04, 0.14)
add_box(bm_btr, 0.0, 4.78, 0.68, 0.50, 0.04, 0.14)
# Subtle vertical window mullions along bus sides
for my in (-2.8, -1.2, 0.4, 2.0, 3.6):
    for sx in (-1.0, 1.0):
        add_box(bm_btr, sx * 1.27, my, 2.18, 0.02, 0.06, 1.02)
finalize("Bus_Tire", bm_bt, mat_tire, 45.0)
finalize("Bus_Trim", bm_btr, mat_trim, 40.0)

bm_bh = bmesh.new()
for sx in (-1.0, 1.0):
    add_box(bm_bh, sx * 0.88, -4.75, 0.90, 0.42, 0.12, 0.18, bevel_w=0.025)
finalize("Bus_Head", bm_bh, mat_head, 40.0)

bm_btl = bmesh.new()
for sx in (-1.0, 1.0):
    add_box(bm_btl, sx * 0.92, 4.74, 1.12, 0.34, 0.12, 0.52, bevel_w=0.025)
finalize("Bus_Tail", bm_btl, mat_tail, 40.0)


# ============================================================
# 3. MODERN SCOOTER + SEPARATE RIDER (Honda Vision style, -Y forward)
# ============================================================
bm_mb = bmesh.new()
# Curved front apron / legshield + rear side panels + headlight cowling
add_box(bm_mb, 0.0, -0.50, 0.68, 0.38, 0.24, 0.58, bevel_w=0.06, rot=Euler((0.24, 0.0, 0.0)))
add_box(bm_mb, 0.0, -0.44, 1.00, 0.36, 0.20, 0.18, bevel_w=0.04)  # handlebar nacelle
add_box(bm_mb, 0.0, 0.32, 0.58, 0.34, 0.72, 0.30, bevel_w=0.06)   # rear side body panels
add_box(bm_mb, 0.0, -0.62, 0.42, 0.18, 0.28, 0.12, bevel_w=0.03)  # front fender
finalize("Moto_Body", bm_mb, mat_body, 38.0)

bm_md = bmesh.new()
# Front & rear matte tires + floorboard + contoured seat + handlebars + stalked mirrors + exhaust
add_cyl_x(bm_md, 0.0, -0.62, 0.26, 0.26, 0.10, segs=16)
add_cyl_x(bm_md, 0.0, 0.58, 0.26, 0.26, 0.11, segs=16)
add_box(bm_md, 0.0, -0.06, 0.32, 0.34, 0.64, 0.09, bevel_w=0.02)  # floorboard
add_box(bm_md, 0.0, 0.28, 0.76, 0.28, 0.66, 0.14, bevel_w=0.045)  # seat
add_box(bm_md, 0.0, -0.38, 1.00, 0.68, 0.06, 0.06, bevel_w=0.015) # handlebar
for sx in (-1.0, 1.0):
    add_box(bm_md, sx * 0.28, -0.36, 1.12, 0.02, 0.02, 0.22)      # mirror stalk
    add_box(bm_md, sx * 0.32, -0.36, 1.24, 0.10, 0.04, 0.07, bevel_w=0.01) # mirror
add_box(bm_md, 0.18, 0.48, 0.34, 0.09, 0.50, 0.09, bevel_w=0.02)  # exhaust muffler
finalize("Moto_Dark", bm_md, mat_tire, 40.0)

bm_mr = bmesh.new()
# Seated rider (separate mesh so rider jacket color is independent of scooter paint!)
add_box(bm_mr, 0.0, 0.24, 1.14, 0.38, 0.24, 0.50, bevel_w=0.07, rot=Euler((-0.14, 0.0, 0.0)))  # torso
for sx in (-1.0, 1.0):
    # Bent arms gripping handlebars
    add_box(bm_mr, sx * 0.23, -0.06, 1.14, 0.10, 0.52, 0.11, bevel_w=0.035, rot=Euler((0.36, 0.0, sx * 0.12)))
    # Thighs & shins resting on floorboard
    add_box(bm_mr, sx * 0.16, -0.06, 0.72, 0.14, 0.44, 0.15, bevel_w=0.04, rot=Euler((0.12, 0.0, 0.0)))
    add_box(bm_mr, sx * 0.15, -0.22, 0.52, 0.12, 0.14, 0.38, bevel_w=0.035, rot=Euler((-0.18, 0.0, 0.0)))
# Helmet (smooth UV sphere!)
ret = bmesh.ops.create_uvsphere(bm_mr, u_segments=14, v_segments=10, radius=0.145, matrix=Matrix.Translation((0.0, 0.18, 1.56)) @ Matrix.Diagonal((0.94, 1.04, 1.0, 1.0)))
finalize("Moto_Rider", bm_mr, mat_rider, 48.0)

bm_mh = bmesh.new()
add_box(bm_mh, 0.0, -0.58, 0.96, 0.18, 0.08, 0.11, bevel_w=0.025)
finalize("Moto_Head", bm_mh, mat_head, 40.0)

bm_mt = bmesh.new()
add_box(bm_mt, 0.0, 0.70, 0.70, 0.20, 0.08, 0.09, bevel_w=0.02)
finalize("Moto_Tail", bm_mt, mat_tail, 40.0)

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
