# Ghép ảnh màu + ảnh pháp tuyến của từng người thành 1 tấm. python3 -I atlas.py <rocketbox> <thư mục ra bake.mjs> <thư mục assets>
import sys, json, glob, os
import numpy as np, cv2
from PIL import Image
RB, IN, OUT = sys.argv[1:4]
REG = {'body': (0, 0, 1024, 640), 'head': (0, 640, 640, 384), 'opacity': (640, 640, 384, 384)}
os.makedirs(OUT, exist_ok=True)
META = json.load(open(IN + '/nguoi.json'))
for av in META['avatars']:
    n = av['name']; J = json.load(open(f'{IN}/{n}.json')); T = f"{RB}/Assets/Avatars/{J['path']}/Textures/"
    col = np.zeros((1024, 1024, 4), np.uint8); col[..., 3] = 255
    nor = np.zeros((1024, 1024, 3), np.uint8); nor[:] = (128, 128, 0)   # r=x g=y b=mặt nạ nhuộm
    for k, (x, y, w, h) in REG.items():
        T = f"{RB}/Assets/Avatars/{J['dau'] if J.get('dau') and k != 'body' else J['path']}/Textures/"
        f = glob.glob(T + f'*_{k}_color.tga')
        if not f: print(n, 'thieu', k); continue
        im = Image.open(f[0]).convert('RGBA' if k == 'opacity' else 'RGB'); a = np.array(im)
        if k == 'opacity':
            al = a[..., 3].astype(np.float32) / 255
            # tràn màu tóc ra vùng trong suốt để viền không bị trắng
            rgb = a[..., :3].astype(np.float32); W = cv2.GaussianBlur(al, (0, 0), 12) + 1e-3
            bl = np.dstack([cv2.GaussianBlur(rgb[..., c] * al, (0, 0), 12) / W for c in range(3)]); mean = (rgb * al[..., None]).sum((0, 1)) / max(1, al.sum())
            far = np.clip(W * 20, 0, 1)[..., None]; bl = bl * far + mean * (1 - far)
            rgb = rgb * al[..., None] + bl * (1 - al[..., None])
            s = cv2.resize(np.dstack([rgb, al * 255]), (w, h), interpolation=cv2.INTER_AREA); col[y:y+h, x:x+w] = np.clip(s, 0, 255)
        else:
            col[y:y+h, x:x+w, :3] = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
        g = glob.glob(T + f'*_{k}_normal.tga')
        if g:
            b = np.array(Image.open(g[0]).convert('RGB')); nor[y:y+h, x:x+w, :2] = cv2.resize(b, (w, h), interpolation=cv2.INTER_AREA)[..., :2]
    # mặt nạ nhuộm: vùng thân không phải da (so màu với bàn tay)
    lab = cv2.cvtColor(col[..., :3], cv2.COLOR_RGB2LAB).astype(np.float32)
    H = np.array(J['hand']).reshape(-1, 2) * 1023; S = lab[H[:, 1].astype(int), H[:, 0].astype(int)]
    med = np.median(S, 0); d = np.abs(lab - med); dist = np.sqrt((d[..., 0] * 0.35) ** 2 + (d[..., 1] * 1.6) ** 2 + (d[..., 2] * 1.3) ** 2)
    m = np.clip((dist - 16) / 12, 0, 1); m[640:] = 0; m = cv2.erode(cv2.GaussianBlur(m, (0, 0), 1.5), np.ones((3, 3)))
    nor[..., 2] = (m * 255).astype(np.uint8)
    if J.get('tamGiac'):   # áo dài: thay vest + quần tây bằng lụa trơn, chỉ giữ nếp gấp lớn
        v = np.zeros((1024, 1024), np.uint8)
        for g in J['tamGiac']:
            for q in g: cv2.fillConvexPoly(v, (np.array(q).reshape(3, 2) * 1024).round().astype(np.int32), 255)
        v = cv2.dilate(v, np.ones((7, 7)))[..., None] > 0
        rng = np.random.default_rng(3); hat = cv2.GaussianBlur(rng.normal(0, 1, (1024, 1024)).astype(np.float32), (0, 0), 1.2) * 9
        lua = np.clip(206 + hat, 0, 255)[..., None].repeat(3, 2)
        col[..., :3] = np.where(v, lua, col[..., :3]).astype(np.uint8)
        nb = cv2.GaussianBlur(nor[..., :2].astype(np.float32), (0, 0), 6) - 128; nor[..., :2] = np.where(v, np.clip(128 + nb * 1.0, 0, 255), nor[..., :2]).astype(np.uint8)
        m = np.where(v[..., 0], 1.0, m * 0).astype(np.float32); nor[..., 2] = (m * 255).astype(np.uint8)
    lin = (col[..., :3].astype(np.float32) / 255) ** 2.2; L = lin @ np.array([.2126, .7152, .0722], np.float32); av['lum'] = []; av['mau'] = []
    for uv in J['ao']:   # độ sáng trung bình của áo, quần (chỉ phần vải)
        q = np.array(uv).reshape(-1, 2) * 1023
        if not len(q): av['lum'].append(0); av['mau'].append(0); continue
        yy, xx = q[:, 1].astype(int), q[:, 0].astype(int); ok = m[yy, xx] > .9 if not J.get('tamGiac') else np.ones(len(yy), bool); av['lum'].append(round(float(np.median(L[yy, xx][ok])), 4) if ok.any() else 0); av['mau'].append(round(float(ok.mean()), 2))
    Image.fromarray(col, 'RGBA').save(f'{OUT}/{n}_mau.webp', quality=82, method=6, exact=True)
    Image.fromarray(cv2.resize(nor, (512, 512), interpolation=cv2.INTER_AREA)).save(f'{OUT}/{n}_phu.webp', quality=78, method=6)
    p = np.hstack([cv2.resize(col[..., :3], (360, 360)), cv2.resize(np.dstack([m * 255] * 3).astype(np.uint8), (180, 360))]); cv2.imwrite(f'/tmp/rbout/{n}_xem.jpg', p[..., ::-1])
    print(n, os.path.getsize(f'{OUT}/{n}_mau.webp') // 1024, os.path.getsize(f'{OUT}/{n}_phu.webp') // 1024, 'da', med.round(), flush=True)
json.dump(META, open(OUT + '/nguoi.json', 'w'), separators=(',', ':'))
import shutil; shutil.copy(IN + '/nguoi.bin', OUT + '/nguoi.bin')
print([(a['name'], a['lum'], a['mau']) for a in META['avatars']])
