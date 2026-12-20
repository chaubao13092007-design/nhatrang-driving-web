# -*- coding: utf-8 -*-
"""Ghi file GLB tối giản (glTF 2.0 thuần, không extension) bằng numpy.

Mỗi mesh: POSITION float32 (+ COLOR_0 RGBA uint8 chuẩn hoá) + chỉ số uint16/uint32.
Không ghi pháp tuyến: GLTFLoader tự bật flatShading khi thiếu NORMAL → mặt phẳng/khối hộp đổ sáng đúng
và file nhỏ đi ~40 %.
"""
import json
import struct

import numpy as np


class GLB:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors, self.meshes, self.nodes, self.materials = [], [], [], [], []
        self._mat_index = {}

    def _add_view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        off = len(self.bin)
        self.bin += data
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.views.append(v)
        return len(self.views) - 1

    def _accessor(self, arr, ctype, typ, target, normalized=False, minmax=False):
        view = self._add_view(arr.tobytes(), target)
        a = {'bufferView': view, 'componentType': ctype, 'count': int(arr.shape[0]), 'type': typ}
        if normalized:
            a['normalized'] = True
        if minmax:
            a['min'] = [float(x) for x in arr.min(axis=0)]
            a['max'] = [float(x) for x in arr.max(axis=0)]
        self.accessors.append(a)
        return len(self.accessors) - 1

    def material(self, name):
        if name not in self._mat_index:
            self.materials.append({'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.9}})
            self._mat_index[name] = len(self.materials) - 1
        return self._mat_index[name]

    def add_mesh(self, name, pos, idx, col=None, material=None, extras=None, translation=None):
        """pos (N,3) float32, idx (M,3) int, col (N,4) uint8 hoặc None."""
        pos = np.ascontiguousarray(pos, dtype=np.float32)
        idx = np.asarray(idx).reshape(-1)
        if len(pos) == 0 or len(idx) == 0:
            return None
        attrs = {'POSITION': self._accessor(pos, 5126, 'VEC3', 34962, minmax=True)}
        if col is not None:
            attrs['COLOR_0'] = self._accessor(np.ascontiguousarray(col, dtype=np.uint8), 5121, 'VEC4', 34962, normalized=True)
        if len(pos) < 65536:
            ia = self._accessor(idx.astype(np.uint16), 5123, 'SCALAR', 34963)
        else:
            ia = self._accessor(idx.astype(np.uint32), 5125, 'SCALAR', 34963)
        prim = {'attributes': attrs, 'indices': ia, 'mode': 4}
        if material:
            prim['material'] = self.material(material)
        self.meshes.append({'name': name, 'primitives': [prim]})
        node = {'name': name, 'mesh': len(self.meshes) - 1}
        if translation is not None:
            node['translation'] = [float(t) for t in translation]
        if extras:
            node['extras'] = extras
        self.nodes.append(node)
        return len(self.nodes) - 1

    def save(self, path, extras=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        gj = {
            'asset': {'version': '2.0', 'generator': 'nhatrang-driving-web tools/city (OSM ODbL)', 'copyright': '© OpenStreetMap contributors (ODbL)'},
            'scene': 0,
            'scenes': [{'nodes': list(range(len(self.nodes)))}],
            'nodes': self.nodes, 'meshes': self.meshes, 'materials': self.materials,
            'accessors': self.accessors, 'bufferViews': self.views,
            'buffers': [{'byteLength': len(self.bin)}],
        }
        if extras:
            gj['scenes'][0]['extras'] = extras
        js = json.dumps(gj, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
        while len(js) % 4:
            js += b' '
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(js), 0x4E4F534A))
            f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942))
            f.write(bytes(self.bin))
        return total
