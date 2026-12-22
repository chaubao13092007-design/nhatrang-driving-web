#!/usr/bin/env python3
"""Đóng dấu phiên bản theo nội dung file (chống cache cũ trên GitHub Pages).

  python tools/stamp_versions.py          # ghi
  python tools/stamp_versions.py --check  # chỉ kiểm tra, mã lỗi 1 nếu chưa đóng dấu đúng

Làm 3 việc (chỉ dùng thư viện chuẩn, chạy được trên Windows và Linux):
  1. Bỏ `?v=` gắn tay trong import của src/**/*.js.
  2. Sinh src/core/asset_versions.js (hash của dữ liệu, mô hình, texture, worklet, CSS) + hàm assetUrl().
  3. Sinh importmap trong index.html: mỗi module src -> bản có ?v=<hash8>; cập nhật thẻ main.js và styles.css.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKLET = "src/engine-worklet.js"          # nạp bằng addModule, không qua importmap
ASSET_TABLE = "src/core/asset_versions.js"
ASSET_DIRS = ("assets/data", "assets/models", "assets/textures")
TEXT_EXT = {".js", ".mjs", ".json", ".css", ".html", ".svg", ".txt", ".gltf"}

# from '...', import '...', import('...') với đường dẫn tương đối có ?v=
HAND_TAG = re.compile(r"""((?:\bfrom\s*|\bimport\s*\(?\s*)(['"])\.{1,2}/[^'"?\n]+)\?v=[^'"\n]*(\2)""")
ASSET_TAG = re.compile(r"""assets/[^'"`?\n]*\?v=""")


def read(path):
    # đọc qua bytes để giữ nguyên CRLF/LF
    return path.read_bytes().decode("utf-8")


def hash8(data, suffix):
    if suffix.lower() in TEXT_EXT:
        data = data.replace(b"\r\n", b"\n")  # hash không phụ thuộc kiểu xuống dòng
    return hashlib.sha256(data).hexdigest()[:8]


def rel(path):
    return path.relative_to(ROOT).as_posix()


def build():
    """Trả về (các file cần có nội dung mới, import còn ?v= tay, cảnh báo)."""
    planned, tagged, warnings = {}, [], []

    modules = {}
    for path in sorted((ROOT / "src").rglob("*.js")):
        name = rel(path)
        if name in (WORKLET, ASSET_TABLE):
            continue
        text = read(path)
        clean = HAND_TAG.sub(r"\1\3", text)
        if clean != text:
            tagged.append(name)
            planned[name] = clean
        if ASSET_TAG.search(clean):
            warnings.append(f"{name}: còn ?v= viết tay cho asset, hãy dùng assetUrl()")
        modules[name] = clean.encode("utf-8")

    files = [ROOT / WORKLET, ROOT / "styles.css"]
    for d in ASSET_DIRS:
        files += [p for p in (ROOT / d).rglob("*") if p.is_file() and not p.name.startswith(".")]
    table = {rel(p): hash8(p.read_bytes(), p.suffix) for p in files if p.is_file()}

    table_path = ROOT / ASSET_TABLE
    eol = "\r\n" if table_path.exists() and b"\r\n" in table_path.read_bytes() else "\n"
    lines = ["// TỰ SINH bởi tools/stamp_versions.py — KHÔNG sửa tay.", "export const ASSET_VERSIONS = {"]
    lines += [f"  {json.dumps(k)}: '{table[k]}'," for k in sorted(table)]
    lines += [
        "};",
        "",
        "// Nối ?v=<hash> vào đường dẫn tương đối ('./assets/...'). Không có trong bảng thì giữ nguyên.",
        "export function assetUrl(path) {",
        "  if (path.includes('?')) return path;",
        "  const v = ASSET_VERSIONS[path.replace(/^\\.\\//, '')];",
        "  return v ? `${path}?v=${v}` : path;",
        "}",
        "",
    ]
    table_text = eol.join(lines)
    planned[ASSET_TABLE] = table_text
    modules[ASSET_TABLE] = table_text.encode("utf-8")

    html = read(ROOT / "index.html")
    eol = "\r\n" if "\r\n" in html else "\n"
    m = re.search(r'(<script type="importmap">)(.*?)(\r?\n[ \t]*</script>)', html, re.S)
    if not m:
        raise SystemExit("index.html: không thấy khối importmap")
    old = json.loads(m.group(2))
    imports = {k: v for k, v in old["imports"].items() if not k.startswith("./src/")}
    urls = {name: f"./{name}?v={hash8(data, '.js')}" for name, data in modules.items()}
    for name in sorted(urls):
        imports[f"./{name}"] = urls[name]
    old["imports"] = imports
    block = eol.join("  " + line for line in json.dumps(old, indent=2, ensure_ascii=False).split("\n"))
    new_html = html[:m.start(2)] + eol + block + html[m.start(3):]

    # thẻ <script src> không đi qua importmap nên phải ghi đúng URL đã ánh xạ (tránh tải 2 bản)
    new_html, n_main = re.subn(r'src="\./src/main\.js(\?v=[^"]*)?"', f'src="{urls["src/main.js"]}"', new_html)
    new_html, n_css = re.subn(r'href="\./styles\.css(\?v=[^"]*)?"',
                              f'href="./styles.css?v={table["styles.css"]}"', new_html)
    if n_main != 1 or n_css != 1:
        raise SystemExit("index.html: không thấy đúng 1 thẻ main.js và 1 thẻ styles.css")
    planned["index.html"] = new_html
    return planned, tagged, warnings


def main():
    check = "--check" in sys.argv[1:]
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")  # console Windows
    planned, tagged, warnings = build()
    changed = [n for n, t in planned.items()
               if not (ROOT / n).exists() or (ROOT / n).read_bytes() != t.encode("utf-8")]
    for w in warnings:
        print("CẢNH BÁO", w)
    if check:
        for n in tagged:
            print(f"LỖI {n}: còn ?v= viết tay trong import")
        for n in changed:
            if n not in tagged:
                print(f"LỖI {n}: lỗi thời, hãy chạy: python tools/stamp_versions.py")
        if changed:
            return 1
        print("OK: phiên bản đã đóng dấu đúng.")
        return 0
    for n in changed:
        path = ROOT / n
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(planned[n].encode("utf-8"))
        print("đã ghi", n)
    print(f"Xong: {len(changed)} file thay đổi.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
