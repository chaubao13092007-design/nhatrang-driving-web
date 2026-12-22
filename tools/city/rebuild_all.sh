#!/usr/bin/env bash
# Dựng lại toàn bộ phố rồi nén vào assets/ (≈ 10 phút trên máy 2 nhân).
#   GLTFPACK="node /đường/dẫn/gltfpack/cli.js" tools/city/rebuild_all.sh [thư mục tạm] [--skip-build]
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=${1:-/tmp/nt_build}
if [ "${2:-}" != "--skip-build" ]; then
  mkdir -p "$OUT"
  python3 tools/city/measure_dual.py
  python3 tools/city/build_city.py --plots --out "$OUT"
fi
cp "$OUT/assets/data/nt_city.json" "$OUT/assets/data/nt_gen_houses.bin" assets/data/
export NT_GLB_DIR="$OUT/assets/models"
python3 tools/city/gen_real_pois.py
for s in clean_houses gen_street_signs build_lane_graph gen_traffic_signs gen_road_signs build_walkways extract_hero_frontages; do
  echo "== $s"; python3 tools/city/$s.py
done
for f in "$NT_GLB_DIR"/nt_city_*.glb; do
  ${GLTFPACK:-gltfpack} -cc -noq -kn -km -i "$f" -o "assets/models/$(basename "$f")" > /dev/null
done
python3 tools/stamp_versions.py
