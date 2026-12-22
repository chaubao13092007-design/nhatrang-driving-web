// MÀN HÌNH GIỮA táp-lô: tháo ảnh tĩnh trong mô hình, thay bằng màn hình sống (như đầu Android trên xe phổ thông).
// 3 trang đổi bằng F2: bản đồ dẫn đường, camera lùi, thông tin chuyến đi. Vào số R tự chuyển sang camera lùi.
// Ngoài góc nhìn Khoang lái thì không vẽ, không tải texture, không tia dò (tốn 0).
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';

const W = 768, H = 384; // tỉ lệ 2:1 đúng bằng mặt màn hình trong mô hình (0,156 × 0,078 m)
const RAIL = 84, BAR = 64;
const FONT = '"Segoe UI", "Roboto", Arial, sans-serif';
const PAGES = ['map', 'cam', 'info'];
const PHOTO = { u0: 0.0007, u1: 0.2493, v0: 0.251, v1: 0.4982 }; // ô ảnh màn hình trong atlas
const CAM_POS = new THREE.Vector3(0, 0.93, -2.235); // nắp cốp, ngay trên biển số sau (toạ độ mô hình)
const CAM_PITCH = 35, CAM_HFOV = 125;
let bumperZ = -2.25;
const HALF_W = 0.9, RANGE = 2.5;
const HOURS = { dawn: 6, noon: 12, sunset: 17.5, night: 21 };

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
uniform sampler2D tUi;
uniform sampler2D tCam;
uniform float uCam;
uniform float uGain;
varying vec2 vUv;
void main() {
  vec4 ui = texture2D(tUi, vUv);
  // camera lùi thật cho ảnh lật gương (bên trái xe nằm bên trái màn hình)
  vec3 under = uCam > 0.5 ? texture2D(tCam, vec2(1.0 - vUv.x, vUv.y)).rgb : vec3(0.0);
  gl_FragColor = vec4(mix(under, ui.rgb * uGain, uCam > 0.5 ? ui.a : 1.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const S = {
  page: 'map', rPage: 'cam', inR: false,
  drawT: 0, camT: 0, rayT: 0, beepT: 0, clockBase: null, mode: null, elapsed: 0, driveS: 0,
  dist: [Infinity, Infinity, Infinity], dirty: true,
  stats: { camRenders: 0, draws: 0 },
};
let canvas, g, tex, mat, screen, rt, renderCam, modelCam, roads = null;

const shownPage = () => (S.inR ? S.rPage : S.page);

// ---------------- dựng mặt màn hình ----------------
function buildScreen(ctx) {
  const car = ctx.car, parent = car.interiorGroup || car.modelWrap;
  let dash = null;
  car.modelWrap.traverse((o) => { if (!dash && o.isMesh && o.name === 'Vios_Interior_Dash') dash = o; });
  if (!dash?.geometry?.index) throw new Error('không thấy lưới táp-lô');
  car.modelWrap.updateWorldMatrix(true, true);
  const toParent = parent.matrixWorld.clone().invert().multiply(dash.matrixWorld);
  const geo = dash.geometry, idx = geo.index.array, uv = geo.attributes.uv, pos = geo.attributes.position;
  const keep = [], verts = [], uvs = [];
  const v = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    let inside = true;
    const tp = [], tu = [];
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k];
      const u = uv.getX(i), w = uv.getY(i);
      v.fromBufferAttribute(pos, i).applyMatrix4(toParent);
      if (u < PHOTO.u0 - 0.002 || u > PHOTO.u1 + 0.002 || w < PHOTO.v0 - 0.002 || w > PHOTO.v1 + 0.002 ||
          Math.abs(v.x + 0.015) > 0.09 || v.y < 0.93 || v.y > 1.02) { inside = false; break; }
      tp.push(v.x, v.y, v.z - 0.0006); // nhích về phía người lái
      tu.push((u - PHOTO.u0) / (PHOTO.u1 - PHOTO.u0), 1 - (w - PHOTO.v0) / (PHOTO.v1 - PHOTO.v0));
    }
    if (inside) { verts.push(...tp); uvs.push(...tu); } else keep.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  if (!verts.length) throw new Error('không tìm thấy ảnh màn hình giữa trong mô hình');
  geo.setIndex(keep);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  screen = new THREE.Mesh(sg, mat);
  screen.name = 'Infotainment_Screen';
  parent.add(screen);
}

// Xe khác Vios: mô hình cho sẵn khung màn hình phẳng (dims.screen) → dán cùng mặt màn hình sống lên đó
const screens = new Map();
function useScreen(car) {
  let e = screens.get(car);
  if (!e && car.screenFace) {
    const f = car.screenFace, n = f.normal.clone().normalize(), u = f.up.clone().addScaledVector(n, -f.up.dot(n)).normalize();
    const w = Math.min(f.w, f.h * (W / H)), m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * (H / W)), mat);
    m.name = 'Infotainment_Screen';
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(u, n), u, n));
    m.position.copy(f.pos).addScaledVector(n, 0.004);
    car.modelWrap.add(m);
    e = { screen: m, cam: new THREE.Vector3(0, 0.62, f.zMin - 0.02), bumper: f.zMin };
    screens.set(car, e);
  }
  if (!e) return false;
  screen = e.screen; bumperZ = e.bumper; modelCam.position.copy(e.cam); modelCam.updateMatrixWorld();
  S.dirty = true;
  return true;
}

// ---------------- dữ liệu đường (dùng lại dữ liệu của minimap) ----------------
function roadLines(ctx) {
  if (roads) return roads;
  const rn = ctx.map.city?.data?.road_names;
  if (!rn) return null;
  const major = new Set(['Trần Phú', 'Phạm Văn Đồng', '2 Tháng 4', '23 Tháng 10', 'Lê Hồng Phong', 'Lê Thánh Tôn', 'Thái Nguyên', 'Nguyễn Thị Minh Khai', 'Yersin', 'Lý Tự Trọng']);
  roads = [];
  for (const [name, lines] of Object.entries(rn)) {
    for (const pts of lines) {
      if (!pts || pts.length < 2) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      roads.push({ pts, major: major.has(name), x0, x1, z0, z1 });
    }
  }
  roads.sort((a, b) => a.major - b.major);
  return roads;
}

// ---------------- vẽ giao diện ----------------
function box(x, y, w, h, r, fill) {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
}
function text(s, x, y, size, color = '#f1f5f9', align = 'left', weight = 600) {
  g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
}
const num = (v, d = 1) => v.toFixed(d).replace('.', ',');

function clockText(ctx) {
  let h = ctx.hour;
  if (h == null) h = S.clockBase + S.elapsed / 3600;
  const m = Math.floor((h % 24) * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function drawRail(page) {
  box(0, 0, RAIL, H, 0, '#0a101c');
  PAGES.forEach((p, i) => {
    const cy = 68 + i * 124, cx = RAIL / 2, on = p === page;
    if (on) box(8, cy - 46, RAIL - 16, 92, 16, '#0369a1');
    g.strokeStyle = g.fillStyle = on ? '#fff' : '#8fa3bd';
    g.lineWidth = 5; g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath();
    if (p === 'map') { g.moveTo(cx, cy - 22); g.lineTo(cx + 18, cy + 20); g.lineTo(cx, cy + 10); g.lineTo(cx - 18, cy + 20); g.closePath(); g.fill(); }
    else if (p === 'cam') { g.roundRect(cx - 24, cy - 14, 48, 32, 7); g.moveTo(cx - 9, cy - 15); g.lineTo(cx - 4, cy - 22); g.lineTo(cx + 6, cy - 22); g.lineTo(cx + 11, cy - 15); g.moveTo(cx + 9, cy + 2); g.arc(cx, cy + 2, 9, 0, Math.PI * 2); g.stroke(); }
    else { for (const [dx, hh] of [[-18, 18], [0, 40], [18, 28]]) { g.moveTo(cx + dx, cy + 20); g.lineTo(cx + dx, cy + 20 - hh); } g.lineWidth = 10; g.stroke(); }
  });
}

function drawBar(ctx, title) {
  box(RAIL, 0, W - RAIL, BAR, 0, '#0d1524');
  text(title, RAIL + 18, BAR / 2 + 1, 40);
  text(clockText(ctx), W - 16, BAR / 2 + 1, 42, '#e2e8f0', 'right', 700);
}

function drawMap(ctx) {
  const car = ctx.car, p = car.carGroup.position, e = car.carGroup.matrixWorld.elements;
  const L = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / L, fz = -e[10] / L;
  const cx = RAIL + (W - RAIL) / 2, cy = 262, ppm = 1.7;
  const rot = -Math.PI / 2 - Math.atan2(fz, fx); // đầu xe luôn hướng lên
  const info = ctx.map.city?.contains(p.x, p.z) ? ctx.map.city.roadInfo(p.x, p.z, fx, fz) : null;
  box(RAIL, 0, W - RAIL, H, 0, '#1b2638');
  g.save();
  g.beginPath(); g.rect(RAIL, BAR, W - RAIL, H - BAR); g.clip();
  g.translate(cx, cy); g.rotate(rot); g.scale(ppm, ppm); g.translate(-p.x, -p.z);
  // biển (cùng công thức đường bờ với minimap.js)
  g.fillStyle = '#12405f';
  g.beginPath(); g.moveTo(3000, -3050);
  for (let z = -3050; z <= 1950; z += 50) g.lineTo(72 + z * 0.138 + Math.max(0, z - 220) * 0.145 + Math.max(0, -450 - z) * 0.04, z);
  g.lineTo(3000, 1950); g.closePath(); g.fill();
  const list = roadLines(ctx), R = 330;
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (list) {
    for (const r of list) {
      if (r.x1 < p.x - R || r.x0 > p.x + R || r.z1 < p.z - R || r.z0 > p.z + R) continue;
      g.strokeStyle = r.major ? '#8c9db8' : '#566781';
      g.lineWidth = r.major ? 13 : 8;
      g.beginPath(); g.moveTo(r.pts[0][0], r.pts[0][1]);
      for (let i = 1; i < r.pts.length; i++) g.lineTo(r.pts[i][0], r.pts[i][1]);
      g.stroke();
    }
  }
  const mm = ctx.minimap;
  if (mm?._route) {
    g.strokeStyle = '#22d3ee'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(p.x, p.z);
    for (const q of mm._route) g.lineTo(q[0], q[1]);
    g.stroke();
  }
  const dot = (x, z, color, r) => { g.fillStyle = color; g.beginPath(); g.arc(x, z, r, 0, Math.PI * 2); g.fill(); };
  for (const lm of mm?._landmarks || []) dot(lm.x, lm.z, lm.c, 6);
  if (mm?._dest) dot(mm._dest.x, mm._dest.z, '#facc15', 9);
  g.restore();
  // mũi tên xe
  g.beginPath(); g.moveTo(cx, cy - 30); g.lineTo(cx + 22, cy + 22); g.lineTo(cx, cy + 10); g.lineTo(cx - 22, cy + 22); g.closePath();
  g.fillStyle = '#38bdf8'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke();
  drawBar(ctx, '');
  let name = info ? info.name || 'Đường chưa đặt tên' : 'Ngoài vùng bản đồ';
  g.font = `600 40px ${FONT}`;
  while (g.measureText(name).width > 490 && name.length > 4) name = name.slice(0, -2) + '…';
  text(name, RAIL + 18, BAR / 2 + 1, 40);
  if (info?.limit) {
    const x = W - 60, y = BAR + 58;
    g.beginPath(); g.arc(x, y, 44, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    g.lineWidth = 9; g.strokeStyle = '#d61f26'; g.stroke();
    text(String(info.limit), x, y + 2, 44, '#111', 'center', 800);
  }
  const kmh = Math.round(Math.abs(car.speedMS) * 3.6);
  box(RAIL + 14, H - 94, 196, 80, 14, 'rgba(10,16,28,0.92)');
  text(String(kmh), RAIL + 122, H - 52, 62, '#fff', 'right', 700);
  text('km/h', RAIL + 132, H - 46, 26, '#94a3b8');
}

function drawInfo(ctx) {
  const d = ctx.dash, car = ctx.car;
  box(RAIL, 0, W - RAIL, H, 0, '#111a2b');
  drawBar(ctx, 'Chuyến đi');
  const disc = (a, b) => Math.round(Math.max(car.wheels[a].discT || 0, car.wheels[b].discT || 0));
  const h = Math.floor(S.driveS / 3600), m = Math.floor(S.driveS / 60) % 60, s = Math.floor(S.driveS) % 60;
  const tiles = [
    ['Quãng đường', num(d.tripKm), 'km'],
    ['Tốc độ trung bình', S.driveS > 5 ? String(Math.round(d.tripKm / (S.driveS / 3600))) : '--', 'km/h'],
    ['Thời gian nổ máy', h ? `${h}:${String(m).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`, h ? 'giờ' : 'phút'],
    ['Nước làm mát', String(Math.round(d.coolantC)), '°C'],
    ['Phanh trước / sau', `${disc(0, 1)} / ${disc(2, 3)}`, '°C'],
    ['Xăng còn', num(d.fuelL), 'lít'],
  ];
  const tw = (W - RAIL - 36) / 2, th = 96;
  tiles.forEach(([label, value, unit], i) => {
    const x = RAIL + 12 + (i % 2) * (tw + 12), y = BAR + 8 + Math.floor(i / 2) * (th + 8);
    box(x, y, tw, th, 14, '#1c2942');
    text(label, x + 16, y + 23, 28, '#a9bcd8', 'left', 500);
    text(value, x + 16, y + 66, 52, '#fff', 'left', 700);
    g.font = `700 52px ${FONT}`;
    text(unit, x + 26 + g.measureText(value).width, y + 71, 28, '#7dd3fc');
  });
}

// góc bánh trước tương đương (mô hình xe đạp) lấy từ góc thật của 2 bánh
function frontAngle(car) {
  const a = car.wheels[0].steer || 0, b = car.wheels[1].steer || 0;
  if (Math.abs(a) < 1e-3 || Math.abs(b) < 1e-3) return (a + b) / 2;
  return Math.atan(2 / (1 / Math.tan(a) + 1 / Math.tan(b)));
}

// Đường đi của 2 góc cản sau khi lùi (Ackermann, tâm quay nằm trên trục sau). Trả điểm mặt đất theo quãng s.
function guidePath(car, side) {
  const wb = car.C.wheelbase, zr = -wb / 2, k = Math.tan(frontAngle(car)) / wb;
  const out = [];
  let x = 0, z = zr, h = 0;
  const ds = 0.1;
  for (let i = 0; i <= 25; i++) {
    const b = side * HALF_W, o = bumperZ - zr;
    out.push([x + b * Math.cos(h) + o * Math.sin(h), z - b * Math.sin(h) + o * Math.cos(h)]);
    h -= ds * k; // lùi
    x -= ds * Math.sin(h); z -= ds * Math.cos(h);
  }
  return out;
}

const _p = new THREE.Vector3();
function project([x, z]) {
  _p.set(x, 0.02, z).project(modelCam);
  return [(1 - _p.x) / 2 * W, (1 - _p.y) / 2 * H]; // lật gương
}

function drawCam(ctx) {
  g.clearRect(0, 0, W, H);
  drawRail('cam');
  const left = guidePath(ctx.car, 1).map(project), right = guidePath(ctx.car, -1).map(project);
  g.save();
  g.beginPath(); g.rect(RAIL, 0, W - RAIL, H); g.clip();
  g.lineCap = 'round'; g.lineJoin = 'round';
  // i = quãng đường × 10
  const bands = [[0, 5, '#ff3b30'], [5, 10, '#ffd60a'], [10, 20, '#30d158']];
  for (const [a, b, color] of bands) {
    g.strokeStyle = color; g.lineWidth = 9;
    for (const side of [left, right]) {
      g.beginPath(); g.moveTo(...side[a]);
      for (let i = a + 1; i <= b; i++) g.lineTo(...side[i]);
      g.stroke();
    }
    // vạch ngang ở cuối mỗi đoạn: 2 đầu ngắn
    for (const [from, to] of [[left[b], right[b]], [right[b], left[b]]]) {
      g.beginPath(); g.moveTo(...from);
      g.lineTo(from[0] + (to[0] - from[0]) * 0.2, from[1] + (to[1] - from[1]) * 0.2);
      g.stroke();
    }
  }
  for (const [i, label] of [[5, '0,5'], [10, '1'], [20, '2 m']]) {
    const q = left[i];
    g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.font = `700 34px ${FONT}`; g.textAlign = 'right'; g.textBaseline = 'middle';
    g.strokeText(label, q[0] - 14, q[1]); text(label, q[0] - 14, q[1], 34, '#fff', 'right', 700);
  }
  g.restore();
  // cảm biến lùi: 3 cung (trái, giữa, phải) và khoảng cách gần nhất
  const near = Math.min(...S.dist);
  box(W / 2 + RAIL / 2 - 160, 10, 320, 60, 14, 'rgba(8,13,24,0.75)');
  text(near < RANGE ? `Vật cản ${num(near)} m` : 'CAMERA LÙI', W / 2 + RAIL / 2, 41, 36,
    near < 0.5 ? '#ff5b52' : near < 1 ? '#ffd60a' : '#f1f5f9', 'center', 700);
  if (near < RANGE) {
    S.dist.forEach((d, i) => {
      if (d >= RANGE) return;
      const x = W / 2 + RAIL / 2 + (i - 1) * 150;
      g.strokeStyle = d < 0.5 ? '#ff3b30' : d < 1 ? '#ffd60a' : '#30d158';
      g.lineWidth = 14;
      g.beginPath(); g.arc(x, H - 122, 108, Math.PI * 0.36, Math.PI * 0.64); g.stroke();
    });
  }
  if (near >= RANGE) text('Chú ý quan sát xung quanh', W / 2 + RAIL / 2, H - 18, 26, 'rgba(255,255,255,0.85)', 'center', 500);
}

function redraw(ctx) {
  const page = shownPage();
  if (page === 'cam') drawCam(ctx);
  else {
    if (page === 'map') drawMap(ctx);
    else drawInfo(ctx);
    drawRail(page);
  }
  tex.needsUpdate = true;
  S.stats.draws++;
}

// ---------------- camera lùi ----------------
function renderReverse(ctx) {
  const { renderer: r, scene, car, mirrors } = ctx;
  car.modelWrap.updateWorldMatrix(true, false);
  renderCam.matrixWorld.multiplyMatrices(car.modelWrap.matrixWorld, modelCam.matrixWorld);
  renderCam.matrixWorldInverse.copy(renderCam.matrixWorld).invert();
  renderCam.far = Math.max(150, mirrors?.far || 220);
  const prevTarget = r.getRenderTarget(), prevShadow = r.shadowMap.autoUpdate;
  const winMesh = mirrors?.windowMesh, winMat = winMesh?.material;
  r.shadowMap.autoUpdate = false;
  screen.visible = false; // không tự soi vào chính ảnh đang vẽ
  if (winMesh) winMesh.material = mirrors.cheapWindowMat;
  try {
    r.setRenderTarget(rt);
    r.clear();
    r.render(scene, renderCam);
    S.stats.camRenders++;
  } finally {
    if (winMesh) winMesh.material = winMat;
    screen.visible = true;
    r.shadowMap.autoUpdate = prevShadow;
    r.setRenderTarget(prevTarget);
  }
}

// ---------------- cảm biến lùi (3 tia) + bíp ----------------
let ray;
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function sense(ctx) {
  const m = ctx.car.modelWrap.matrixWorld;
  ray ||= new ctx.RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  _d.set(0, 0, -1).transformDirection(m);
  [0.6, 0, -0.6].forEach((x, i) => { // +X mô hình = bên trái
    _o.set(x, 0.55, bumperZ).applyMatrix4(m);
    ray.origin.x = _o.x; ray.origin.y = _o.y; ray.origin.z = _o.z;
    ray.dir.x = _d.x; ray.dir.y = _d.y; ray.dir.z = _d.z;
    const hit = ctx.world.castRay(ray, RANGE, true, undefined, undefined, ctx.car.chassisCollider, ctx.car.body);
    S.dist[i] = hit ? hit.timeOfImpact ?? hit.toi ?? Infinity : Infinity;
  });
}
function beep(audio) {
  const a = audio?.ctx;
  if (!a || a.state !== 'running') return;
  const o = a.createOscillator(), v = a.createGain(), t = a.currentTime;
  o.frequency.value = 1900;
  v.gain.setValueAtTime(0, t);
  v.gain.linearRampToValueAtTime(0.06, t + 0.005);
  v.gain.setValueAtTime(0.06, t + 0.07);
  v.gain.linearRampToValueAtTime(0, t + 0.085);
  o.connect(v); v.connect(audio.master);
  o.start(t); o.stop(t + 0.1);
}

registerFeature({
  id: 'infotainment',
  order: 70,
  init(ctx) {
    canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    g = canvas.getContext('2d');
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    rt = new THREE.WebGLRenderTarget(480, 240, { type: ctx.mirrors?.rtType ?? THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false });
    mat = new THREE.ShaderMaterial({
      uniforms: { tUi: { value: tex }, tCam: { value: rt.texture }, uCam: { value: 0 }, uGain: { value: 1 } },
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    });
    buildScreen(ctx);

    const aspect = W / H;
    const vfov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(CAM_HFOV / 2)) / aspect));
    modelCam = new THREE.PerspectiveCamera(vfov, aspect, 0.05, 220);
    modelCam.position.copy(CAM_POS);
    modelCam.rotation.x = -THREE.MathUtils.degToRad(CAM_PITCH); // camera mặc định nhìn -Z = phía sau xe
    modelCam.updateMatrixWorld();
    renderCam = new THREE.PerspectiveCamera(vfov, aspect, 0.05, 220);
    renderCam.matrixAutoUpdate = false;
    renderCam.matrixWorldAutoUpdate = false;

    ctx.keymap.on('infotainment', () => {
      const next = PAGES[(PAGES.indexOf(shownPage()) + 1) % PAGES.length];
      if (S.inR) S.rPage = next; else S.page = next;
      S.dirty = true;
      if (ctx.camMode !== 'Cockpit') ctx.hud.showToast('Màn hình giữa nằm trong khoang lái — bấm V để vào');
    });
    screens.set(ctx.car, { screen, cam: CAM_POS, bumper: bumperZ });
    ctx.infotainment = S;
    S.canvas = canvas; // cho công cụ kiểm tra chụp lại
    window.__SIM.infotainment = S;
  },
  onVehicleChange(car) { useScreen(car); },
  update(dt, ctx) {
    if (!screens.has(ctx.car)) { S.dirty = true; return; } // xe không có màn hình giữa
    const car = ctx.car, mode = ctx.map._timeMode || 'dawn';
    if (mode !== S.mode) { S.mode = mode; S.clockBase = HOURS[mode] ?? 12; S.elapsed = 0; }
    if (!ctx.paused) { S.elapsed += dt; if (car.engineOn) S.driveS += dt; }
    const inR = car.getGearText() === 'R';
    if (inR !== S.inR) { S.inR = inR; S.rPage = 'cam'; S.dirty = true; }

    if (ctx.camMode !== 'Cockpit' || ctx.player?.active || document.body.classList.contains('cinema-mode')) { S.dirty = true; return; }

    const page = shownPage();
    mat.uniforms.uCam.value = page === 'cam' ? 1 : 0;
    const exposure = ctx.renderer.toneMappingExposure || 1;
    mat.uniforms.uGain.value = (ctx.map._isNight ? 0.55 : 1.15) / exposure; // ban đêm tự dịu

    if (inR && !ctx.paused) {
      S.rayT -= dt; S.beepT -= dt;
      if (S.rayT <= 0) { S.rayT = 0.1; sense(ctx); }
      const near = Math.min(...S.dist);
      if (near < RANGE && S.beepT <= 0) { beep(ctx.audio); S.beepT = near < 0.4 ? 0.1 : 0.12 + near * 0.3; }
    } else if (!inR) S.dist.fill(Infinity);

    S.drawT -= dt; S.camT -= dt;
    if (S.dirty || S.drawT <= 0) {
      S.drawT = page === 'info' ? 0.5 : 0.1; // ≤10 lần/giây
      redraw(ctx);
    }
    if (page === 'cam' && (S.dirty || S.camT <= 0)) {
      S.camT = 0.05; // ≤20 lần/giây
      renderReverse(ctx);
    }
    S.dirty = false;
  },
});
