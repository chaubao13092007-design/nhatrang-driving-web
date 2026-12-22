# -*- coding: utf-8 -*-
"""Bỏ nhà ống phát sinh nằm dưới / sát mặt cầu vượt (mái đâm xuyên mặt cầu, chắn đường xe chạy).
Chạy sau build_city.py, trước gen_street_signs.py. Cần NT_GLB_DIR trỏ tới lưới chưa nén (xem gen_street_signs.py)."""
import glob
import json
import os
import struct

import gen_street_signs as gs
from shapely.strtree import STRtree

GAP = 2.0  # m, khoảng hở tối thiểu tới mép mặt cầu

deck = []
for p in sorted(glob.glob(os.path.join(gs.MODELS_DIR, 'nt_city_[0-9][0-9]_[0-9][0-9].glb'))):
    for name, pos, ind in gs.read_glb_meshes(p):
        if name == 'NT_Road':
            deck += gs.tri_polys_2d(pos, ind, min_y=0.9)
tree = STRtree(deck)
buf = open(gs.GEN_BIN, 'rb').read()
houses = gs.read_gen_houses()
keep = [i for i, h in enumerate(houses) if not len(tree.query(h.buffer(GAP), predicate='intersects'))]
with open(gs.GEN_BIN, 'wb') as f:
    f.write(buf[:6] + struct.pack('<I', len(keep)) + b''.join(buf[10 + 24 * i:34 + 24 * i] for i in keep))
d = json.load(open(gs.DATA_JSON, encoding='utf-8'))
d['gen_houses']['count'] = d['stats']['generated_houses'] = len(keep)
json.dump(d, open(gs.DATA_JSON, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('bỏ', len(houses) - len(keep), 'căn, còn', len(keep))
