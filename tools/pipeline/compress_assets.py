"""Phase 0 Asset Compression Pipeline (KTX2/BasisU + Meshopt gltfpack).

Run via Blender's bundled Python on Windows (NEVER bare `python`):
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\5.3\\python\\bin\\python.exe" tools\\pipeline\\compress_assets.py

Features:
  1. Verifies tools/bin/gltfpack.exe and tools/bin/ktx/bin/ktx.exe (fails loudly; NO WebP fallback).
  2. Checks `ktx create --help` flags before running.
  3. Compresses large textures in assets/textures/ to .ktx2:
       - Normal / Rough / ORM -> UASTC + zstd + linear (--assign-tf linear) + full mipmaps
       - Color / Emissive     -> BasisLZ (ETC1S) or UASTC (alpha) + sRGB (--assign-tf srgb) + full mipmaps
       - Preserves exact orientation: bottom-left for tiling asphalt (matches flipY=true),
         top-left for shop atlas (matches facades_nt.js flipY=false).
  4. Compresses GLBs in assets/models/ via gltfpack:
       - hero_vehicle (vios_15emt.glb): -cc -noq -kn -km -tu -tq 8
         (-noq is MANDATORY because cluster.js and mirrors.js match local positions & UVs to 2-3 mm!)
       - world_noq (nt_city_*.glb, nt_vista.glb, nt_shop_kit.glb, nt_traffic_kit.glb, nt_plants.glb):
         -cc -noq -kn -km (+ -tc -tq 9 when embedded images exist) because runtime reads/transforms
         raw world-space position buffers directly.
       - world_mesh (tram_huong.glb, longson_buddha.glb, player_char.glb): -cc -kn -km
  5. Enforces GitHub Pages hard limits: total assets/ <= 700 MB and every file < 48 MB.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
ASSETS_DIR = REPO_ROOT / "assets"
TEX_DIR = ASSETS_DIR / "textures"
MODELS_DIR = ASSETS_DIR / "models"
BIN_DIR = REPO_ROOT / "tools" / "bin"

MAX_TOTAL_ASSETS_BYTES = 700 * 1024 * 1024  # 700 MB hard cap (GitHub Pages)
MAX_SINGLE_FILE_BYTES = 48 * 1024 * 1024    # 48 MB per-file hard cap

# Textures intentionally kept uncompressed (tiny masks / UI icons where block compression harms exact channels)
SKIP_TEXTURES = {
    "NT_ZoneMask.png",
    "Flag_VN.png",
}

# Textures previously loaded via TextureLoader (flipY=true, bottom-left origin) whose tiling/normal Y
# must match bottom-left origin when uploaded by KTX2Loader (flipY=false).
BOTTOM_LEFT_TEXTURES = {
    "TP_Asphalt_Color",
    "TP_Asphalt_Normal",
    "TP_Asphalt_Rough",
    "Plaza24_Color",
    "NT_Foam_v0",
}

WRAP_CLAMP_TEXTURES = {
    "NT_Shops_Color",
    "NT_Shops_Normal",
    "NT_Shops_Rough",
    "NT_Shops_Emissive",
}

ALPHA_TEXTURES = {
    "NT_Foam_v0",
}

# GLB profiles
HERO_VEHICLE_GLBS = {"vios_15emt.glb"}
WORLD_MESH_FULL_QUANT_GLBS = {"tram_huong.glb", "longson_buddha.glb", "player_char.glb"}


def find_tool(candidates: list[Path], name: str) -> Path:
    for p in candidates:
        if p.is_file():
            return p
    found = shutil.which(name)
    if found:
        return Path(found)
    raise RuntimeError(
        f"Required CLI tool '{name}' not found! Run:\n"
        f"  powershell -ExecutionPolicy Bypass -File .\\tools\\pipeline\\install_tools.ps1"
    )


def verify_ktx_help(ktx_exe: Path) -> None:
    proc = subprocess.run(
        [str(ktx_exe), "create", "--help"],
        capture_output=True,
        text=True,
        check=False,
    )
    help_text = (proc.stdout or "") + "\n" + (proc.stderr or "")
    required_flags = ["--format", "--encode", "--generate-mipmap", "--zstd", "--assign-tf"]
    missing = [fl for fl in required_flags if fl not in help_text]
    if missing:
        raise RuntimeError(
            f"`ktx create --help` is missing expected flags {missing}. "
            f"Check KTX-Software installation at {ktx_exe}."
        )
    print(f"[OK] Verified `ktx create --help` flags at {ktx_exe}")


def get_image_dimensions(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                break
            marker = data[i + 1]
            if marker in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack(">HH", data[i + 5 : i + 9])
                return w, h
            seg_len = struct.unpack(">H", data[i + 2 : i + 4])[0]
            i += 2 + seg_len
    return 0, 0


def get_ktx2_info(path: Path) -> tuple[int, int, str]:
    """Read (width, height, codec) from a KTX2 file header."""
    with open(path, "rb") as f:
        hdr = f.read(80)
    if hdr[:12] != b"\xabKTX 20\xbb\r\n\x1a\n":
        return 0, 0, "unknown"
    width, height = struct.unpack("<II", hdr[20:28])
    supercomp = struct.unpack("<I", hdr[44:48])[0]
    codec = "ETC1S" if supercomp == 1 else ("UASTC+zstd" if supercomp == 2 else "KTX2")
    return width, height, codec


def inspect_glb_json(path: Path) -> dict:
    with open(path, "rb") as f:
        header = f.read(12)
        if len(header) < 12 or header[:4] != b"glTF":
            return {}
        chunk_len, chunk_type = struct.unpack("<II", f.read(8))
        if chunk_type != 0x4E4F534A:  # JSON
            return {}
        return json.loads(f.read(chunk_len).decode("utf-8"))


def classify_texture(stem: str) -> str:
    low = stem.lower()
    if "normal" in low or low.endswith("_nrm"):
        return "normal"
    if "rough" in low or "orm" in low or "metal" in low or "height" in low or "ao" in low:
        return "linear_data"
    if "emissive" in low:
        return "emissive"
    return "color"


def estimate_raw_vram_mb(w: int, h: int, mipmaps: bool = True) -> float:
    if w <= 0 or h <= 0:
        return 0.0
    return (w * h * 4 * (1.333333 if mipmaps else 1.0)) / (1024 * 1024)


def estimate_ktx2_vram_mb(w: int, h: int, codec: str, has_alpha: bool = False) -> float:
    if w <= 0 or h <= 0:
        return 0.0
    # Desktop WebGL2 transcode targets:
    # - ETC1S opaque -> BC1 (0.5 B/px); ETC1S alpha -> BC3 (1.0 B/px)
    # - UASTC        -> BC7 (1.0 B/px)
    bpp = 0.5 if (codec == "ETC1S" and not has_alpha) else 1.0
    return (w * h * bpp * 1.333333) / (1024 * 1024)


def compress_textures(ktx_exe: Path, keep_sources: bool, force: bool) -> list[dict]:
    records = []
    source_files = sorted(
        p for p in TEX_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg") and p.name not in SKIP_TEXTURES
    )
    if not source_files:
        print("[Textures] No unconverted PNG/JPG sources found (checking existing .ktx2).")
        for p in sorted(TEX_DIR.glob("*.ktx2")):
            w, h, codec = get_ktx2_info(p)
            records.append({
                "name": p.name,
                "kind": classify_texture(p.stem),
                "codec": codec,
                "before_bytes": p.stat().st_size,
                "after_bytes": p.stat().st_size,
                "vram_before_mb": estimate_raw_vram_mb(w, h),
                "vram_after_mb": estimate_ktx2_vram_mb(w, h, codec, p.stem in ALPHA_TEXTURES),
                "skipped": True,
            })
        return records

    print(f"\n[Textures] Compressing {len(source_files)} texture(s) to KTX2...")
    for src in source_files:
        stem = src.stem
        out = TEX_DIR / f"{stem}.ktx2"
        kind = classify_texture(stem)
        before_bytes = src.stat().st_size
        w, h = get_image_dimensions(src)

        if out.exists() and not force:
            after_bytes = out.stat().st_size
            _, _, codec = get_ktx2_info(out)
            print(f"  [skip] {out.name} already exists ({after_bytes/1024:.1f} KB)")
            records.append({
                "name": out.name,
                "kind": kind,
                "codec": codec,
                "before_bytes": before_bytes,
                "after_bytes": after_bytes,
                "vram_before_mb": estimate_raw_vram_mb(w, h),
                "vram_after_mb": estimate_ktx2_vram_mb(w, h, codec, stem in ALPHA_TEXTURES),
                "skipped": True,
            })
            if not keep_sources:
                src.unlink()
            continue

        wrap_mode = "clamp" if stem in WRAP_CLAMP_TEXTURES else "wrap"
        cmd = [str(ktx_exe), "create"]

        if kind == "normal":
            cmd += [
                "--format", "R8G8B8A8_UNORM",
                "--assign-tf", "linear",
                "--assign-primaries", "srgb",
                "--encode", "uastc",
                "--uastc-quality", "2",
                "--uastc-rdo",
                "--uastc-rdo-l", "0.5",
                "--zstd", "18",
                "--generate-mipmap",
                "--mipmap-wrap", wrap_mode,
            ]
            codec = "UASTC+zstd"
        elif kind == "linear_data":
            cmd += [
                "--format", "R8G8B8A8_UNORM",
                "--assign-tf", "linear",
                "--assign-primaries", "srgb",
                "--encode", "uastc",
                "--uastc-quality", "2",
                "--uastc-rdo",
                "--uastc-rdo-l", "0.75",
                "--zstd", "18",
                "--generate-mipmap",
                "--mipmap-wrap", wrap_mode,
            ]
            codec = "UASTC+zstd"
        elif stem in ALPHA_TEXTURES:
            cmd += [
                "--format", "R8G8B8A8_SRGB",
                "--assign-tf", "srgb",
                "--assign-primaries", "srgb",
                "--encode", "uastc",
                "--uastc-quality", "2",
                "--uastc-rdo",
                "--uastc-rdo-l", "1.0",
                "--zstd", "18",
                "--generate-mipmap",
                "--mipmap-wrap", wrap_mode,
            ]
            codec = "UASTC+zstd"
        else:
            # Color / Emissive opaque -> ETC1S (BasisLZ) + sRGB + full mipmaps
            cmd += [
                "--format", "R8G8B8_SRGB",
                "--assign-tf", "srgb",
                "--assign-primaries", "srgb",
                "--encode", "basis-lz",
                "--clevel", "2",
                "--qlevel", "200",
                "--generate-mipmap",
                "--mipmap-wrap", wrap_mode,
            ]
            codec = "ETC1S"

        if stem in BOTTOM_LEFT_TEXTURES:
            cmd += ["--convert-texcoord-origin", "bottom-left"]

        cmd += [str(src), str(out)]
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if proc.returncode != 0 or not out.exists():
            raise RuntimeError(
                f"ktx create failed for {src.name} (exit {proc.returncode}):\n"
                f"CMD: {' '.join(cmd)}\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}"
            )

        after_bytes = out.stat().st_size
        vram_b = estimate_raw_vram_mb(w, h)
        vram_a = estimate_ktx2_vram_mb(w, h, codec, stem in ALPHA_TEXTURES)
        pct = (1.0 - after_bytes / before_bytes) * 100.0 if before_bytes else 0.0
        print(
            f"  [OK] {src.name:24s} -> {out.name:24s} "
            f"{before_bytes/1024:7.1f} KB -> {after_bytes/1024:6.1f} KB ({pct:+5.1f}%) "
            f"| VRAM {vram_b:5.2f} -> {vram_a:4.2f} MB [{codec}]"
        )
        records.append({
            "name": out.name,
            "kind": kind,
            "codec": codec,
            "before_bytes": before_bytes,
            "after_bytes": after_bytes,
            "vram_before_mb": vram_b,
            "vram_after_mb": vram_a,
            "skipped": False,
        })
        if not keep_sources:
            src.unlink()

    return records


def compress_glbs(gltfpack_exe: Path, ktx_bin_dir: Path, force: bool) -> list[dict]:
    records = []
    glb_files = sorted(MODELS_DIR.glob("*.glb"))
    env = os.environ.copy()
    env["PATH"] = str(ktx_bin_dir) + os.pathsep + env.get("PATH", "")

    print(f"\n[Models] Compressing {len(glb_files)} GLB file(s) with gltfpack...")
    for glb in glb_files:
        before_bytes = glb.stat().st_size
        j = inspect_glb_json(glb)
        exts = set(j.get("extensionsUsed", []))
        has_images = bool(j.get("images"))

        if "EXT_meshopt_compression" in exts and not force:
            records.append({
                "name": glb.name,
                "profile": "already_compressed",
                "before_bytes": before_bytes,
                "after_bytes": before_bytes,
                "skipped": True,
            })
            continue

        if glb.name in HERO_VEHICLE_GLBS:
            # MANDATORY -noq: cluster.js & mirrors.js match local vertex positions and UVs within 2-3 mm!
            # -tu -tq 8 encodes the embedded 2048x2048 PNG atlas to KTX2 UASTC (BC7, 75% less VRAM)
            profile = "hero_vehicle (-noq -tu)"
            args = ["-cc", "-noq", "-kn", "-km"]
            if has_images:
                args += ["-tu", "-tq", "8"]
        elif glb.name in WORLD_MESH_FULL_QUANT_GLBS:
            profile = "world_mesh (full)"
            args = ["-cc", "-kn", "-km"]
            if has_images:
                args += ["-tc", "-tq", "9"]
        else:
            # nt_city_*.glb, nt_vista.glb, nt_shop_kit.glb, nt_traffic_kit.glb, nt_plants.glb:
            # runtime reads/mutates Float32 position attributes directly -> -noq preserves float world positions
            profile = "world_noq"
            args = ["-cc", "-noq", "-kn", "-km"]
            if has_images:
                args += ["-tc", "-tq", "9"]

        with tempfile.NamedTemporaryFile(suffix=".glb", dir=str(MODELS_DIR), delete=False) as tmp:
            tmp_path = Path(tmp.name)

        try:
            cmd = [str(gltfpack_exe), *args, "-i", str(glb), "-o", str(tmp_path)]
            proc = subprocess.run(cmd, env=env, capture_output=True, text=True, check=False)
            if proc.returncode != 0 or not tmp_path.exists():
                raise RuntimeError(
                    f"gltfpack failed on {glb.name} (exit {proc.returncode}):\n"
                    f"CMD: {' '.join(cmd)}\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}"
                )
            after_bytes = tmp_path.stat().st_size
            shutil.move(str(tmp_path), str(glb))
        finally:
            if tmp_path.exists():
                tmp_path.unlink()

        pct = (1.0 - after_bytes / before_bytes) * 100.0 if before_bytes else 0.0
        if not glb.name.startswith("nt_city_"):
            print(
                f"  [OK] {glb.name:22s} [{profile:23s}] "
                f"{before_bytes/1024:7.1f} KB -> {after_bytes/1024:7.1f} KB ({pct:+5.1f}%)"
            )
        records.append({
            "name": glb.name,
            "profile": profile,
            "before_bytes": before_bytes,
            "after_bytes": after_bytes,
            "skipped": False,
        })

    # Print aggregated summary for nt_city_*.glb
    city_recs = [r for r in records if r["name"].startswith("nt_city_")]
    if city_recs:
        cb = sum(r["before_bytes"] for r in city_recs)
        ca = sum(r["after_bytes"] for r in city_recs)
        cpct = (1.0 - ca / cb) * 100.0 if cb else 0.0
        print(
            f"  [OK] nt_city_*.glb ({len(city_recs):3d} tiles) [world_noq              ] "
            f"{cb/1024:7.1f} KB -> {ca/1024:7.1f} KB ({cpct:+5.1f}%)"
        )

    return records


def check_github_pages_budget() -> tuple[int, list[tuple[str, int]]]:
    total = 0
    oversized = []
    largest = ("", 0)
    for p in ASSETS_DIR.rglob("*"):
        if not p.is_file():
            continue
        sz = p.stat().st_size
        total += sz
        rel = str(p.relative_to(REPO_ROOT)).replace("\\", "/")
        if sz > largest[1]:
            largest = (rel, sz)
        if sz > MAX_SINGLE_FILE_BYTES:
            oversized.append((rel, sz))

    print("\n=== GitHub Pages Asset Budget Gate ===")
    print(f"  Total assets/ size : {total / (1024 * 1024):.2f} MB / 700.00 MB max")
    print(f"  Largest single file: {largest[0]} ({largest[1] / (1024 * 1024):.2f} MB / 48.00 MB max)")
    if total > MAX_TOTAL_ASSETS_BYTES:
        raise RuntimeError(f"FAIL: assets/ exceeds 700 MB limit ({total / (1024 * 1024):.2f} MB)")
    if oversized:
        raise RuntimeError(f"FAIL: files exceed 48 MB limit: {oversized}")
    print("  [PASS] All GitHub Pages budget gates satisfied.")
    return total, oversized


def main() -> int:
    parser = argparse.ArgumentParser(description="Phase 0 KTX2 + Meshopt Asset Compression Pipeline")
    parser.add_argument("--keep-sources", action="store_true", help="Keep original PNG/JPG after generating .ktx2")
    parser.add_argument("--force", action="store_true", help="Re-compress even if outputs already exist")
    parser.add_argument("--check-only", action="store_true", help="Only run GitHub Pages size budget gate")
    args = parser.parse_args()

    if args.check_only:
        check_github_pages_budget()
        return 0

    gltfpack_exe = find_tool([BIN_DIR / "gltfpack.exe"], "gltfpack")
    ktx_exe = find_tool([BIN_DIR / "ktx" / "bin" / "ktx.exe", BIN_DIR / "ktx" / "ktx.exe"], "ktx")
    verify_ktx_help(ktx_exe)

    tex_recs = compress_textures(ktx_exe, keep_sources=args.keep_sources, force=args.force)
    glb_recs = compress_glbs(gltfpack_exe, ktx_exe.parent, force=args.force)

    tex_b = sum(r["before_bytes"] for r in tex_recs)
    tex_a = sum(r["after_bytes"] for r in tex_recs)
    vram_b = sum(r["vram_before_mb"] for r in tex_recs)
    vram_a = sum(r["vram_after_mb"] for r in tex_recs)
    glb_b = sum(r["before_bytes"] for r in glb_recs)
    glb_a = sum(r["after_bytes"] for r in glb_recs)

    tot_b = tex_b + glb_b
    tot_a = tex_a + glb_a

    print("\n=== Phase 0 Compression Summary ===")
    print(
        f"  Textures (disk) : {tex_b/1048576:6.2f} MB -> {tex_a/1048576:6.2f} MB "
        f"({(1 - tex_a/tex_b)*100 if tex_b else 0:+.1f}%)"
    )
    print(
        f"  Textures (VRAM) : {vram_b:6.2f} MB -> {vram_a:6.2f} MB "
        f"({(1 - vram_a/vram_b)*100 if vram_b else 0:+.1f}%)"
    )
    print(
        f"  Models (GLB)    : {glb_b/1048576:6.2f} MB -> {glb_a/1048576:6.2f} MB "
        f"({(1 - glb_a/glb_b)*100 if glb_b else 0:+.1f}%)"
    )
    print(
        f"  Combined total  : {tot_b/1048576:6.2f} MB -> {tot_a/1048576:6.2f} MB "
        f"({(1 - tot_a/tot_b)*100 if tot_b else 0:+.1f}%)"
    )

    total_assets, _ = check_github_pages_budget()

    report_path = BIN_DIR / "compression_report.json"
    report_path.write_text(
        json.dumps(
            {
                "textures": tex_recs,
                "models": glb_recs,
                "summary": {
                    "textures_before_mb": round(tex_b / 1048576, 3),
                    "textures_after_mb": round(tex_a / 1048576, 3),
                    "textures_vram_before_mb": round(vram_b, 3),
                    "textures_vram_after_mb": round(vram_a, 3),
                    "models_before_mb": round(glb_b / 1048576, 3),
                    "models_after_mb": round(glb_a / 1048576, 3),
                    "combined_before_mb": round(tot_b / 1048576, 3),
                    "combined_after_mb": round(tot_a / 1048576, 3),
                    "assets_total_mb": round(total_assets / 1048576, 3),
                },
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"\nReport saved to {report_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
