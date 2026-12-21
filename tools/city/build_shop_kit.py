"""Sculpt 4 modular AAA Nha Trang 3D facade modules in Blender 5.3 -> assets/models/nt_shop_kit.glb.
Convention (normalized width = 5.0 m along X in [-2.5, +2.5]):
  - Flush back wall at Blender Y = 0
  - Projects OUTWARD toward the street along Blender -Y (which maps to Three.js +Z!)
  - Height upward along Blender +Z (which maps to Three.js +Y!)
All 4 modules sit at origin (0,0,0) on export; preview image offsets them side-by-side temporarily.

Run:
  blender.exe --background --python tools/city/build_shop_kit.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = r"C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web"
OUT_GLB = os.path.join(ROOT, "assets", "models", "nt_shop_kit.glb")
OUT_PREV = r"C:\Users\chaub\.gemini\antigravity\brain\1963eff0-98d7-441a-88a3-d412bb5778ef\scratch\shop_kit_preview.png"
TEX_COLOR = os.path.join(ROOT, "assets", "textures", "NT_Shops_Color.jpg")

# Reset scene cleanly
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# 7 shared materials
def make_mat(name, color, rough=0.78, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return m

mat_shop = make_mat("Mat_ShopPBR", (0.85, 0.85, 0.85), rough=0.45, metal=0.05)
mat_stucco = make_mat("Mat_WallStucco", (0.90, 0.87, 0.81), rough=0.84, metal=0.0)
mat_woodstone = make_mat("Mat_WarmWoodStone", (0.68, 0.54, 0.40), rough=0.76, metal=0.0)
mat_upper = make_mat("Mat_UpperWall", (0.92, 0.90, 0.86), rough=0.82, metal=0.0)
mat_dark = make_mat("Mat_MetalDark", (0.14, 0.16, 0.19), rough=0.38, metal=0.75)
mat_silver = make_mat("Mat_MetalSilver", (0.76, 0.80, 0.84), rough=0.26, metal=0.88)
mat_glass = make_mat("Mat_BalconyGlass", (0.10, 0.20, 0.30), rough=0.08, metal=0.30)
mat_awning = make_mat("Mat_AwningStriped", (0.20, 0.50, 0.72), rough=0.72, metal=0.0)
mat_ac = make_mat("Mat_ACUnit", (0.84, 0.85, 0.83), rough=0.52, metal=0.18)
mat_plant = make_mat("Mat_PlanterFoliage", (0.22, 0.46, 0.20), rough=0.82, metal=0.0)

# Wire shop preview texture for Blender render (only slot 0 preview)
if os.path.exists(TEX_COLOR):
    nt = mat_shop.node_tree
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = bpy.data.images.load(TEX_COLOR)
    bsdf = nt.nodes.get("Principled BSDF")
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

def add_box(bm, cx, cy, cz, sx, sy, sz, bevel_w=0.0):
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = res["verts"]
    if bevel_w > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel_w, segments=1, affect='EDGES', clamp_overlap=True)
    return verts

def add_uv_quad_front(bm, uv_layer, x0, x1, z0, z1, y_pos, u0, u1, v0, v1):
    """Vertical quad facing Blender -Y (outward toward street)."""
    v_bl = bm.verts.new((x0, y_pos, z0))
    v_br = bm.verts.new((x1, y_pos, z0))
    v_tr = bm.verts.new((x1, y_pos, z1))
    v_tl = bm.verts.new((x0, y_pos, z1))
    f = bm.faces.new((v_bl, v_br, v_tr, v_tl))
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    return f

def add_uv_quad_sloped(bm, uv_layer, x0, x1, y0, z0, y1, z1, u0=0.0, u1=1.0, v0=0.0, v1=1.0):
    v_tl = bm.verts.new((x0, y0, z0))
    v_tr = bm.verts.new((x1, y0, z0))
    v_br = bm.verts.new((x1, y1, z1))
    v_bl = bm.verts.new((x0, y1, z1))
    f = bm.faces.new((v_bl, v_br, v_tr, v_tl))
    for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
        loop[uv_layer].uv = uv
    return f

def finalize_obj(name, bm, mat, parent=None, add_edge_split=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.verify()
    # Ensure box UV defaults exist if not manually set
    if not bm.loops.layers.uv.active:
        bm.loops.layers.uv.active = uv_layer
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    if add_edge_split:
        mod = obj.modifiers.new("EdgeSplit", 'EDGE_SPLIT')
        mod.split_angle = math.radians(36.0)
        mod.use_edge_angle = True
    return obj

def make_empty(name):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    return e

def box_uv(bm, scale=0.35):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)

# ============================================================
# 1. Mod_Ground_Shop (h = 4.1 m)
# ============================================================
m_gs = make_empty("Mod_Ground_Shop")

bm = bmesh.new()
uv = bm.loops.layers.uv.verify()
# Upper backlit signboard box projecting forward (Y=-0.36 m, Z=3.05..3.95 m)
add_uv_quad_front(bm, uv, -2.22, 2.22, 3.05, 3.95, -0.36, 0.01, 0.99, 0.78, 0.99)
# Lower recessed shopfront interior/doorway (Y=-0.04 m, Z=0.14..2.98 m)
add_uv_quad_front(bm, uv, -2.22, 2.22, 0.14, 2.98, -0.04, 0.01, 0.99, 0.01, 0.76)
# Side returns of signboard box (neutral top edge UV)
for sx, x_side in [(-1, -2.22), (1, 2.22)]:
    v0 = bm.verts.new((x_side, 0.0, 3.05))
    v1 = bm.verts.new((x_side, -0.36, 3.05))
    v2 = bm.verts.new((x_side, -0.36, 3.95))
    v3 = bm.verts.new((x_side, 0.0, 3.95))
    f = bm.faces.new((v0, v1, v2, v3) if sx > 0 else (v3, v2, v1, v0))
    for loop in f.loops:
        loop[uv].uv = (0.04, 0.90)
finalize_obj("GS_ShopFront", bm, mat_shop, m_gs)

bm = bmesh.new()
# Side pilasters, cornice, granite threshold step
add_box(bm, -2.36, -0.14, 2.05, 0.28, 0.28, 4.10, bevel_w=0.02)
add_box(bm, 2.36, -0.14, 2.05, 0.28, 0.28, 4.10, bevel_w=0.02)
add_box(bm, 0.0, -0.22, 4.04, 5.04, 0.44, 0.16, bevel_w=0.02)
add_box(bm, 0.0, -0.18, 0.07, 4.96, 0.36, 0.14, bevel_w=0.015)
box_uv(bm, 0.4)
finalize_obj("GS_Frame", bm, mat_stucco, m_gs)

bm = bmesh.new()
# Aluminum signboard frame bezel, rolling-shutter drum hood, LED lip, awning side struts
add_box(bm, 0.0, -0.37, 3.96, 4.50, 0.06, 0.05)
add_box(bm, 0.0, -0.37, 3.04, 4.50, 0.06, 0.05)
add_box(bm, -2.23, -0.37, 3.50, 0.05, 0.06, 0.94)
add_box(bm, 2.23, -0.37, 3.50, 0.05, 0.06, 0.94)
add_box(bm, 0.0, -0.15, 2.95, 4.42, 0.28, 0.18)  # shutter hood
add_box(bm, 0.0, -0.52, 3.98, 4.10, 0.24, 0.03)  # LED light lip
for sx in (-2.08, 2.08):
    add_box(bm, sx, -0.46, 2.48, 0.04, 0.88, 0.04)  # awning strut
box_uv(bm, 1.0)
finalize_obj("GS_Trim", bm, mat_dark, m_gs)

bm = bmesh.new()
uv = bm.loops.layers.uv.verify()
add_uv_quad_sloped(bm, uv, -2.18, 2.18, -0.10, 2.94, -0.94, 2.50, 0.0, 1.0, 0.18, 1.0)
add_uv_quad_front(bm, uv, -2.18, 2.18, 2.34, 2.50, -0.94, 0.0, 1.0, 0.0, 0.18)
finalize_obj("GS_Awning", bm, mat_awning, m_gs, add_edge_split=False)

# ============================================================
# 2. Mod_Ground_Cafe (h = 4.1 m)
# ============================================================
m_gc = make_empty("Mod_Ground_Cafe")

bm = bmesh.new()
uv = bm.loops.layers.uv.verify()
add_uv_quad_front(bm, uv, -2.18, 2.18, 3.04, 3.96, -0.40, 0.01, 0.99, 0.78, 0.99)
add_uv_quad_front(bm, uv, -2.18, 2.18, 0.14, 2.96, -0.05, 0.01, 0.99, 0.01, 0.76)
for sx, x_side in [(-1, -2.18), (1, 2.18)]:
    v0 = bm.verts.new((x_side, 0.0, 3.04))
    v1 = bm.verts.new((x_side, -0.40, 3.04))
    v2 = bm.verts.new((x_side, -0.40, 3.96))
    v3 = bm.verts.new((x_side, 0.0, 3.96))
    f = bm.faces.new((v0, v1, v2, v3) if sx > 0 else (v3, v2, v1, v0))
    for loop in f.loops:
        loop[uv].uv = (0.04, 0.90)
finalize_obj("GC_ShopFront", bm, mat_shop, m_gc)

bm = bmesh.new()
# Warm wood/stone flanking columns, projecting lintel, threshold step, twin planter boxes
add_box(bm, -2.34, -0.18, 2.05, 0.34, 0.36, 4.10, bevel_w=0.025)
add_box(bm, 2.34, -0.18, 2.05, 0.34, 0.36, 4.10, bevel_w=0.025)
add_box(bm, 0.0, -0.24, 4.04, 5.04, 0.48, 0.18, bevel_w=0.02)
add_box(bm, 0.0, -0.20, 0.07, 4.98, 0.40, 0.14, bevel_w=0.015)
for sx in (-2.05, 2.05):
    add_box(bm, sx, -0.46, 0.28, 0.56, 0.44, 0.44, bevel_w=0.02)
box_uv(bm, 0.45)
finalize_obj("GC_Frame", bm, mat_woodstone, m_gc)

bm = bmesh.new()
add_box(bm, 0.0, -0.42, 3.97, 4.42, 0.07, 0.05)
add_box(bm, 0.0, -0.42, 3.03, 4.42, 0.07, 0.05)
add_box(bm, 0.0, -0.60, 4.00, 3.95, 0.32, 0.03)
for sx in (-1.18, 1.18):
    add_box(bm, sx, -0.07, 1.55, 0.05, 0.06, 2.82)
box_uv(bm, 1.0)
finalize_obj("GC_Trim", bm, mat_dark, m_gc)

bm = bmesh.new()
uv = bm.loops.layers.uv.verify()
add_uv_quad_sloped(bm, uv, -2.22, 2.22, -0.12, 2.96, -1.04, 2.48, 0.0, 1.0, 0.18, 1.0)
add_uv_quad_front(bm, uv, -2.22, 2.22, 2.30, 2.48, -1.04, 0.0, 1.0, 0.0, 0.18)
finalize_obj("GC_Awning", bm, mat_awning, m_gc, add_edge_split=False)

bm = bmesh.new()
for sx in (-2.05, 2.05):
    lobes = [
        (0.0, -0.46, 0.72, 0.25, 1.05),
        (-0.15, -0.44, 0.62, 0.19, 0.95),
        (0.15, -0.48, 0.64, 0.19, 0.92),
        (-0.08, -0.50, 0.84, 0.17, 1.08),
        (0.10, -0.42, 0.86, 0.16, 1.05),
        (0.0, -0.45, 0.98, 0.14, 1.15),
    ]
    for (ox, oy, oz, r, sz) in lobes:
        ret = bmesh.ops.create_icosphere(
            bm, subdivisions=2, radius=r,
            matrix=Matrix.Translation((sx + ox, oy, oz)) @ Matrix.Diagonal((1.0, 0.92, sz, 1.0))
        )
        for v in ret['verts']:
            for f in v.link_faces:
                f.smooth = True
box_uv(bm, 1.0)
finalize_obj("GC_Plant", bm, mat_plant, m_gc, add_edge_split=False)

# ============================================================
# 3. Mod_Upper_Shophouse (h = 3.3 m)
# ============================================================
m_us = make_empty("Mod_Upper_Shophouse")

bm = bmesh.new()
# Back recessed alcove surround + side divider fins + cantilevered balcony slab + rain cornice
add_box(bm, 0.0, -0.41, 0.09, 5.00, 0.82, 0.18, bevel_w=0.015)   # balcony floor slab
add_box(bm, 0.0, -0.22, 3.21, 5.04, 0.44, 0.18, bevel_w=0.015)   # top eyebrow cornice
add_box(bm, -2.40, -0.22, 1.65, 0.22, 0.44, 3.30, bevel_w=0.015) # left fin
add_box(bm, 2.40, -0.22, 1.65, 0.22, 0.44, 3.30, bevel_w=0.015)  # right fin
add_box(bm, -1.85, -0.10, 1.65, 0.88, 0.20, 3.00)                # left wall pier
add_box(bm, 1.85, -0.10, 1.65, 0.88, 0.20, 3.00)                 # right wall pier
add_box(bm, 0.0, -0.10, 2.94, 2.90, 0.20, 0.44)                  # header beam above doors
box_uv(bm, 0.4)
finalize_obj("US_Wall", bm, mat_upper, m_us)

bm = bmesh.new()
# Recessed tall balcony sliding glass door & flanking window panel
add_box(bm, 0.0, -0.05, 1.46, 2.86, 0.06, 2.54)
box_uv(bm, 0.5)
finalize_obj("US_Glass", bm, mat_glass, m_us, add_edge_split=False)

bm = bmesh.new()
# Balcony guardrail (Y = -0.78 m): top rail, bottom rail, corner posts, 11 vertical balusters + door mullions
add_box(bm, 0.0, -0.78, 1.06, 4.78, 0.06, 0.05)
add_box(bm, 0.0, -0.78, 0.24, 4.78, 0.05, 0.04)
for bx in [-2.36 + i * (4.72 / 12.0) for i in range(13)]:
    w = 0.06 if abs(bx) > 2.3 else 0.03
    add_box(bm, bx, -0.78, 0.65, w, w, 0.86)
for sx in (-2.36, 2.36):
    add_box(bm, sx, -0.44, 1.06, 0.05, 0.72, 0.05)
# Door frame mullions
for mx in (-1.42, -0.48, 0.48, 1.42):
    add_box(bm, mx, -0.08, 1.46, 0.05, 0.08, 2.56)
add_box(bm, 0.0, -0.08, 1.85, 2.88, 0.06, 0.05)
box_uv(bm, 1.0)
finalize_obj("US_Metal", bm, mat_dark, m_us)

bm = bmesh.new()
# Outdoor AC condenser unit + brackets on right pier
add_box(bm, 1.88, -0.34, 0.74, 0.72, 0.28, 0.52, bevel_w=0.02)
add_box(bm, 1.66, -0.30, 0.44, 0.04, 0.34, 0.08)
add_box(bm, 2.10, -0.30, 0.44, 0.04, 0.34, 0.08)
box_uv(bm, 1.0)
finalize_obj("US_AC", bm, mat_ac, m_us)

# ============================================================
# 4. Mod_Upper_Hotel (h = 3.3 m)
# ============================================================
m_uh = make_empty("Mod_Upper_Hotel")

bm = bmesh.new()
add_box(bm, 0.0, -0.46, 0.10, 5.02, 0.92, 0.20, bevel_w=0.02)    # deep sleek balcony deck
add_box(bm, 0.0, -0.38, 3.21, 5.02, 0.76, 0.18, bevel_w=0.02)    # overhanging soffit band
add_box(bm, -2.38, -0.30, 1.65, 0.26, 0.60, 3.30, bevel_w=0.02)  # champagne concrete pilaster L
add_box(bm, 2.38, -0.30, 1.65, 0.26, 0.60, 3.30, bevel_w=0.02)   # champagne concrete pilaster R
add_box(bm, 0.0, -0.10, 3.04, 4.56, 0.20, 0.22)                  # top reveal lintel
box_uv(bm, 0.35)
finalize_obj("UH_Wall", bm, mat_upper, m_uh)

bm = bmesh.new()
# Full-width coastal hotel glass sliding door ONLY (emissive interior room glow)
add_box(bm, 0.0, -0.06, 1.56, 4.46, 0.07, 2.74)
box_uv(bm, 0.4)
finalize_obj("UH_Glass", bm, mat_glass, m_uh, add_edge_split=False)

bm = bmesh.new()
# Exterior frameless tinted-glass balcony balustrade (NON-emissive reflective glass!)
add_box(bm, 0.0, -0.88, 0.63, 4.54, 0.04, 0.86)
box_uv(bm, 0.4)
finalize_obj("UH_Balustrade", bm, mat_glass, m_uh, add_edge_split=False)

bm = bmesh.new()
# Brushed aluminum top handrail & sleek vertical door mullions
add_box(bm, 0.0, -0.88, 1.07, 4.58, 0.06, 0.05)
for mx in (-1.50, -0.50, 0.50, 1.50):
    add_box(bm, mx, -0.09, 1.56, 0.05, 0.08, 2.76)
box_uv(bm, 1.0)
finalize_obj("UH_Metal", bm, mat_silver, m_uh)

# ============================================================
# Export GLB at origin (0,0,0) with EdgeSplit applied!
# ============================================================
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format='GLB',
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_yup=True,
)
print(f"DONE export: {OUT_GLB} ({round(os.path.getsize(OUT_GLB) / 1024.0, 1)} KB)")

# ============================================================
# Quick side-by-side preview render for visual inspection
# ============================================================
m_gs.location = (-8.4, 0.0, 0.0)
m_gc.location = (-2.8, 0.0, 0.0)
m_us.location = (2.8, 0.0, 0.0)
m_uh.location = (8.4, 0.0, 0.0)

cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 35
cam = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam)
cam.location = (2.5, -18.5, 4.2)
direction = Vector((0.0, 0.0, 2.0)) - cam.location
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam

sun_data = bpy.data.lights.new("Sun", type='SUN')
sun_data.energy = 3.2
sun = bpy.data.objects.new("Sun", sun_data)
scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(52), math.radians(15), math.radians(32))

world = bpy.data.worlds.new("W")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.72, 0.84, 0.96, 1.0)
bg.inputs["Strength"].default_value = 0.8

scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1280
scene.render.resolution_y = 640
scene.render.filepath = OUT_PREV
bpy.ops.render.render(write_still=True)
print("SAVED preview:", OUT_PREV)
