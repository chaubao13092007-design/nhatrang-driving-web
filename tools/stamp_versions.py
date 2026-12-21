#!/usr/bin/env python3
# =====================================================================================
# [PHASE 0.5] stamp_versions.py — tự đóng dấu phiên bản (?v=) cho mọi file của game
# -------------------------------------------------------------------------------------
# Vì sao: GitHub Pages / trình duyệt giữ bản cũ trong bộ nhớ đệm. Trước đây mỗi lần sửa phải
# gõ tay "?v=..." ở từng câu import — quên một chỗ là người chơi nạp code cũ, hoặc một module
# bị nạp 2 lần (2 URL khác nhau = 2 bản riêng, vd LAYER_MAIN_ONLY lệch nhau).
#
# Script này:
#   1. Băm (SHA-256, 8 ký tự) từng file tài nguyên: styles.css, src/engine-worklet.js,
#      assets/data/*, assets/models/*, assets/textures/* → sinh src/core/asset_versions.js
#      (code dùng versioned('./assets/...') / versionQuery('src/engine-worklet.js')).
#   2. Băm từng module src/**/*.js → ghi khối <script type="importmap"> trong index.html:
#      "./src/foo.js": "./src/foo.js?v=<hash>". Trình duyệt tự nối ?v= khi module import nhau,
#      nên trong code chỉ viết import './foo.js' (không ?v=). Sửa 1 file thì chỉ file đó đổi hash.
#   3. Đóng dấu <script type="module" src="./src/main.js?v=..."> và <link href="./styles.css?v=...">.
#   4. Kiểm tra (lint): báo lỗi nếu trong src/ còn ai gõ tay "?v=", hoặc import một file không có.
#
# Cách chạy (Windows, theo Quy tắc 1 của MASTER_PLAN):
#   & "C:\Program Files\Blender Foundation\Blender 5.3\5.3\python\bin\python.exe" tools\stamp_versions.py
#   ...  tools\stamp_versions.py --check     (chỉ kiểm tra, không ghi; lệch là mã lỗi 1 — dùng trước khi commit)
# Linux/macOS: python3 tools/stamp_versions.py [--check]
# Chỉ dùng thư viện chuẩn Python.
# =====================================================================================

import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / 'index.html'
SRC = ROOT / 'src'
ASSET_VERSIONS = SRC / 'core' / 'asset_versions.js'

# Tài nguyên không phải module ES (không đi qua importmap): nạp bằng fetch / loader / addModule / <link>
ASSET_FILES = ['styles.css', 'src/engine-worklet.js']
ASSET_DIRS = ['assets/data', 'assets/models', 'assets/textures']
# Module không nạp bằng import (worklet nạp qua audioWorklet.addModule, importmap không áp dụng)
NON_MODULE_JS = {'src/engine-worklet.js'}

HASH_LEN = 8


def h8(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:HASH_LEN]


def rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


def collect_assets():
    out = {}
    for f in ASSET_FILES:
        p = ROOT / f
        if p.is_file():
            out[f] = h8(p)
    for d in ASSET_DIRS:
        base = ROOT / d
        if not base.is_dir():
            continue
        for p in sorted(base.rglob('*')):
            if p.is_file() and not p.name.startswith('.') and p.name not in ('Thumbs.db', 'desktop.ini'):
                out[rel(p)] = h8(p)
    return dict(sorted(out.items()))


def render_asset_versions(table: dict) -> str:
    lines = [
        '// =====================================================================================',
        '// TỰ SINH bởi tools/stamp_versions.py — ĐỪNG SỬA TAY (chạy lại script sau khi đổi tài nguyên).',
        '// Bảng băm 8 ký tự của từng tài nguyên, để nạp đúng bản mới nhất (tránh bộ nhớ đệm cũ trên GitHub Pages).',
        '//   versioned(\'./assets/models/vios_15emt.glb\')  -> \'./assets/models/vios_15emt.glb?v=<hash>\'',
        '//   versionQuery(\'src/engine-worklet.js\')         -> \'?v=<hash>\' (ghép vào URL tự dựng)',
        '// =====================================================================================',
        '',
        'export const ASSET_VERSIONS = Object.freeze({',
    ]
    for k, v in table.items():
        lines.append(f'  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v)},')
    lines += [
        '});',
        '',
        'function keyOf(url) {',
        "  let k = String(url);",
        "  while (k.startsWith('./')) k = k.slice(2);",
        "  if (k.startsWith('/')) k = k.slice(1);",
        '  return k;',
        '}',
        '',
        "/** Chuỗi truy vấn phiên bản cho một đường dẫn tính từ gốc repo (vd 'src/engine-worklet.js'); không có trong bảng thì trả chuỗi rỗng. */",
        'export function versionQuery(path) {',
        '  const v = ASSET_VERSIONS[keyOf(path)];',
        "  return v ? '?v=' + v : '';",
        '}',
        '',
        '/** Thêm ?v=<hash> vào URL tài nguyên (đường dẫn tính từ index.html). URL đã có "?" thì giữ nguyên. */',
        'export function versioned(url) {',
        "  if (typeof url !== 'string' || url.includes('?')) return url;",
        '  return url + versionQuery(url);',
        '}',
        '',
    ]
    return '\n'.join(lines)


def strip_comments(src: str) -> str:
    src = re.sub(r'/\*.*?\*/', lambda m: '\n' * m.group(0).count('\n'), src, flags=re.S)
    return '\n'.join('' if ln.lstrip().startswith('//') else ln for ln in src.split('\n'))


IMPORT_RES = [
    re.compile(r'\bimport\s+(?:[\w$*{}\s,]+?\s+from\s+)?[\'"]([^\'"\n]+)[\'"]'),
    re.compile(r'\bexport\s+(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+[\'"]([^\'"\n]+)[\'"]'),
    re.compile(r'\bimport\(\s*[\'"]([^\'"\n]+)[\'"]\s*\)'),
]


def lint_sources(js_files):
    errors = []
    for p in js_files:
        r = rel(p)
        if p == ASSET_VERSIONS:
            continue
        text = p.read_text(encoding='utf-8')
        for i, line in enumerate(text.split('\n'), 1):
            if '?v=' in line:
                errors.append(f'{r}:{i}: còn gõ tay "?v=" — bỏ đi; import dùng importmap, tài nguyên dùng versioned()/versionQuery()')
        code = strip_comments(text)
        for rx in IMPORT_RES:
            for m in rx.finditer(code):
                spec = m.group(1)
                if not (spec.startswith('./') or spec.startswith('../')):
                    continue
                target = (p.parent / spec.split('?')[0]).resolve()
                if not target.is_file() and target != ASSET_VERSIONS.resolve():
                    line_no = code.count('\n', 0, m.start()) + 1
                    errors.append(f'{r}:{line_no}: import "{spec}" trỏ tới file không tồn tại')
    return errors


IMPORTMAP_RE = re.compile(r'(?P<indent>[ \t]*)<script type="importmap">(?P<body>.*?)</script>', re.S)


def render_importmap(indent: str, imports: dict) -> str:
    body = json.dumps({'imports': imports}, indent=2, ensure_ascii=False)
    body = '\n'.join(indent + ln for ln in body.split('\n'))
    return f'{indent}<script type="importmap">\n{body}\n{indent}</script>'


def build_index(html: str, module_versions: dict, css_hash: str):
    m = IMPORTMAP_RE.search(html)
    if not m:
        raise SystemExit('Không tìm thấy <script type="importmap"> trong index.html')
    current = json.loads(m.group('body'))
    imports = {k: v for k, v in current.get('imports', {}).items() if not k.startswith('./src/')}
    for path, hv in module_versions.items():
        imports['./' + path] = f'./{path}?v={hv}'
    html = html[:m.start()] + render_importmap(m.group('indent'), imports) + html[m.end():]

    main_v = module_versions.get('src/main.js')
    html, n_main = re.subn(r'(<script type="module" src="\./src/main\.js)(\?v=[^"]*)?(")',
                           lambda mm: f'{mm.group(1)}?v={main_v}{mm.group(3)}', html)
    html, n_css = re.subn(r'(<link rel="stylesheet" href="\./styles\.css)(\?v=[^"]*)?(")',
                          lambda mm: f'{mm.group(1)}?v={css_hash}{mm.group(3)}', html)
    problems = []
    if n_main != 1:
        problems.append(f'index.html: cần đúng 1 thẻ <script type="module" src="./src/main.js">, thấy {n_main}')
    if n_css != 1:
        problems.append(f'index.html: cần đúng 1 thẻ <link rel="stylesheet" href="./styles.css">, thấy {n_css}')
    return html, problems


def main(argv):
    check = '--check' in argv
    js_files = sorted(p for p in SRC.rglob('*.js') if p.is_file())

    errors = lint_sources(js_files)

    assets = collect_assets()
    av_text = render_asset_versions(assets)
    av_changed = (not ASSET_VERSIONS.is_file()) or ASSET_VERSIONS.read_text(encoding='utf-8') != av_text
    if av_changed and not check:
        ASSET_VERSIONS.parent.mkdir(parents=True, exist_ok=True)
        ASSET_VERSIONS.write_text(av_text, encoding='utf-8', newline='\n')

    # Hash module (asset_versions.js băm theo nội dung MỚI để --check và ghi thật cho cùng kết quả)
    module_versions = {}
    for p in js_files:
        r = rel(p)
        if r in NON_MODULE_JS:
            continue
        if p == ASSET_VERSIONS:
            module_versions[r] = hashlib.sha256(av_text.encode('utf-8')).hexdigest()[:HASH_LEN]
        else:
            module_versions[r] = h8(p)
    if ASSET_VERSIONS.relative_to(ROOT).as_posix() not in module_versions:
        module_versions['src/core/asset_versions.js'] = hashlib.sha256(av_text.encode('utf-8')).hexdigest()[:HASH_LEN]
    module_versions = dict(sorted(module_versions.items()))

    with open(INDEX, encoding='utf-8', newline='') as fh:
        html = fh.read()
    new_html, problems = build_index(html, module_versions, assets.get('styles.css', ''))
    errors += problems
    html_changed = new_html != html
    if html_changed and not check:
        with open(INDEX, 'w', encoding='utf-8', newline='') as fh:
            fh.write(new_html)

    print(f'[stamp] {len(module_versions)} module JS, {len(assets)} tài nguyên')
    if check:
        if av_changed:
            errors.append('src/core/asset_versions.js chưa cập nhật — chạy tools/stamp_versions.py')
        if html_changed:
            errors.append('index.html (importmap / ?v=) chưa cập nhật — chạy tools/stamp_versions.py')
    else:
        print(f'[stamp] asset_versions.js: {"đã ghi" if av_changed else "không đổi"} · index.html: {"đã ghi" if html_changed else "không đổi"}')

    if errors:
        print('[stamp] LỖI:', file=sys.stderr)
        for e in errors:
            print('  - ' + e, file=sys.stderr)
        return 1
    print('[stamp] OK')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
