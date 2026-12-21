"""Generate matching PBR maps (Normal, Roughness, Night Emissive) from NT_Shops_Color.jpg.
Run via Blender 5.3:
  blender.exe --background --python tools/city/build_shop_pbr.py
"""
import os
import bpy
import numpy as np

ROOT = r"C:\Users\chaub\.gemini\antigravity\scratch\nhatrang-driving-web"
TEX_DIR = os.path.join(ROOT, "assets", "textures")
SRC = os.path.join(TEX_DIR, "NT_Shops_Color.jpg")
OUT_NORMAL = os.path.join(TEX_DIR, "NT_Shops_Normal.png")
OUT_ROUGH = os.path.join(TEX_DIR, "NT_Shops_Rough.png")
OUT_EMIS = os.path.join(TEX_DIR, "NT_Shops_Emissive.jpg")

img = bpy.data.images.load(SRC)
W, H = img.size[0], img.size[1]
px = np.array(img.pixels[:], dtype=np.float32).reshape((H, W, 4))
rgb = px[:, :, :3]
lum = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]

# 1. Tangent-space Normal map from multi-scale Sobel gradient of luminance heightfield
def sobel(arr):
    p = np.pad(arr, 1, mode='edge')
    gx = (
        -p[:-2, :-2] + p[:-2, 2:]
        - 2.0 * p[1:-1, :-2] + 2.0 * p[1:-1, 2:]
        - p[2:, :-2] + p[2:, 2:]
    ) * 0.25
    gy = (
        -p[:-2, :-2] - 2.0 * p[:-2, 1:-1] - p[:-2, 2:]
        + p[2:, :-2] + 2.0 * p[2:, 1:-1] + p[2:, 2:]
    ) * 0.25
    return gx, gy

# Subtle blur for medium relief + crisp detail for shutter slats / tile grout / door muntins
def box_blur3(arr):
    p = np.pad(arr, 1, mode='edge')
    return (
        p[:-2, :-2] + p[:-2, 1:-1] + p[:-2, 2:]
        + p[1:-1, :-2] + p[1:-1, 1:-1] + p[1:-1, 2:]
        + p[2:, :-2] + p[2:, 1:-1] + p[2:, 2:]
    ) / 9.0

gx1, gy1 = sobel(lum)
gx2, gy2 = sobel(box_blur3(lum))
strength = 2.6
nx = -(gx1 * 0.65 + gx2 * 0.35) * strength
ny = -(gy1 * 0.65 + gy2 * 0.35) * strength
nz = np.ones_like(nx)
inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
n_rgb = np.stack([nx * inv_len * 0.5 + 0.5, ny * inv_len * 0.5 + 0.5, nz * inv_len * 0.5 + 0.5], axis=-1)
n_rgb = np.clip(n_rgb, 0.0, 1.0)

# 2. Roughness map: glossy acrylic signboard bands & dark reflective glass low, masonry/wood matte
rh = H // 2
cw = W // 8
y_idx = np.arange(H)[:, None]
local_y = (y_idx % rh) / float(rh)  # 0 = bottom of row, 1 = top of row
col_idx = (np.arange(W)[None, :] // cw)
row_from_top = np.where(y_idx >= rh, 0, 1)
slot = row_from_top * 8 + col_idx

closed_mask = np.isin(slot, [12, 13, 15])
is_row0 = slot < 8
is_row1_open = np.isin(slot, [8, 9, 10, 11])
sign_band = (
    (is_row0 & (local_y >= 0.77))
    | (is_row1_open & (local_y >= 0.62) & (local_y <= 0.81))
    | ((slot == 14) & (local_y >= 0.65) & (local_y <= 0.78))
)
max_c = np.max(rgb, axis=-1)
min_c = np.min(rgb, axis=-1)
sat = (max_c - min_c) / np.maximum(max_c, 1e-4)

rough = np.full((H, W), 0.78, dtype=np.float32)
# Acrylic signboards
rough = np.where(sign_band, 0.24, rough)
# Lower shopfront reflective glass/interiors vs matte masonry
door_zone = (
    (is_row0 & (local_y >= 0.04) & (local_y <= 0.70))
    | (is_row1_open & (local_y >= 0.04) & (local_y <= 0.56))
    | ((slot == 14) & (local_y >= 0.04) & (local_y <= 0.48))
)
is_glass_hint = door_zone & (~closed_mask) & (lum < 0.34)
rough = np.where(is_glass_hint, 0.22, rough)
# Metallic rolling shutters (closed slots)
rough = np.where(closed_mask & (local_y >= 0.05) & (local_y <= 0.74), 0.48, rough)
rough = np.clip(rough + (lum - 0.5) * 0.14, 0.16, 0.90)

# 3. Night Emissive map: glowing backlit signboard fascia + warm shop interiors, dark closed shutters
emis = np.zeros_like(rgb)
emis_sign = np.clip(rgb * np.where(slot == 14, 0.62, 0.92)[:, :, None], 0.0, 1.0)
emis = np.where(sign_band[:, :, None], emis_sign, emis)

# Warm interior glow for open commercial shops (slots 0..11 and 14)
open_interior = door_zone & (~closed_mask) & (lum > 0.14)
x_in_slot = ((np.arange(W)[None, :] % cw) / float(cw))
center_bay = (x_in_slot >= 0.14) & (x_in_slot <= 0.86)
interior_mask = open_interior & center_bay
warm_tint = np.array([1.0, 0.86, 0.62], dtype=np.float32)
int_glow = np.clip(rgb * warm_tint * np.clip((lum - 0.08) * 1.15, 0.0, 0.85)[:, :, None], 0.0, 1.0)
emis = np.where(interior_mask[:, :, None], np.maximum(emis, int_glow * 0.78), emis)

def save_img(name, data_rgb, out_path, fmt, colorspace):
    im = bpy.data.images.new(name, width=W, height=H, alpha=False)
    im.colorspace_settings.name = colorspace
    rgba = np.ones((H, W, 4), dtype=np.float32)
    rgba[:, :, :3] = data_rgb
    im.pixels[:] = rgba.ravel()
    im.filepath_raw = out_path
    im.file_format = fmt
    im.save()
    bpy.data.images.remove(im)

save_img("NT_Shops_Normal", n_rgb, OUT_NORMAL, "PNG", "Non-Color")
r_rgb = np.stack([rough, rough, rough], axis=-1)
save_img("NT_Shops_Rough", r_rgb, OUT_ROUGH, "PNG", "Non-Color")
save_img("NT_Shops_Emissive", emis, OUT_EMIS, "JPEG", "sRGB")

bpy.data.images.remove(img)
print(f"DONE build_shop_pbr: {W}x{H}")
for p in (OUT_NORMAL, OUT_ROUGH, OUT_EMIS):
    print(" ", os.path.basename(p), round(os.path.getsize(p) / 1024.0, 1), "KB")
