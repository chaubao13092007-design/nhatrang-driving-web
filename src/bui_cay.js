// BỤI CÂY VÀ CỎ BẰNG LÁ THẬT (thay các khối cầu nhiều mặt): mỗi bụi là 30 cụm lá trong suốt viền, mặt hướng ra ngoài
// như tán lá nên nhận nắng mềm; cỏ là các khóm lá mảnh. Mỗi loại một lệnh vẽ cho cả danh sách.
import * as THREE from 'three';
import { LAYER_MAIN_ONLY } from './city_nt.js';

const h01 = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
let anhLa = null, anhCo = null, hinhBui = null, hinhCo = null;

function veLa() { // cụm lá xám sáng (màu do từng bụi quyết định), nền trong suốt
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 74; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 74) * 96, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, l = 26 + 12 * h01(i * 3.1), v = Math.round(110 + 120 * (i / 74) * (0.55 + 0.45 * h01(i * 7.3)));
    g.save(); g.translate(x, y); g.rotate(a + (h01(i) - 0.5) * 1.5);
    const m = g.createLinearGradient(-l, 0, l, 0); m.addColorStop(0, `rgb(${v * 0.55},${v * 0.6},${v * 0.5})`); m.addColorStop(1, `rgb(${v},${v},${v * 0.92})`); g.fillStyle = m;
    g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(-l * 0.1, -l * 0.46, l, 0); g.quadraticCurveTo(-l * 0.1, l * 0.46, -l, 0); g.fill();
    g.strokeStyle = `rgba(30,40,22,.45)`; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore();
  }
  return tx(c);
}
function veCo() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 64; i++) {
    const x = 12 + 232 * h01(i * 1.7), h = 48 + 72 * h01(i * 5.3), n = (h01(i * 2.9) - 0.5) * 46, w = 2.6 + 2.4 * h01(i), v = 0.6 + 0.4 * h01(i * 9.1), vang = h01(i * 4.4) < 0.16;
    const m = g.createLinearGradient(0, 128, 0, 128 - h); m.addColorStop(0, vang ? '#5e5a30' : `rgb(${40 * v},${62 * v},${24 * v})`); m.addColorStop(1, vang ? '#c2b274' : `rgb(${132 * v},${168 * v},${74 * v})`); g.fillStyle = m;
    g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x - w * 0.6 + n * 0.3, 128 - h * 0.6, x + n, 128 - h); g.quadraticCurveTo(x + w * 0.6 + n * 0.3, 128 - h * 0.6, x + w, 128); g.fill();
  }
  return tx(c);
}
function tx(c) { // mipmap giữ độ dày lá: tự phóng alpha ở các mức nhỏ là việc của alphaTest thấp
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function mangLa(n, tam) { // n: số tấm; tam(i) -> { p, n (pháp tuyến), w, h, xoay }
  const pos = [], nor = [], uv = [], idx = [], X = new THREE.Vector3(), Y = new THREE.Vector3(), N = new THREE.Vector3(), q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const t = tam(i); N.copy(t.mat || t.n).normalize(); X.set(Math.abs(N.y) > 0.9 ? 1 : 0, Math.abs(N.y) > 0.9 ? 0 : 1, 0).cross(N).normalize(); Y.crossVectors(N, X); if (t.xoay) { q.setFromAxisAngle(N, t.xoay); X.applyQuaternion(q); Y.applyQuaternion(q); }
    const b = pos.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const a = (u - 0.5) * t.w, c = (v - (t.goc ?? 0.5)) * t.h; const P = t.p.clone().addScaledVector(X, a).addScaledVector(Y, c); pos.push(P.x, P.y, P.z); const M = t.n.clone().addScaledVector(X, (u - 0.5) * 0.5).addScaledVector(Y, (v - 0.5) * 0.5).normalize(); nor.push(M.x, M.y, M.z); uv.push(u, v); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
const vl = (map) => {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.78, envMapIntensity: 0.7 });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  if ( ! gl_FrontFacing ) normal = - normal; // pháp tuyến tán lá, không lật theo mặt'); };
  m.customProgramCacheKey = () => 'ntBuiCay'; return m;
};

// ds: [{ x, y (mặt đất), z, r (bán kính ngang), cao, mau }]
export function hinhVaLa() { layHinh(); return { geo: hinhBui, mat: vl(anhLa) }; } // cho nơi tự xếp bụi cây (facades_nt.js)
function layHinh() {
  hinhBui ||= mangLa(34, (i) => { const a = i * 2.39996, y = 1 - (i + 0.5) / 34 * 1.12, s = Math.sqrt(Math.max(0, 1 - y * y)), n = new THREE.Vector3(Math.cos(a) * s, Math.max(-0.1, y), Math.sin(a) * s).normalize(), k = 0.66 + 0.2 * h01(i * 3.7); return { p: n.clone().multiplyScalar(k), n, mat: n.clone().add(new THREE.Vector3(h01(i) - 0.5, h01(i * 2) - 0.5, h01(i * 5) - 0.5).multiplyScalar(0.9)), w: 0.95, h: 0.95, xoay: h01(i * 6.1) * 6.28 }; });
  anhLa ||= veLa();
}
export function dungBui(parent, ds, name = 'NT_BuiCay') {
  if (!ds.length) return null;
  layHinh();
  const m = new THREE.InstancedMesh(hinhBui, vl(anhLa), ds.length), O = new THREE.Object3D(), C = new THREE.Color();
  ds.forEach((b, i) => { const c = b.cao ?? b.r * 0.9; O.position.set(b.x, b.y + c * 0.35, b.z); O.rotation.set(0, h01(i * 1.3) * 6.28, 0); O.scale.set(b.r, c, b.r); O.updateMatrix(); m.setMatrixAt(i, O.matrix); m.setColorAt(i, C.setHex(b.mau ?? 0x6f9a3c).multiplyScalar(0.85 + 0.3 * h01(i * 4.1))); });
  m.name = m.material.name = name; m.castShadow = m.receiveShadow = m.userData.noFarShadow = true; m.computeBoundingSphere(); parent.add(m); return m;
}

// cỏ: ds [{ x, y, z, c (cỡ, m) }]
export function dungCo(parent, ds, name = 'NT_CoBui') {
  if (!ds.length) return null;
  hinhCo ||= mangLa(3, (i) => { const a = i * Math.PI / 3 + 0.3; return { p: new THREE.Vector3(0, 0, 0), n: new THREE.Vector3(0, 1, 0.01), mat: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), w: 2, h: 0.62, goc: 0.02 }; });
  if (!hinhCo.userData.x) { hinhCo.userData.x = 1; const n = hinhCo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  anhCo ||= veCo();
  const m = new THREE.InstancedMesh(hinhCo, vl(anhCo), ds.length), O = new THREE.Object3D(), C = new THREE.Color();
  ds.forEach((b, i) => { O.position.set(b.x, b.y, b.z); O.rotation.set(0, h01(i * 1.9) * 6.28, 0); const s = b.c * (0.75 + 0.5 * h01(i * 3.3)); O.scale.set(s, s * (0.7 + 0.5 * h01(i * 8.1)), s); O.updateMatrix(); m.setMatrixAt(i, O.matrix); const k = 0.8 + 0.35 * h01(i * 2.7); m.setColorAt(i, C.setRGB(k * (0.95 + 0.25 * h01(i * 5.9)), k, k * 0.9)); });
  m.name = m.material.name = name; m.castShadow = false; m.receiveShadow = true; m.layers.set(LAYER_MAIN_ONLY); m.computeBoundingSphere(); parent.add(m); return m;
}

// Nền cỏ nhìn từ trên: hàng nghìn ngọn cỏ vẽ lẫn sắc, trải theo toạ độ thật (không kéo giãn), có mảng úa và mảng thưa
let anhNen = null;
export function vatLieuCo() {
  if (!anhNen) {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#34461f'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const x = 512 * h01(i * 1.3), y = 512 * h01(i * 2.7 + 3), a = 6.283 * h01(i * 5.1), l = 5 + 9 * h01(i * 3.9), v = 0.5 + 0.55 * (i / 9000) * (0.6 + 0.4 * h01(i)), k = h01(i * 7.7);
      g.strokeStyle = k < 0.1 ? `rgb(${168 * v},${150 * v},${92 * v})` : `rgb(${(92 + 34 * k) * v},${(132 + 18 * k) * v},${52 * v})`; g.lineWidth = 1 + 0.9 * h01(i * 9.3); for (const ox of [0, x < 16 ? 512 : x > 496 ? -512 : 0]) for (const oy of [0, y < 16 ? 512 : y > 496 ? -512 : 0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); } }
    anhNen = tx(c); anhNen.wrapS = anhNen.wrapT = THREE.RepeatWrapping; anhNen.anisotropy = 8;
  }
  const m = new THREE.MeshStandardMaterial({ map: anhNen, roughness: 0.95, envMapIntensity: 0.6 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = ( modelMatrix * vec4( position, 1.0 ) ).xz * 0.62;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      float bcH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
      float bcN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( bcH( i ), bcH( i + vec2( 1, 0 ) ), f.x ), mix( bcH( i + vec2( 0, 1 ) ), bcH( i + 1.0 ), f.x ), f.y ); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 w = vMapUv / 0.62; float a = bcN( w * 0.16 ) * 0.6 + bcN( w * 0.7 ) * 0.4, b = bcN( w * 0.37 + 40.0 );
        diffuseColor.rgb = mix( diffuseColor.rgb, texture2D( map, vMapUv.yx * 0.31 ).rgb, 0.35 );
        diffuseColor.rgb *= mix( 0.78, 1.25, a ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.5, 1.18, 0.72 ), smoothstep( 0.62, 0.9, b ) * 0.8 ); }`);
  };
  m.customProgramCacheKey = () => 'ntNenCo'; return m;
}

// Mặt sân lát gạch / bê tông mài: ron gạch, viên đậm nhạt, vết ố, bụi, chỗ bóng chỗ nhám. Dùng cho vật liệu có ảnh nền trơn.
export function latSan(m, o = 0.6, goc = 0) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLs;').replace('#include <project_vertex>', '#include <project_vertex>\n vLs = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vLs; float lsNham;
      float lsH( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
      float lsN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( lsH( i ), lsH( i + vec2( 1, 0 ) ), f.x ), mix( lsH( i + vec2( 0, 1 ) ), lsH( i + 1.0 ), f.x ), f.y ); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 p = mat2( ${Math.cos(goc).toFixed(5)}, ${Math.sin(goc).toFixed(5)}, ${(-Math.sin(goc)).toFixed(5)}, ${Math.cos(goc).toFixed(5)} ) * vLs, g = p / ${o.toFixed(2)}, e = fwidth( g ), q = abs( fract( g ) - 0.5 ); float gan = 1.0 - smoothstep( 0.05, 0.35, max( e.x, e.y ) );
        float ron = max( smoothstep( 0.5 - 0.012 - e.x, 0.5 - 0.004, q.x ), smoothstep( 0.5 - 0.012 - e.y, 0.5 - 0.004, q.y ) ) * gan;
        vec2 G = p / 7.2, E = fwidth( G ), Q = abs( fract( G ) - 0.5 ); float khe = max( smoothstep( 0.5 - 0.0022 - E.x, 0.5, Q.x ), smoothstep( 0.5 - 0.0022 - E.y, 0.5, Q.y ) ) * ( 1.0 - smoothstep( 0.02, 0.09, max( E.x, E.y ) ) );
        float vien = lsH( floor( g ) ), l = lsN( p * 0.13 ) * 0.55 + lsN( p * 0.6 ) * 0.3 + lsN( p * 2.6 ) * 0.15, hat = lsN( p * 38.0 );
        diffuseColor.rgb *= ( 1.0 + ( vien - 0.5 ) * 0.11 * gan ) * ( 0.80 + 0.34 * l ) * ( 1.0 + ( hat - 0.5 ) * 0.10 * gan ) * ( 1.0 - 0.36 * ron ) * ( 1.0 - 0.45 * khe );
        float o1 = smoothstep( 0.60, 0.78, lsN( p * 0.42 + 31.0 ) * 0.7 + lsN( p * 1.9 ) * 0.3 ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.74, 0.71, 0.66 ), o1 * 0.6 );
        lsNham = ( l - 0.5 ) * 0.35 + 0.12 * ron - 0.10 * vien * gan; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp( roughnessFactor + lsNham, 0.25, 1.0 );');
  };
  m.customProgramCacheKey = () => 'ntLatSan' + o + goc.toFixed(3); return m;
}
export { h01 as nhieu };
