import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220sq1';

// Khu vực Tháp Trầm Hương & Quảng trường 2/4 Nha Trang (1:1 theo mặt bằng OSM)
// - Tháp Trầm Hương: gốc (0, 0), bệ đá granite tròn 2 tầng, 5 bồn hoa xen 5 cánh sóng, bia đá, đèn đuốc/hải đăng đêm.
// - Quảng trường 2/4: tâm (15.19, 138.97), lát đá hoa cương hoạ tiết, Cột Cờ Tổ quốc 20 m rung theo gió,
//   cụm chữ check-in "I ♥ NHA TRANG", sân khấu + màn LED Festival Biển, ghế đá, bồn hoa giấy, đèn pha cao áp,
//   lan can bờ kè bậc thang xuống bãi biển & dãy dù ghế bãi biển.

function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

// Hoạ tiết sân đá hoa cương quanh Tháp Trầm Hương (hoa sen/la bàn hướng tâm)
function makeTowerPlazaTex() {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2;
    ctx.fillStyle = '#cfc9be';
    ctx.fillRect(0, 0, w, h);

    // Lưới gạch đá granit nền
    ctx.strokeStyle = 'rgba(95, 90, 82, 0.22)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= w; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }

    // Các vòng tròn đồng tâm đá granit xám – kem – đỏ đô
    const rings = [
      [250, '#9c978e'],
      [238, '#dad3c5'],
      [212, '#8b4139'],
      [200, '#dfd8cb'],
      [158, '#b5afa4'],
      [148, '#e3ddd2'],
    ];
    for (const [r, col] of rings) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 10 nan đá hướng tâm (khớp kiến trúc 5 cánh Tháp Trầm Hương)
    ctx.strokeStyle = '#7e3b33';
    ctx.lineWidth = 7;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 115, cy + Math.sin(a) * 115);
      ctx.lineTo(cx + Math.cos(a) * 238, cy + Math.sin(a) * 238);
      ctx.stroke();
    }

    // Viền ngoài mờ nhẹ để hòa mượt vào sân quảng trường OSM
    const gr = ctx.createRadialGradient(cx, cy, 226, cx, cy, 256);
    gr.addColorStop(0, 'rgba(207, 201, 190, 0)');
    gr.addColorStop(1, 'rgba(207, 201, 190, 1)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
  });
}

// Hoạ tiết đá hoa cương Quảng trường 2/4 (trục lễ đài trung tâm + ô lát granit lớn)
function makeMainSquareTex() {
  return makeCanvasTex(512, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#d3cdc2';
    ctx.fillRect(0, 0, w, h);

    // Các mảng đá lớn xen kẽ 2 tông xám – kem
    const cell = 32;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const alt = ((x / cell + y / cell) & 1) === 0;
        ctx.fillStyle = alt ? '#d8d2c7' : '#c8c2b7';
        ctx.fillRect(x, y, cell, cell);
      }
    }

    // Đường biên đá xám đậm chạy quanh sân quảng trường
    ctx.strokeStyle = '#7c7870';
    ctx.lineWidth = 18;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.strokeStyle = '#924038';
    ctx.lineWidth = 8;
    ctx.strokeRect(28, 28, w - 56, h - 56);

    // Trục lễ đài trung tâm chạy dọc từ Tháp Trầm Hương → Cột Cờ → Sân khấu
    ctx.fillStyle = '#c5bcae';
    ctx.fillRect(w * 0.5 - 58, 36, 116, h - 72);
    ctx.fillStyle = '#8f3f37';
    ctx.fillRect(w * 0.5 - 64, 36, 8, h - 72);
    ctx.fillRect(w * 0.5 + 56, 36, 8, h - 72);

    // Các ô hoa văn trang trí dọc trục trung tâm
    ctx.strokeStyle = '#8f3f37';
    ctx.lineWidth = 5;
    for (let y = 96; y < h - 96; y += 128) {
      ctx.save();
      ctx.translate(w * 0.5, y);
      ctx.rotate(Math.PI * 0.25);
      ctx.strokeRect(-26, -26, 52, 52);
      ctx.restore();
    }

    // Ron gạch tinh tế
    ctx.strokeStyle = 'rgba(70, 66, 60, 0.20)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += 16) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
  });
}

// Lá cờ Tổ quốc Việt Nam (tỉ lệ 3:2 chuẩn, sao vàng 5 cánh sắc nét)
function makeVietnamFlagTex() {
  return makeCanvasTex(512, 342, (ctx, w, h) => {
    ctx.fillStyle = '#da251d';
    ctx.fillRect(0, 0, w, h);
    // Nếp vải nhẹ
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0.0, 'rgba(0,0,0,0.12)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.08)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.08)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.05)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Ngôi sao vàng 5 cánh giữa lá cờ
    const cx = w * 0.5, cy = h * 0.5, R = h * 0.30, r = R * 0.382;
    ctx.fillStyle = '#ffff00';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? R : r;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  });
}

// Màn hình LED sự kiện Quảng trường 2/4
function makeStageLedTex() {
  return makeCanvasTex(1024, 384, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0.0, '#072a54');
    bg.addColorStop(0.5, '#0b4f8c');
    bg.addColorStop(1.0, '#093463');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Sóng biển cách điệu
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.bezierCurveTo(w * 0.28, h * 0.56, w * 0.62, h * 0.88, w, h * 0.66);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    ctx.fill();

    // Khung viền vàng rực rỡ
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.font = '800 54px "Segoe UI", Arial, sans-serif';
    ctx.fillText('QUẢNG TRƯỜNG 2/4 • NHA TRANG', w * 0.5, h * 0.36);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
    ctx.fillText('THÀNH PHỐ BIỂN XINH ĐẸP — KHÁNH HÒA', w * 0.5, h * 0.64);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '600 22px "Segoe UI", Arial, sans-serif';
    ctx.fillText('FESTIVAL BIỂN NHA TRANG • CHÀO MỪNG QUÝ KHÁCH', w * 0.5, h * 0.82);
  });
}

// Bảng chữ check-in "I ♥ NHA TRANG" & bia đá Tháp Trầm Hương
function makeCheckinTex(title, sub, theme = 'checkin') {
  return makeCanvasTex(1024, 256, (ctx, w, h) => {
    if (theme === 'plaque') {
      ctx.fillStyle = '#2d2926';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#facc15';
      ctx.font = '800 66px "Segoe UI", Arial, sans-serif';
      ctx.fillText(title, w * 0.5, h * 0.42);
      ctx.fillStyle = '#e7e5e4';
      ctx.font = '600 34px "Segoe UI", Arial, sans-serif';
      ctx.fillText(sub, w * 0.5, h * 0.74);
    } else {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, '#0284c7');
      g.addColorStop(0.5, '#0ea5e9');
      g.addColorStop(1, '#0369a1');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Vẽ "I ♥ NHA TRANG" với trái tim đỏ nổi bật
      ctx.font = '900 94px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('I', 130, h * 0.46);
      ctx.fillStyle = '#ef4444';
      ctx.fillText('♥', 225, h * 0.48);
      ctx.fillStyle = '#fef08a';
      ctx.fillText('NHA TRANG', 620, h * 0.46);
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '700 30px "Segoe UI", Arial, sans-serif';
      ctx.fillText(sub, w * 0.5, h * 0.82);
    }
  });
}

function makeSoftPoolTex() {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0.0, 'rgba(255, 232, 178, 0.92)');
    g.addColorStop(0.4, 'rgba(255, 196, 102, 0.42)');
    g.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeBatcher() {
  const map = new Map();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  return {
    add(mat, geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, castShadow = true) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      e.set(rx, ry, rz, 'YXZ');
      q.setFromEuler(e);
      p.set(x, y, z);
      s.set(sx, sy, sz);
      m.compose(p, q, s);
      g.applyMatrix4(m);
      let b = map.get(mat);
      if (!b) { b = { geos: [], castShadow: false }; map.set(mat, b); }
      if (castShadow) b.castShadow = true;
      b.geos.push(g);
    },
    addBox(mat, w, h, d, x, y, z, ry = 0, castShadow = true) {
      this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0, 1, 1, 1, castShadow);
    },
    build(parent, name) {
      const grp = new THREE.Group();
      grp.name = name;
      let draws = 0;
      for (const [mat, b] of map) {
        if (!b.geos.length) continue;
        const merged = mergeGeometries(b.geos, false);
        b.geos.forEach((g) => g.dispose());
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = b.castShadow;
        mesh.receiveShadow = true;
        grp.add(mesh);
        draws++;
      }
      parent.add(grp);
      return { grp, draws };
    },
  };
}

export function buildTramHuongSquare({ RAPIER, world, parent, thRoot, thX = 0, thZ = 0, yPlaza = 0.15 }) {
  const group = new THREE.Group();
  group.name = 'NT_TramHuong_And_Square24';
  parent.add(group);

  // 1) Nâng cấp vật liệu Tháp Trầm Hương (để ban đêm kính lõi & búp sen phát sáng vàng ấm như ngọn đuốc/hải đăng!)
  const glassCoreMats = [];
  const budWinMats = [];
  const petalMats = [];
  if (thRoot) {
    thRoot.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (o.name === 'TT_GlassCore') {
        o.material = new THREE.MeshPhysicalMaterial({
          color: 0x0e679e,
          metalness: 0.18,
          roughness: 0.09,
          reflectivity: 0.96,
          transparent: true,
          opacity: 0.82,
          emissive: 0xffb347,
          emissiveIntensity: 0.0,
          side: THREE.DoubleSide,
        });
        glassCoreMats.push(o.material);
      } else if (o.name === 'TT_BudWindows') {
        o.material = new THREE.MeshStandardMaterial({
          color: 0x1680bd,
          roughness: 0.14,
          metalness: 0.25,
          emissive: 0xffcf6b,
          emissiveIntensity: 0.0,
          side: THREE.DoubleSide,
        });
        budWinMats.push(o.material);
      } else if (o.name.includes('Petal') || o.name.includes('BudFrames')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf4f0e8,
          roughness: 0.52,
          metalness: 0.04,
          emissive: 0xffd596,
          emissiveIntensity: 0.0,
          side: THREE.DoubleSide,
          shadowSide: THREE.FrontSide,
        });
        petalMats.push(o.material);
      } else if (o.name.includes('Wave')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf3ead8,
          roughness: 0.58,
          emissive: 0xffcc80,
          emissiveIntensity: 0.0,
        });
        petalMats.push(o.material);
      } else if (o.name === 'TT_Swallows') {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.42,
          emissive: 0xfff3d4,
          emissiveIntensity: 0.0,
        });
        petalMats.push(o.material);
      }
    });
  }

  // Các vật liệu chung cho Quảng trường 2/4
  const matGraniteLight = new THREE.MeshStandardMaterial({ color: 0xd8d1c5, roughness: 0.68 });
  const matGraniteDark = new THREE.MeshStandardMaterial({ color: 0x67635d, roughness: 0.72 });
  const matGraniteRed = new THREE.MeshStandardMaterial({ color: 0x8b3a34, roughness: 0.62 });
  const matWhiteStone = new THREE.MeshStandardMaterial({ color: 0xebe8e1, roughness: 0.58 });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.24 });
  const matGold = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.82, roughness: 0.26 });
  const matSoil = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.96 });
  const matLeaf = new THREE.MeshStandardMaterial({ color: 0x2a662b, roughness: 0.88, flatShading: true });
  const matFlowerRed = new THREE.MeshStandardMaterial({ color: 0xdc2665, roughness: 0.82, flatShading: true });
  const matFlowerGold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.80, flatShading: true });
  const matBenchWood = new THREE.MeshStandardMaterial({ color: 0x8c5a34, roughness: 0.78 });
  const matStageDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.35 });
  const matLampHead = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffe0a3, emissiveIntensity: 0.0, roughness: 0.32 });
  const matBeacon = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffb703, emissiveIntensity: 0.15, roughness: 0.2 });
  // Dù bãi biển nhiều màu
  const matUmbBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.75, side: THREE.DoubleSide });
  const matUmbRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.75, side: THREE.DoubleSide });
  const matUmbGold = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.75, side: THREE.DoubleSide });
  const matUmbWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75, side: THREE.DoubleSide });

  const B = makeBatcher();

  // 2) Mặt sân lát đá hoa cương hoạ tiết quanh Tháp Trầm Hương & toàn bộ Quảng trường 2/4
  const towerPlazaMesh = new THREE.Mesh(
    new THREE.CircleGeometry(28.5, 48),
    new THREE.MeshStandardMaterial({
      map: makeTowerPlazaTex(),
      roughness: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  towerPlazaMesh.rotation.x = -Math.PI * 0.5;
  towerPlazaMesh.position.set(thX, yPlaza + 0.025, thZ);
  towerPlazaMesh.receiveShadow = true;
  group.add(towerPlazaMesh);

  // Sân chính Quảng trường 2/4 khớp chính xác polygon OSM (tâm 15.19, 138.97, nghiêng ~0.138 rad theo bờ biển)
  const sqX = 15.2, sqZ = 138.0, sqYaw = 0.138;
  const sqPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 198.0),
    new THREE.MeshStandardMaterial({
      map: makeMainSquareTex(),
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  sqPlane.rotation.order = 'YXZ';
  sqPlane.rotation.set(-Math.PI * 0.5, sqYaw, 0);
  sqPlane.position.set(sqX, yPlaza + 0.022, sqZ);
  sqPlane.receiveShadow = true;
  group.add(sqPlane);

  // Helper chuyển toạ độ cục bộ trên trục Quảng trường 2/4 (+lx = hướng Đông ra biển, +lz = hướng Nam dọc quảng trường)
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];

  // 3) Bệ đá hoa cương tròn 5 bậc + 5 bồn hoa rực rỡ ôm sát chân Tháp Trầm Hương
  for (let s = 0; s < 5; s++) {
    const r = 14.3 - s * 0.62;
    const mat = s % 2 === 0 ? matGraniteLight : matGraniteDark;
    B.add(mat, new THREE.CylinderGeometry(r, r + 0.28, 0.22, 40), thX, yPlaza + 0.11 + s * 0.21, thZ, 0, 0, 0, 1, 1, 1, false);
  }
  // Vành đá đỏ đô trên mặt bậc đỉnh & 10 trụ đá tròn bao quanh quảng trường tháp
  B.add(matGraniteRed, new THREE.CylinderGeometry(11.95, 12.1, 0.08, 40), thX, yPlaza + 1.09, thZ, 0, 0, 0, 1, 1, 1, false);
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2;
    B.add(matGraniteDark, new THREE.CylinderGeometry(0.18, 0.22, 0.68, 8), thX + Math.cos(a) * 16.4, yPlaza + 0.34, thZ + Math.sin(a) * 16.4, 0, 0, 0, 1, 1, 1, false);
  }
  // 5 bồn hoa hình cánh hoa đặt xen kẽ giữa 5 cánh sóng Tháp Trầm Hương
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.32;
    const fx = thX + Math.cos(a) * 14.9;
    const fz = thZ + Math.sin(a) * 14.9;
    B.add(matWhiteStone, new THREE.CylinderGeometry(2.35, 2.5, 0.48, 12), fx, yPlaza + 0.24, fz, 0, a, 0, 1, 1, 1, false);
    B.add(matSoil, new THREE.CylinderGeometry(2.05, 2.05, 0.44, 10), fx, yPlaza + 0.28, fz, 0, a, 0, 1, 1, 1, false);
    for (let k = 0; k < 5; k++) {
      const ka = a + (k / 5) * Math.PI * 2;
      const kr = k === 0 ? 0 : 1.15;
      const bx = fx + Math.cos(ka) * kr, bz = fz + Math.sin(ka) * kr;
      B.add(matLeaf, new THREE.DodecahedronGeometry(0.68, 0), bx, yPlaza + 0.72, bz, 0, k, 0, 1.1, 0.75, 1.1, false);
      B.add(k % 2 === 0 ? matFlowerRed : matFlowerGold, new THREE.DodecahedronGeometry(0.42, 0), bx, yPlaza + 1.05, bz, 0, k * 1.3, 0, 1.1, 0.65, 1.1, false);
    }
  }
  // Lồng đèn vàng tinh tế đặt gọn trong đỉnh búp sen Tháp Trầm Hương (y ≈ 28.8 m)
  B.add(matBeacon, new THREE.CylinderGeometry(0.62, 0.85, 1.35, 12), thX, yPlaza + 28.8, thZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matGold, new THREE.TorusGeometry(0.98, 0.075, 8, 20), thX, yPlaza + 28.7, thZ, Math.PI * 0.5, 0, 0, 1, 1, 1, false);

  // Bia đá "THÁP TRẦM HƯƠNG • NHA TRANG" phía Tây hướng ra đường Trần Phú
  const plaqueTex = makeCheckinTex('THÁP TRẦM HƯƠNG', 'BIỂU TƯỢNG THÀNH PHỐ BIỂN NHA TRANG', 'plaque');
  const plaqueMat = new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.42, emissive: 0xffffff, emissiveMap: plaqueTex, emissiveIntensity: 0.04 });
  B.addBox(matGraniteDark, 0.55, 1.65, 4.4, thX - 18.2, yPlaza + 0.82, thZ, 0, true);
  const plaquePlate = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 1.05), plaqueMat);
  plaquePlate.position.set(thX - 18.50, yPlaza + 1.02, thZ);
  plaquePlate.rotation.y = -Math.PI * 0.5;
  group.add(plaquePlate);

  // 4) KHU VỰC CỘT CỜ QUẢNG TRƯỜNG 2/4 (trục trung tâm quảng trường, phía Nam Tháp Trầm Hương)
  const [fcX, fcZ] = toSq(-1.5, -62.0); // ~(5.1, 76.2)
  B.addBox(matGraniteDark, 12.6, 0.32, 12.6, fcX, yPlaza + 0.16, fcZ, sqYaw, false);
  B.addBox(matGraniteLight, 10.4, 0.32, 10.4, fcX, yPlaza + 0.48, fcZ, sqYaw, false);
  B.addBox(matGraniteRed, 8.0, 0.34, 8.0, fcX, yPlaza + 0.81, fcZ, sqYaw, true);
  // Bệ đá trung tâm + trụ cột cờ cao 20 m + quả cầu vàng đỉnh cột
  B.add(matGraniteRed, new THREE.CylinderGeometry(1.15, 1.55, 1.45, 8), fcX, yPlaza + 1.68, fcZ, 0, sqYaw, 0, 1, 1, 1, true);
  B.add(matGold, new THREE.CylinderGeometry(1.22, 1.22, 0.14, 16), fcX, yPlaza + 2.42, fcZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matSteel, new THREE.CylinderGeometry(0.11, 0.24, 19.5, 12), fcX, yPlaza + 12.15, fcZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matGold, new THREE.SphereGeometry(0.32, 12, 10), fcX, yPlaza + 22.05, fcZ, 0, 0, 0, 1, 1, 1, false);
  // 4 bồn hoa 4 góc đài cột cờ
  for (const sx of [-4.4, 4.4]) {
    for (const sz of [-4.4, 4.4]) {
      const [bx, bz] = toSq(-1.5 + sx, -62.0 + sz);
      B.addBox(matWhiteStone, 1.5, 0.55, 1.5, bx, yPlaza + 0.62, bz, sqYaw, false);
      B.add(matLeaf, new THREE.DodecahedronGeometry(0.62, 0), bx, yPlaza + 1.05, bz, 0, sx + sz, 0, 1.1, 0.72, 1.1, false);
      B.add(matFlowerRed, new THREE.DodecahedronGeometry(0.38, 0), bx, yPlaza + 1.32, bz, 0, sx, 0, 1.0, 0.7, 1.0, false);
    }
  }
  // Lá cờ Tổ quốc Việt Nam khổ lớn (có hoạt ảnh bay phấp phới nhẹ trong gió biển!)
  const flagW = 4.8, flagH = 3.2;
  const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 16, 4);
  flagGeo.translate(flagW * 0.5 + 0.14, 0, 0);
  const flagBaseX = Float32Array.from(flagGeo.attributes.position.array);
  const flagTex = makeVietnamFlagTex();
  const flagMat = new THREE.MeshStandardMaterial({
    map: flagTex,
    roughness: 0.55,
    side: THREE.DoubleSide,
    emissive: 0xaa2018,
    emissiveIntensity: 0.0,
  });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(fcX, yPlaza + 20.1, fcZ);
  flagMesh.rotation.y = sqYaw - 0.35; // hướng gió biển thổi nhẹ vào đất liền
  flagMesh.castShadow = true;
  group.add(flagMesh);

  // Collider đài cột cờ
  if (RAPIER && world) {
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(fcX, yPlaza + 1.0, fcZ)
        .setRotation({ x: 0, y: Math.sin(sqYaw * 0.5), z: 0, w: Math.cos(sqYaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(4.8, 1.0, 4.8), rb);
  }

  // 5) CỤM BIỂU TƯỢNG CHECK-IN "I ♥ NHA TRANG" mép Tây Quảng trường 2/4 hướng ra Trần Phú
  const [ckX, ckZ] = toSq(-15.5, -34.0);
  const ckTex = makeCheckinTex('I ♥ NHA TRANG', 'QUẢNG TRƯỜNG 2/4 • KHÁNH HÒA', 'checkin');
  const ckMat = new THREE.MeshStandardMaterial({ map: ckTex, roughness: 0.35, emissive: 0xffffff, emissiveMap: ckTex, emissiveIntensity: 0.08 });
  B.addBox(matWhiteStone, 1.6, 0.85, 11.4, ckX, yPlaza + 0.42, ckZ, sqYaw, true);
  B.addBox(matGraniteRed, 1.8, 0.14, 11.6, ckX, yPlaza + 0.88, ckZ, sqYaw, false);
  const ckBox = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.55, 10.4), [ckMat, ckMat, matWhiteStone, matWhiteStone, matWhiteStone, matWhiteStone]);
  ckBox.position.set(ckX, yPlaza + 2.22, ckZ);
  ckBox.rotation.y = sqYaw;
  ckBox.castShadow = true;
  group.add(ckBox);
  if (RAPIER && world) {
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(ckX, yPlaza + 1.5, ckZ)
        .setRotation({ x: 0, y: Math.sin(sqYaw * 0.5), z: 0, w: Math.cos(sqYaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.0, 1.5, 5.8), rb);
  }

  // 6) SÂN KHẤU NGOÀI TRỜI & MÀN HÌNH LED FESTIVAL BIỂN phía Nam Quảng trường 2/4
  const [stX, stZ] = toSq(0, 62.0); // ~(23.7, 199.4)
  B.addBox(matStageDark, 24.0, 1.15, 10.5, stX, yPlaza + 0.58, stZ, sqYaw, true);
  B.addBox(matGraniteRed, 24.4, 0.16, 10.9, stX, yPlaza + 1.20, stZ, sqYaw, false);
  // Khung trụ giàn không gian 2 bên & mái vòm nhẹ
  for (const sx of [-11.2, 11.2]) {
    const [px, pz] = toSq(sx, 65.2);
    B.addBox(matSteel, 0.55, 8.6, 0.55, px, yPlaza + 5.5, pz, sqYaw, true);
  }
  const [topX, topZ] = toSq(0, 65.2);
  B.addBox(matStageDark, 23.2, 0.85, 1.2, topX, yPlaza + 9.6, topZ, sqYaw, false);
  // Màn hình LED khổ lớn hướng về phía Bắc (nhìn thẳng ra toàn sân Quảng trường & Cột Cờ)
  const ledTex = makeStageLedTex();
  const ledMat = new THREE.MeshStandardMaterial({ map: ledTex, roughness: 0.25, emissive: 0xffffff, emissiveMap: ledTex, emissiveIntensity: 0.20 });
  const [ledX, ledZ] = toSq(0, 64.5);
  const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 6.8), ledMat);
  ledMesh.position.set(ledX, yPlaza + 5.4, ledZ);
  ledMesh.rotation.y = sqYaw + Math.PI; // quay mặt về phía Bắc (-Z)
  group.add(ledMesh);
  if (RAPIER && world) {
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(stX, yPlaza + 1.0, stZ)
        .setRotation({ x: 0, y: Math.sin(sqYaw * 0.5), z: 0, w: Math.cos(sqYaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(12.2, 1.2, 5.5), rb);
  }

  // 7) GHẾ ĐÁ CÔNG VIÊN, BỒN HOA GIẤY, LAN CAN BỜ KÈ BIỂN & CỘT ĐÈN PHA QUẢNG TRƯỜNG
  // Hàng ghế đá & bồn hoa dọc mép Đông (nhìn ra biển) và mép Tây quảng trường
  for (let i = 0; i < 8; i++) {
    const lz = -80 + i * 21.5;
    // Bồn hoa giấy + ghế đá phía Đông (nhìn ra vịnh Nha Trang)
    const [ex, ez] = toSq(17.2, lz);
    B.addBox(matBenchWood, 0.58, 0.10, 2.2, ex, yPlaza + 0.48, ez, sqYaw, false);
    B.addBox(matBenchWood, 0.10, 0.45, 2.2, ex - 0.24, yPlaza + 0.72, ez, sqYaw, false);
    B.addBox(matGraniteDark, 0.52, 0.44, 0.16, ex, yPlaza + 0.22, ez - 0.85, sqYaw, false);
    B.addBox(matGraniteDark, 0.52, 0.44, 0.16, ex, yPlaza + 0.22, ez + 0.85, sqYaw, false);

    // Bồn hoa tròn xen kẽ giữa các ghế
    if (i < 7) {
      const [px, pz] = toSq(17.8, lz + 10.8);
      B.add(matWhiteStone, new THREE.CylinderGeometry(1.35, 1.48, 0.55, 10), px, yPlaza + 0.27, pz, 0, 0, 0, 1, 1, 1, false);
      B.add(matLeaf, new THREE.DodecahedronGeometry(0.95, 0), px, yPlaza + 0.92, pz, 0, i, 0, 1.05, 0.85, 1.05, false);
      B.add(i % 2 === 0 ? matFlowerRed : matFlowerGold, new THREE.DodecahedronGeometry(0.58, 0), px, yPlaza + 1.28, pz, 0, i * 1.7, 0, 1.1, 0.68, 1.1, false);
    }

    // Ghế đá mép Tây quảng trường (hướng vào sân quảng trường)
    if (i !== 2) { // chừa chỗ cho cụm chữ I ♥ NHA TRANG
      const [wx, wz] = toSq(-17.5, lz);
      B.addBox(matBenchWood, 0.58, 0.10, 2.2, wx, yPlaza + 0.48, wz, sqYaw, false);
      B.addBox(matBenchWood, 0.10, 0.45, 2.2, wx + 0.24, yPlaza + 0.72, wz, sqYaw, false);
      B.addBox(matGraniteDark, 0.52, 0.44, 0.16, wx, yPlaza + 0.22, wz - 0.85, sqYaw, false);
      B.addBox(matGraniteDark, 0.52, 0.44, 0.16, wx, yPlaza + 0.22, wz + 0.85, sqYaw, false);
    }
  }

  // Lan can bờ kè đá thấp mép Đông quảng trường (chừa 3 lối bậc thang xuống bãi cát)
  for (let lz = -92; lz <= 92; lz += 9.5) {
    if (Math.abs(lz + 45) < 6 || Math.abs(lz - 12) < 6 || Math.abs(lz - 68) < 6) {
      // Bậc thang đá xuống bãi biển
      for (let st = 0; st < 3; st++) {
        const [bx, bz] = toSq(22.6 + st * 0.65, lz);
        B.addBox(matGraniteLight, 0.65, 0.22, 6.4, bx, yPlaza - 0.10 - st * 0.14, bz, sqYaw, false);
      }
      continue;
    }
    const [bx, bz] = toSq(22.1, lz);
    B.addBox(matWhiteStone, 0.45, 0.72, 8.8, bx, yPlaza + 0.36, bz, sqYaw, false);
    B.addBox(matGraniteDark, 0.54, 0.10, 8.9, bx, yPlaza + 0.74, bz, sqYaw, false);
  }

  // 6 cột đèn pha cao 14 m kiểu Quảng trường 2/4 + quầng sáng mặt sân ban đêm
  const poolTex = makeSoftPoolTex();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  poolMat.userData.keepBasic = true;
  const plazaNightGroup = new THREE.Group();
  plazaNightGroup.name = 'NT_Square24_NightPools';
  const mastCoords = [
    [-19.0, -88], [19.0, -88],
    [-19.0, -10], [19.0, -10],
    [-19.0, 74],  [19.0, 74],
  ];
  for (const [mx, mz] of mastCoords) {
    const [wx, wz] = toSq(mx, mz);
    B.add(matSteel, new THREE.CylinderGeometry(0.14, 0.26, 13.8, 8), wx, yPlaza + 6.9, wz, 0, 0, 0, 1, 1, 1, false);
    B.add(matSteel, new THREE.TorusGeometry(0.85, 0.08, 6, 12), wx, yPlaza + 13.7, wz, Math.PI * 0.5, 0, 0, 1, 1, 1, false);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      B.addBox(matLampHead, 0.48, 0.22, 0.32, wx + Math.cos(a) * 0.85, yPlaza + 13.6, wz + Math.sin(a) * 0.85, a, false);
    }
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), poolMat);
    pm.rotation.x = -Math.PI * 0.5;
    pm.position.set(wx, yPlaza + 0.06, wz);
    plazaNightGroup.add(pm);
  }
  // Quầng sáng vàng ấm bao quanh chân Tháp Trầm Hương & Đài Cột Cờ ban đêm
  const thPool = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), poolMat);
  thPool.rotation.x = -Math.PI * 0.5;
  thPool.position.set(thX, yPlaza + 0.06, thZ);
  plazaNightGroup.add(thPool);

  const fcPool = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), poolMat);
  fcPool.rotation.x = -Math.PI * 0.5;
  fcPool.position.set(fcX, yPlaza + 0.06, fcZ);
  plazaNightGroup.add(fcPool);

  // 5 chùm tia sáng kiến trúc dịu nhẹ hắt đứng lên 5 cánh Tháp Trầm Hương ban đêm (không dùng PointLight!)
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.075,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  beamMat.userData.keepBasic = true;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.85, 17.0, 8, 1, true), beamMat);
    beam.position.set(thX + Math.cos(a) * 7.2, yPlaza + 10.0, thZ + Math.sin(a) * 7.2);
    beam.rotation.z = Math.cos(a) * 0.14;
    beam.rotation.x = -Math.sin(a) * 0.14;
    plazaNightGroup.add(beam);
  }
  plazaNightGroup.visible = false;
  group.add(plazaNightGroup);

  // 8) DÃY DÙ CHE NẮNG & GHẾ NẰM BÃI BIỂN trên bãi cát phía Đông Quảng trường 2/4
  const umbMats = [matUmbBlue, matUmbWhite, matUmbRed, matUmbGold];
  for (let i = 0; i < 16; i++) {
    const lz = -105 + i * 16.0;
    const rowOff = (i % 2) * 7.5;
    const [ux, uz] = toSq(33.5 + rowOff, lz);
    const uy = 0.0;
    B.add(matSteel, new THREE.CylinderGeometry(0.04, 0.04, 2.45, 6), ux, uy + 1.22, uz, 0, 0, 0, 1, 1, 1, false);
    B.add(umbMats[i % umbMats.length], new THREE.ConeGeometry(1.75, 0.65, 8, 1, true), ux, uy + 2.42, uz, 0, i * 0.5, 0, 1, 1, 1, true);
    // 2 ghế nằm bãi biển đặt dưới tán dù
    B.addBox(matUmbWhite, 1.75, 0.24, 0.68, ux + 0.2, uy + 0.26, uz - 0.72, sqYaw, false);
    B.addBox(matUmbWhite, 1.75, 0.24, 0.68, ux + 0.2, uy + 0.26, uz + 0.72, sqYaw, false);
  }

  const built = B.build(group, 'NT_Square24_Merged');
  built.grp.layers.set(LAYER_MAIN_ONLY);

  return {
    group,
    draws: built.draws + 5,
    setNight(isNight) {
      const k = isNight ? 1 : 0;
      for (const m of glassCoreMats) m.emissiveIntensity = 0.05 + 0.75 * k;
      for (const m of budWinMats) m.emissiveIntensity = 0.08 + 1.35 * k;
      for (const m of petalMats) m.emissiveIntensity = 0.16 * k;
      matLampHead.emissiveIntensity = 2.0 * k;
      matBeacon.emissiveIntensity = 0.15 + 1.85 * k;
      plaqueMat.emissiveIntensity = 0.04 + 0.55 * k;
      ckMat.emissiveIntensity = 0.08 + 0.78 * k;
      ledMat.emissiveIntensity = 0.22 + 0.85 * k;
      flagMat.emissiveIntensity = 0.28 * k;
      plazaNightGroup.visible = !!isNight;
    },
    update(timeSec) {
      // Hoạt ảnh lá cờ Tổ quốc tung bay nhẹ nhàng theo gió biển Nha Trang
      const pos = flagGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const bx = flagBaseX[i * 3];
        const by = flagBaseX[i * 3 + 1];
        const t = Math.max(0, (bx - 0.14) / flagW);
        const wave = Math.sin(t * 5.2 - timeSec * 4.2) * 0.28 * t + Math.sin(t * 9.5 - timeSec * 6.5 + by) * 0.08 * t;
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    },
  };
}
