import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220audit1';

// Khu vực Tháp Trầm Hương & Quảng trường 2/4 Nha Trang — Dựng chuẩn 1:1 theo 3 video flycam TikTok thực tế:
// - Sân Tháp Trầm Hương: nền đá xám đậm (slate grey) hình đa giác vát góc vươn ra biển, 5 lối đi hình nan quạt
//   xám nhạt xen 5 thảm cỏ tam giác giữa các cụm sóng trắng kem; bờ kè biển phía Đông vẽ tranh sóng biển xanh dương
//   + cầu thang gạch nâu góc Đông Bắc xuống bãi cát.
// - Tiền sảnh phía Nam tháp: 2 cổng vòm trắng nhiều nan đồng tâm trên bậc gạch nâu 2 bên sàn gỗ nâu rộng,
//   dải cỏ gắn chữ nổi trắng "WELCOME TO NHA TRANG", dãy 6 vòm nan trắng dọc mép đường Trần Phú, 2 cột đèn pha cao đối xứng.
// - Quảng trường 2/4: nền gạch vuông hồng đất nung chia ô bởi dải đá xám sáng, mỗi ô giữa khảm hoa văn ngôi sao 4 cánh cong
//   + hình thoi vàng cát chuẩn thực tế; 2 dải cỏ xanh viền cây dọc hai bên Đông/Tây; Đài Cột Cờ Tổ quốc 20 m & sân khấu ở nửa Nam.
// - Công viên phía Bắc tháp: lối dạo vòng tròn lát đỏ hồng bao bãi cỏ tròn + đài phun nước 3 tầng giữa rặng cây bóng mát & dừa biển.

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

// Nền sân đá xám đậm quanh Tháp Trầm Hương với 5 lối vào xám sáng hướng tâm (chuẩn video @dinhlove79)
function makeTowerTerraceTex() {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const cx = w * 0.5, cy = h * 0.5;
    // Nền đá granite xám đậm (slate grey)
    ctx.fillStyle = '#5c6670';
    ctx.fillRect(0, 0, w, h);

    // Lưới đá lát mịn
    ctx.strokeStyle = 'rgba(220, 226, 232, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= w; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
    }

    // 5 lối đi lát đá xám sáng hình nan quạt dẫn từ sân vào 5 cửa Tháp Trầm Hương
    ctx.fillStyle = '#aeb6be';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.18;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(45, -18);
      ctx.lineTo(235, -42);
      ctx.lineTo(235, 42);
      ctx.lineTo(45, 18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Vòng đá sáng ôm quanh bệ chân tháp
    ctx.fillStyle = '#c8cdd2';
    ctx.beginPath();
    ctx.arc(cx, cy, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#47505a';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Viền bo đá sáng quanh mép sân tháp
    ctx.strokeStyle = '#d4d8dc';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  });
}

// Hoạ tiết mặt sân Quảng trường 2/4 CHUẨN 1:1 theo video flycam (@dinhlove79 & @flycamhenrycuong):
// Nền gạch hồng đất nung (#c4928c) chia 3 cột bằng dải đá xám sáng (#dcded9), mỗi ô trung tâm khảm
// hoa văn ngôi sao/hoa 4 cánh cong viền xám đậm + hình thoi vàng cát ở tâm!
function makeRealSquare24Tex() {
  return makeCanvasTex(1024, 2048, (ctx, w, h) => {
    // 1) Nền hồng đất nung dịu mắt
    ctx.fillStyle = '#c5928c';
    ctx.fillRect(0, 0, w, h);

    // Lưới gạch lát nhỏ tinh tế
    ctx.strokeStyle = 'rgba(72, 56, 54, 0.14)';
    ctx.lineWidth = 1.5;
    for (let x = 0; x <= w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // 2) Khung ô lưới dải đá xám sáng chạy dọc & ngang (giống hệt ảnh flycam @dinhlove79!)
    const bandW = 54;
    const colLeft = 232;
    const colRight = w - 232 - bandW;
    const bayH = 358;
    const topPad = 62; // thu gọn khoảng hồng đầu sân để hoa văn ngôi sao 4 cánh nổi bật ngay trước "WELCOME TO NHA TRANG"!

    // 2 dải đá xám sáng chạy dọc
    ctx.fillStyle = '#e0e2df';
    ctx.fillRect(colLeft, topPad, bandW, h - topPad - 36);
    ctx.fillRect(colRight, topPad, bandW, h - topPad - 36);

    // Các dải đá xám sáng chạy ngang chia thành 5 ô hoa văn lớn
    const nBays = 5;
    for (let b = 0; b <= nBays; b++) {
      const y = topPad + b * bayH;
      ctx.fillStyle = '#e0e2df';
      ctx.fillRect(24, y, w - 48, bandW);
    }

    // Vẽ hoa văn ngôi sao / hoa 4 cánh cong tương phản rõ nét trong từng ô trung tâm (chuẩn ảnh @dinhlove79!)
    const midX = w * 0.5;
    const innerW = colRight - (colLeft + bandW);
    for (let b = 0; b < nBays; b++) {
      const topY = topPad + b * bayH + bandW;
      const innerH = bayH - bandW;
      const midY = topY + innerH * 0.5;

      // Nền xám sáng sạch sẽ bên trong ô trung tâm
      ctx.fillStyle = '#e6e8e5';
      ctx.fillRect(colLeft + bandW, topY, innerW, innerH);

      // 4 cánh hoa/sao cong xám ghi đậm viền sắc nét vươn ra 4 góc ô
      const rx = innerW * 0.45;
      const ry = innerH * 0.45;
      ctx.save();
      ctx.translate(midX, midY);

      ctx.fillStyle = '#8b929a';
      ctx.strokeStyle = '#3f464e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-rx, -ry);
      ctx.quadraticCurveTo(0, -ry * 0.40, rx, -ry);
      ctx.quadraticCurveTo(rx * 0.40, 0, rx, ry);
      ctx.quadraticCurveTo(0, ry * 0.40, -rx, ry);
      ctx.quadraticCurveTo(-rx * 0.40, 0, -rx, -ry);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Vòng cung mảnh bao 4 góc cánh hoa
      ctx.strokeStyle = '#4f565f';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.89, ry * 0.89, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Hình thoi/vuông xoay màu vàng cát ấm tương phản rõ ở tâm
      const dm = Math.min(rx, ry) * 0.62;
      ctx.fillStyle = '#c5a076';
      ctx.strokeStyle = '#5e4e3f';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -dm);
      ctx.lineTo(dm, 0);
      ctx.lineTo(0, dm);
      ctx.lineTo(-dm, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // Lối dạo lát đá xám sáng chạy dọc 2 mép ngoài sân quảng trường
    ctx.fillStyle = '#d4d6d3';
    ctx.fillRect(0, 0, 26, h);
    ctx.fillRect(w - 26, 0, 26, h);
  });
}

// Bảng chữ nổi trắng "WELCOME TO NHA TRANG" đặt trên dải cỏ trước sàn gỗ nâu (chuẩn ảnh @dinhlove79!)
function makeWelcomeNhaTrangTex() {
  return makeCanvasTex(1024, 192, (ctx, w, h) => {
    ctx.fillStyle = '#2d5c2b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d9e3d5';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 72px "Segoe UI", Arial, sans-serif';
    // Bóng chữ nhẹ tạo chiều sâu 3D
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillText('WELCOME TO NHA TRANG', w * 0.5 + 3, h * 0.54 + 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('WELCOME TO NHA TRANG', w * 0.5, h * 0.52);
  });
}

// Lá cờ Tổ quốc Việt Nam (tỉ lệ 3:2 chuẩn, sao vàng 5 cánh sắc nét)
function makeVietnamFlagTex() {
  return makeCanvasTex(512, 342, (ctx, w, h) => {
    ctx.fillStyle = '#da251d';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0.0, 'rgba(0,0,0,0.12)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.08)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.08)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.05)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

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

// Màn hình LED sân khấu cuối Quảng trường 2/4
function makeStageLedTex() {
  return makeCanvasTex(1024, 384, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0.0, '#7f1d1d');
    bg.addColorStop(0.5, '#b91c1c');
    bg.addColorStop(1.0, '#7f1d1d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.font = '800 54px "Segoe UI", Arial, sans-serif';
    ctx.fillText('QUẢNG TRƯỜNG 2/4 • NHA TRANG', w * 0.5, h * 0.38);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 34px "Segoe UI", Arial, sans-serif';
    ctx.fillText('CHÀO MỪNG ĐẾN VỚI THÀNH PHỐ BIỂN KHÁNH HÒA', w * 0.5, h * 0.68);
  });
}

function makeSoftPoolTex() {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0.0, 'rgba(255, 232, 178, 0.90)');
    g.addColorStop(0.42, 'rgba(255, 196, 102, 0.40)');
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
      geo.dispose(); // giải phóng ngay geometry nguồn để không rò GPU memory!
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

  // 1) Shader kính xanh coban theo toạ độ thế giới (KHÔNG cần UV vì TT_GlassCore/TT_BudWindows trong GLB không có TEXCOORD_0!)
  const glassCoreMats = [];
  const budWinMats = [];
  const petalMats = [];
  const thNightU = { value: 0.0 };
  const makeCobaltGlassMat = (isPhysical, emitScale) => {
    const cls = isPhysical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const opts = isPhysical
      ? { color: 0x0b4b82, metalness: 0.34, roughness: 0.08, reflectivity: 0.98, transparent: true, opacity: 0.92, side: THREE.DoubleSide }
      : { color: 0x0d5894, metalness: 0.32, roughness: 0.12, side: THREE.DoubleSide };
    const m = new cls(opts);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uThNight = thNightU;
      sh.uniforms.uThEmit = { value: emitScale };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vThWPos;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvThWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uThNight;\nuniform float uThEmit;\nvarying vec3 vThWPos;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Khung đố kính ngang 6 tầng & dọc theo toạ độ thế giới (không phụ thuộc UV!)
          float _h = max(0.0, vThWPos.y - 1.5);
          float _fy = fract(_h / 3.85);
          float _ang = atan(vThWPos.z, vThWPos.x);
          float _fa = fract((_ang + 3.14159265) / 0.31415926);
          float _mull = max(step(_fy, 0.075), step(0.955, _fy));
          _mull = max(_mull, step(_fa, 0.055));
          float _grad = clamp(_h / 26.0, 0.0, 1.0);
          vec3 _cobalt = mix(vec3(0.03, 0.18, 0.38), vec3(0.07, 0.36, 0.64), _grad);
          diffuseColor.rgb = mix(_cobalt, vec3(0.84, 0.88, 0.92), _mull * 0.88);
          float _thLit = (1.0 - _mull) * (0.65 + 0.35 * sin(_h * 0.8 + _ang * 5.0));`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.28) * _thLit * uThEmit * uThNight;`
        );
    };
    m.customProgramCacheKey = () => isPhysical ? 'ntTramHuongGlassPhys1' : 'ntTramHuongGlassStd1';
    return m;
  };
  if (thRoot) {
    thRoot.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (o.name === 'TT_GlassCore') {
        o.material = makeCobaltGlassMat(true, 0.78);
        glassCoreMats.push(o.material);
      } else if (o.name === 'TT_BudWindows') {
        o.material = makeCobaltGlassMat(false, 1.15);
        budWinMats.push(o.material);
      } else if (o.name.includes('Petal') || o.name.includes('BudFrames')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf7f5f0,
          roughness: 0.48,
          metalness: 0.04,
          emissive: 0xffd596,
          emissiveIntensity: 0.0,
          side: THREE.DoubleSide,
          shadowSide: THREE.FrontSide,
        });
        petalMats.push(o.material);
      } else if (o.name.includes('Wave')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf1eadb,
          roughness: 0.56,
          emissive: 0xffd18a,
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

  // Vật liệu chung
  const matWhiteArch = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.42 });
  const matSlate = new THREE.MeshStandardMaterial({ color: 0x5c6670, roughness: 0.78 });
  const matLightStone = new THREE.MeshStandardMaterial({ color: 0xd5d8dc, roughness: 0.68 });
  const matBrick = new THREE.MeshStandardMaterial({ color: 0x9e5847, roughness: 0.80 });
  const matTimberDeck = new THREE.MeshStandardMaterial({ color: 0x8b6242, roughness: 0.76 });
  const matGrass = new THREE.MeshStandardMaterial({ color: 0x3b7232, roughness: 0.92 });
  const matLeafDark = new THREE.MeshStandardMaterial({ color: 0x245926, roughness: 0.86 });
  const matLeafBright = new THREE.MeshStandardMaterial({ color: 0x3a7a34, roughness: 0.84 });
  const matLeafPine = new THREE.MeshStandardMaterial({ color: 0x265c2e, roughness: 0.88 });
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x58402e, roughness: 0.94 });
  const matFlowerRed = new THREE.MeshStandardMaterial({ color: 0xdc2665, roughness: 0.82, flatShading: true });
  const matFlowerGold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.80, flatShading: true });
  const matPinkRing = new THREE.MeshStandardMaterial({ color: 0xc27b76, roughness: 0.78 });
  const matWater = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.14, metalness: 0.25 });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.24 });
  const matGold = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.82, roughness: 0.26 });
  const matRedCarpet = new THREE.MeshStandardMaterial({ color: 0xa61e22, roughness: 0.72 });
  const matLampHead = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0xffe0a3, emissiveIntensity: 0.0, roughness: 0.30 });
  const matBenchWood = new THREE.MeshStandardMaterial({ color: 0x845534, roughness: 0.78 });
  const matUmbCream = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.76, side: THREE.DoubleSide });
  const matUmbBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.76, side: THREE.DoubleSide });

  const B = makeBatcher();

  // Helper dựng cây nhiệt đới tán lá đa tầng tròn mượt (bỏ hoàn toàn ConeGeometry & Dodecahedron thô!)
  const addLushTree = (tx, tz, sc = 1.0, seed = 0) => {
    const th = 3.2 * sc;
    B.add(matTrunk, new THREE.CylinderGeometry(0.14 * sc, 0.24 * sc, th, 7), tx, yPlaza + th * 0.5, tz, 0, 0, 0, 1, 1, 1, false);
    // 2 nhánh xiên nâng tán
    B.add(matTrunk, new THREE.CylinderGeometry(0.07 * sc, 0.11 * sc, 1.5 * sc, 5), tx - 0.35 * sc, yPlaza + th * 0.88, tz + 0.18 * sc, 0, 0, 0.52, 1, 1, 1, false);
    B.add(matTrunk, new THREE.CylinderGeometry(0.07 * sc, 0.11 * sc, 1.4 * sc, 5), tx + 0.32 * sc, yPlaza + th * 0.85, tz - 0.18 * sc, 0, 0.8, -0.48, 1, 1, 1, false);
    const lobes = [
      [0.0,  1.25,  0.0,  1.85, 1.05, 1.80, matLeafDark],
      [-1.05, 0.85,  0.45, 1.35, 0.82, 1.30, matLeafDark],
      [ 1.02, 0.90, -0.42, 1.32, 0.82, 1.28, matLeafDark],
      [ 0.35, 1.65,  0.55, 1.25, 0.80, 1.22, matLeafBright],
      [-0.45, 1.58, -0.60, 1.22, 0.78, 1.18, matLeafBright],
      [ 0.85, 1.35,  0.72, 1.10, 0.72, 1.08, matLeafBright],
      [-0.88, 1.28, -0.75, 1.08, 0.70, 1.05, matLeafDark],
      [ 0.02, 1.95, -0.05, 1.12, 0.72, 1.10, matLeafBright],
    ];
    for (let k = 0; k < lobes.length; k++) {
      const [ox, oy, oz, sx, sy, sz, m] = lobes[k];
      const ang = seed * 1.1;
      const rx = ox * Math.cos(ang) - oz * Math.sin(ang);
      const rz = ox * Math.sin(ang) + oz * Math.cos(ang);
      B.add(m, new THREE.IcosahedronGeometry(1.0, 1), tx + rx * sc, yPlaza + th + oy * sc * 0.75, tz + rz * sc, 0, k + seed, 0, sx * sc, sy * sc, sz * sc, false);
    }
  };

  // Đóng kín chóp đỉnh búp sen Tháp Trầm Hương (lấp khe hở nhỏ trên đỉnh tram_huong.glb)
  const apexCap = new THREE.SphereGeometry(1.45, 16, 12);
  apexCap.scale(0.88, 2.15, 0.88);
  B.add(matWhiteArch, apexCap, thX, yPlaza + 29.55, thZ, 0, 0, 0, 1, 1, 1, true);

  // 2) NỀN SÂN THÁP TRẦM HƯƠNG (đá xám đậm + 5 lối nan quạt xám sáng, bám sát góc nghiêng bờ biển)
  const thYaw = 0.138;
  const towerTerrace = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 52.0),
    new THREE.MeshStandardMaterial({
      map: makeTowerTerraceTex(),
      roughness: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    })
  );
  towerTerrace.rotation.order = 'YXZ';
  towerTerrace.rotation.set(-Math.PI * 0.5, thYaw, 0);
  towerTerrace.position.set(thX - 0.5, yPlaza + 0.026, thZ + 2.0);
  towerTerrace.receiveShadow = true;
  group.add(towerTerrace);

  // Bệ chân thấp gọn ôm khít 5 cụm sóng trắng kem (đúng thực tế, không còn chồng bậc cao như bánh cưới!)
  B.add(matLightStone, new THREE.CylinderGeometry(12.2, 12.6, 0.34, 30), thX, yPlaza + 0.17, thZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matSlate, new THREE.CylinderGeometry(11.3, 11.6, 0.38, 30), thX, yPlaza + 0.42, thZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matLightStone, new THREE.CylinderGeometry(10.6, 10.8, 0.32, 30), thX, yPlaza + 0.72, thZ, 0, 0, 0, 1, 1, 1, false);

  // 5 thảm cỏ & bụi cây xanh cắt tỉa hình tam giác/hình thang xen giữa 5 cụm sóng quanh chân tháp (đúng ảnh @dinhlove79!)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.44;
    const gx = thX + Math.cos(a) * 13.8;
    const gz = thZ + Math.sin(a) * 13.8;
    B.addBox(matLightStone, 5.2, 0.24, 3.6, gx, yPlaza + 0.12, gz, -a, false);
    B.addBox(matGrass, 4.7, 0.26, 3.1, gx, yPlaza + 0.16, gz, -a, false);
    for (let k = -1; k <= 1; k++) {
      const sx = gx - Math.sin(a) * k * 1.45;
      const sz = gz + Math.cos(a) * k * 1.45;
      B.add(matLeafDark, new THREE.DodecahedronGeometry(0.55, 0), sx, yPlaza + 0.56, sz, 0, i + k, 0, 1.15, 0.65, 1.15, false);
    }
  }

  // Bờ kè biển phía Đông Tháp Trầm Hương: kè đá bê tông nắp trắng gọn gàng (hết dải xanh lỗi z-fighting!) + 5 cây xanh tán mịn + cầu thang gạch nâu góc Đông Bắc!
  const csT = Math.cos(thYaw), ssT = Math.sin(thYaw);
  const toTh = (lx, lz) => [thX - 0.5 + lx * csT + lz * ssT, thZ + 2.0 - lx * ssT + lz * csT];
  const [mwX, mwZ] = toTh(22.3, 0);
  B.addBox(matLightStone, 0.55, 0.95, 51.4, mwX, yPlaza - 0.34, mwZ, thYaw, false);
  B.addBox(matWhiteArch, 0.68, 0.14, 51.6, mwX, yPlaza + 0.14, mwZ, thYaw, false);
  // Hàng 5 cây xanh tán mềm ven mép bờ kè phía Đông tháp
  for (let i = 0; i < 5; i++) {
    const [tx, tz] = toTh(19.6, -18 + i * 9.2);
    B.addBox(matLightStone, 1.8, 0.14, 1.8, tx, yPlaza + 0.07, tz, thYaw, false);
    addLushTree(tx, tz, 0.58, i * 1.3);
  }
  // Cầu thang gạch nâu rộng góc Đông Bắc sân tháp bước thẳng xuống bãi cát vàng
  for (let st = 0; st < 5; st++) {
    const [bx, bz] = toTh(23.1 + st * 0.55, -16.5);
    B.addBox(matBrick, 0.58, 0.24, 9.5, bx, yPlaza - 0.05 - st * 0.18, bz, thYaw, false);
  }

  // 3) TIỀN SẢNH PHÍA NAM THÁP TRẦM HƯƠNG (y hệt ảnh flycam @dinhlove79!)
  // Cổng vòm nan trắng thanh mảnh, mượt mà trên bậc thang gạch nâu + cụm hoa giấy/cây bụi ôm 2 bên
  const addWhiteRibbedArchway = (lx, lz, yawLocal, width = 4.4, height = 5.1, ribs = 5) => {
    const [ax, az] = toTh(lx, lz);
    const ry = thYaw + yawLocal;
    B.addBox(matBrick, width + 0.8, 0.22, 3.8, ax, yPlaza + 0.11, az, ry, false);
    for (let r = 0; r < ribs; r++) {
      const f = (r - (ribs - 1) * 0.5) * 0.64;
      const scale = 1.0 - Math.abs(r - (ribs - 1) * 0.5) * 0.06;
      const rx = ax + Math.sin(ry) * f;
      const rz = az + Math.cos(ry) * f;
      const rad = width * 0.46 * scale;
      B.addBox(matWhiteArch, 0.20, height * 0.52, 0.18, rx - Math.cos(ry) * rad, yPlaza + height * 0.26, rz + Math.sin(ry) * rad, ry, true);
      B.addBox(matWhiteArch, 0.20, height * 0.52, 0.18, rx + Math.cos(ry) * rad, yPlaza + height * 0.26, rz - Math.sin(ry) * rad, ry, true);
      B.add(matWhiteArch, new THREE.TorusGeometry(rad, 0.115, 8, 24, Math.PI), rx, yPlaza + height * 0.52, rz, 0, ry, 0, 1, 1.10, 1, true);
    }
    // Bụi hoa đỏ/vàng & lá xanh ôm hai bên chân cổng vòm
    for (const s of [-1, 1]) {
      const fx = ax + Math.cos(ry) * s * (width * 0.56);
      const fz = az - Math.sin(ry) * s * (width * 0.56);
      B.add(matLeafDark, new THREE.IcosahedronGeometry(0.68, 1), fx, yPlaza + 0.52, fz, 0, s, 0, 1.15, 0.72, 1.15, false);
      B.add(s > 0 ? matFlowerRed : matFlowerGold, new THREE.IcosahedronGeometry(0.38, 1), fx, yPlaza + 0.88, fz, 0, s * 2, 0, 1.05, 0.65, 1.05, false);
    }
  };

  // Hai cổng vòm trắng đối xứng bên Tây và bên Đông sân tiền sảnh phía Nam tháp!
  addWhiteRibbedArchway(-13.8, 29.0, 0, 4.4, 5.1, 5);
  addWhiteRibbedArchway(13.8, 29.0, 0, 4.4, 5.1, 5);

  // Dãy 6 vòm nan trắng cong thanh mảnh dọc mép Tây sân tháp sát đường Trần Phú
  for (let i = 0; i < 6; i++) {
    const [px, pz] = toTh(-21.2, 6.0 + i * 2.8);
    const ry = thYaw + Math.PI * 0.5;
    B.addBox(matWhiteArch, 0.16, 2.2, 0.16, px - Math.cos(ry) * 1.4, yPlaza + 1.1, pz + Math.sin(ry) * 1.4, ry, false);
    B.addBox(matWhiteArch, 0.16, 2.2, 0.16, px + Math.cos(ry) * 1.4, yPlaza + 1.1, pz - Math.sin(ry) * 1.4, ry, false);
    B.add(matWhiteArch, new THREE.TorusGeometry(1.4, 0.095, 8, 20, Math.PI), px, yPlaza + 2.2, pz, 0, ry, 0, 1, 1.05, 1, false);
  }

  // Sàn gỗ nâu rộng chính giữa hai cổng vòm trắng
  const [dkX, dkZ] = toTh(0, 29.5);
  B.addBox(matTimberDeck, 21.2, 0.34, 7.4, dkX, yPlaza + 0.17, dkZ, thYaw, false);
  B.addBox(matBrick, 21.8, 0.15, 8.0, dkX, yPlaza + 0.075, dkZ, thYaw, false);

  // Thảm hoa rực rỡ trước sàn gỗ nâu & bảng chữ nổi trắng "WELCOME TO NHA TRANG" sắc nét (có luống hoa đỏ/vàng hai bên!)
  const [wlX, wlZ] = toTh(0, 34.4);
  B.addBox(matGrass, 23.0, 0.28, 2.8, wlX, yPlaza + 0.14, wlZ, thYaw, false);
  for (let fi = -9; fi <= 9; fi++) {
    const [fx, fz] = toTh(fi * 1.15, 35.1);
    B.add(fi % 2 === 0 ? matFlowerRed : matFlowerGold, new THREE.IcosahedronGeometry(0.36, 1), fx, yPlaza + 0.42, fz, 0, fi, 0, 1.25, 0.65, 1.05, false);
  }
  const welcomeTex = makeWelcomeNhaTrangTex();
  const welcomeMat = new THREE.MeshStandardMaterial({
    map: welcomeTex,
    roughness: 0.35,
    emissive: 0xffffff,
    emissiveMap: welcomeTex,
    emissiveIntensity: 0.12,
  });
  const [wSignX, wSignZ] = toTh(0, 34.7);
  const wSignMesh = new THREE.Mesh(
    new THREE.BoxGeometry(13.8, 1.85, 0.30),
    [matWhiteArch, matWhiteArch, matWhiteArch, matWhiteArch, welcomeMat, welcomeMat]
  );
  wSignMesh.position.set(wSignX, yPlaza + 1.15, wSignZ);
  wSignMesh.rotation.y = thYaw;
  wSignMesh.castShadow = true;
  group.add(wSignMesh);

  // Vạch qua đường ngựa vằn (zebra crosswalks) trên 2 chiều đường Trần Phú đoạn Lê Thánh Tôn – Tháp Trầm Hương – Quảng trường 2/4 (chừa sạch dải phân cách cỏ!)
  const matZebra = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [cx, cz, cyaw] of [[-46.2, -28.0, 0.11], [-41.8, 22.0, 0.11], [-36.4, 74.0, 0.11]]) {
    for (let s = -9; s <= 9; s++) {
      if (Math.abs(s) <= 2) continue; // chừa hoàn toàn dải phân cách cỏ giữa đường
      const off = s * 1.08;
      B.addBox(matZebra, 0.48, 0.03, 3.6, cx + Math.cos(cyaw) * off, 0.035, cz - Math.sin(cyaw) * off, cyaw, false);
    }
  }

  // 4) QUẢNG TRƯỜNG 2/4 — LÁT GẠCH HỒNG ĐẤT NUNG + Ô XÁM SÁNG + HOA VĂN NGÔI SAO 4 CÁNH CONG CHUẨN 1:1
  const sqX = 15.2, sqZ = 140.0, sqYaw = 0.138;
  const cs = Math.cos(sqYaw), ss = Math.sin(sqYaw);
  const toSq = (lx, lz) => [sqX + lx * cs + lz * ss, sqZ - lx * ss + lz * cs];

  const sqPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(45.0, 198.0),
    new THREE.MeshStandardMaterial({
      map: makeRealSquare24Tex(),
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

  // Hai dải cỏ xanh chữ nhật liên tục dọc mép Tây (giáp Trần Phú) và mép Đông (giáp biển) của Quảng trường 2/4 (như ảnh @dinhlove79!)
  for (const sideX of [-19.4, 19.6]) {
    for (let seg = 0; seg < 5; seg++) {
      const lz = -72 + seg * 34;
      const [gx, gz] = toSq(sideX, lz);
      B.addBox(matLightStone, 3.6, 0.14, 27.5, gx, yPlaza + 0.07, gz, sqYaw, false);
      B.addBox(matGrass, 3.1, 0.18, 26.8, gx, yPlaza + 0.10, gz, sqYaw, false);
      // Cây xanh tán mịn nhiều tầng & ghế đá dọc bờ cỏ
      for (const offZ of [-8.0, 8.0]) {
        const [tx, tz] = toSq(sideX, lz + offZ);
        addLushTree(tx, tz, 0.72, seg * 3 + offZ);
      }
      // Ghế đá công viên quay vào sân quảng trường
      const [bx, bz] = toSq(sideX + (sideX < 0 ? 2.4 : -2.4), lz);
      B.addBox(matBenchWood, 0.55, 0.10, 2.2, bx, yPlaza + 0.46, bz, sqYaw, false);
      B.addBox(matSlate, 0.50, 0.42, 0.16, bx, yPlaza + 0.21, bz - 0.82, sqYaw, false);
      B.addBox(matSlate, 0.50, 0.42, 0.16, bx, yPlaza + 0.21, bz + 0.82, sqYaw, false);
    }
  }

  // Bờ kè biển trắng thấp & 3 bậc thang gạch nâu xuống bãi cát dọc mép Đông Quảng trường 2/4
  for (let lz = -90; lz <= 92; lz += 10.0) {
    if (Math.abs(lz + 40) < 6 || Math.abs(lz - 20) < 6 || Math.abs(lz - 70) < 6) {
      for (let st = 0; st < 4; st++) {
        const [bx, bz] = toSq(22.6 + st * 0.58, lz);
        B.addBox(matBrick, 0.60, 0.22, 6.8, bx, yPlaza - 0.08 - st * 0.16, bz, sqYaw, false);
      }
      continue;
    }
    const [bx, bz] = toSq(22.1, lz);
    B.addBox(matWhiteArch, 0.45, 0.62, 9.4, bx, yPlaza + 0.31, bz, sqYaw, false);
  }

  // 5) ĐÀI CỘT CỜ TỔ QUỐC 20 m & SÂN KHẤU SỰ KIỆN ĐẶT Ở NỬA NAM QUẢNG TRƯỜNG (giữ thông thoáng toàn bộ nửa Bắc trước Tháp!)
  const [fcX, fcZ] = toSq(7.5, 42.0); // phía Đông-Nam quảng trường đúng theo video @flycamhenrycuong & @nhadatkhanhhoa!
  B.addBox(matSlate, 11.4, 0.30, 11.4, fcX, yPlaza + 0.15, fcZ, sqYaw, false);
  B.addBox(matLightStone, 9.2, 0.30, 9.2, fcX, yPlaza + 0.45, fcZ, sqYaw, false);
  B.addBox(matBrick, 7.0, 0.32, 7.0, fcX, yPlaza + 0.76, fcZ, sqYaw, true);
  B.add(matLightStone, new THREE.CylinderGeometry(1.05, 1.42, 1.35, 8), fcX, yPlaza + 1.60, fcZ, 0, sqYaw, 0, 1, 1, 1, true);
  B.add(matSteel, new THREE.CylinderGeometry(0.11, 0.24, 19.5, 12), fcX, yPlaza + 12.0, fcZ, 0, 0, 0, 1, 1, 1, true);
  B.add(matGold, new THREE.SphereGeometry(0.30, 12, 10), fcX, yPlaza + 21.9, fcZ, 0, 0, 0, 1, 1, 1, false);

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
  flagMesh.position.set(fcX, yPlaza + 19.9, fcZ);
  flagMesh.rotation.y = sqYaw - 0.35;
  flagMesh.castShadow = true;
  group.add(flagMesh);

  if (RAPIER && world) {
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(fcX, yPlaza + 1.0, fcZ)
        .setRotation({ x: 0, y: Math.sin(sqYaw * 0.5), z: 0, w: Math.cos(sqYaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(4.5, 1.0, 4.5), rb);
  }

  // Sân khấu ngoài trời thảm đỏ & màn hình LED ở cuối Nam Quảng trường 2/4 (đúng video @flycamhenrycuong!)
  const [stX, stZ] = toSq(-1.0, 78.0);
  B.addBox(matSlate, 22.0, 1.05, 9.6, stX, yPlaza + 0.52, stZ, sqYaw, true);
  B.addBox(matRedCarpet, 21.6, 0.12, 9.2, stX, yPlaza + 1.10, stZ, sqYaw, false);
  for (const sx of [-10.2, 10.2]) {
    const [px, pz] = toSq(-1.0 + sx, 81.2);
    B.addBox(matSteel, 0.50, 7.8, 0.50, px, yPlaza + 5.0, pz, sqYaw, true);
  }
  const [topX, topZ] = toSq(-1.0, 81.2);
  B.addBox(matRedCarpet, 21.8, 0.85, 1.4, topX, yPlaza + 8.9, topZ, sqYaw, false);
  const ledTex = makeStageLedTex();
  const ledMat = new THREE.MeshStandardMaterial({ map: ledTex, roughness: 0.25, emissive: 0xffffff, emissiveMap: ledTex, emissiveIntensity: 0.18 });
  const [ledX, ledZ] = toSq(-1.0, 80.5);
  const ledMesh = new THREE.Mesh(new THREE.PlaneGeometry(17.5, 6.2), ledMat);
  ledMesh.position.set(ledX, yPlaza + 5.1, ledZ);
  ledMesh.rotation.y = sqYaw + Math.PI;
  group.add(ledMesh);
  if (RAPIER && world) {
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(stX, yPlaza + 1.0, stZ)
        .setRotation({ x: 0, y: Math.sin(sqYaw * 0.5), z: 0, w: Math.cos(sqYaw * 0.5) })
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(11.2, 1.1, 5.0), rb);
  }

  // 6) CÔNG VIÊN ĐÀI PHUN NƯỚC VÒNG TRÒN PHÍA BẮC THÁP TRẦM HƯƠNG (y hệt video @dinhlove79 & @nhadatkhanhhoa!)
  const [pkX, pkZ] = toTh(-6.5, -49.0);
  // Lối đi vòng tròn lát gạch đỏ hồng bao quanh bãi cỏ tròn + đài phun nước 3 tầng trắng
  B.add(matPinkRing, new THREE.CylinderGeometry(13.2, 13.4, 0.08, 32), pkX, yPlaza + 0.04, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matGrass, new THREE.CylinderGeometry(8.6, 8.8, 0.14, 28), pkX, yPlaza + 0.09, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(3.4, 3.6, 0.65, 20), pkX, yPlaza + 0.42, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWater, new THREE.CylinderGeometry(3.05, 3.05, 0.12, 20), pkX, yPlaza + 0.72, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(1.7, 0.6, 1.4, 16), pkX, yPlaza + 1.45, pkZ, 0, 0, 0, 1, 1, 1, false);
  B.add(matWhiteArch, new THREE.CylinderGeometry(0.95, 0.35, 1.1, 14), pkX, yPlaza + 2.55, pkZ, 0, 0, 0, 1, 1, 1, false);
  // Rặng cây bóng mát nhiệt đới rậm rạp (22 cây tán đa tầng mượt mà, BỎ HOÀN TOÀN hình nón/đa diện thô!)
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    const rad = 13.8 + (i % 4) * 4.4;
    const [tx, tz] = toTh(-4.5 + Math.cos(a) * rad * 1.18, -50.0 + Math.sin(a) * rad * 0.96);
    if (tx < -26) continue;
    const sc = 0.95 + (i % 4) * 0.24;
    addLushTree(tx, tz, sc, i * 1.7);
  }

  // 7) 2 CỘT ĐÈN PHA CAO ĐỐI XỨNG NGAY TRƯỚC "WELCOME TO NHA TRANG" + 4 CỘT DỌC QUẢNG TRƯỜNG & ĐÈN ĐÊM
  const poolTex = makeSoftPoolTex();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.50,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  poolMat.userData.keepBasic = true;
  const plazaNightGroup = new THREE.Group();
  plazaNightGroup.name = 'NT_Square24_NightPools';

  const mastWorldPts = [
    toTh(-13.8, 39.5), // cột đèn pha trái ngay trước "WELCOME TO NHA TRANG" (đúng ảnh @dinhlove79!)
    toTh(13.8, 39.5),  // cột đèn pha phải đối xứng
    toSq(-18.5, -10),
    toSq(18.5, -10),
    toSq(-18.5, 65),
    toSq(18.5, 65),
  ];
  for (const [wx, wz] of mastWorldPts) {
    B.add(matSteel, new THREE.CylinderGeometry(0.13, 0.24, 15.2, 8), wx, yPlaza + 7.6, wz, 0, 0, 0, 1, 1, 1, false);
    B.add(matSteel, new THREE.TorusGeometry(0.85, 0.08, 6, 12), wx, yPlaza + 15.1, wz, Math.PI * 0.5, 0, 0, 1, 1, 1, false);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      B.addBox(matLampHead, 0.46, 0.20, 0.30, wx + Math.cos(a) * 0.85, yPlaza + 15.0, wz + Math.sin(a) * 0.85, a, false);
    }
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), poolMat);
    pm.rotation.x = -Math.PI * 0.5;
    pm.position.set(wx, yPlaza + 0.06, wz);
    plazaNightGroup.add(pm);
  }
  const thPool = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), poolMat);
  thPool.rotation.x = -Math.PI * 0.5;
  thPool.position.set(thX, yPlaza + 0.06, thZ);
  plazaNightGroup.add(thPool);

  // 5 chùm tia sáng kiến trúc dịu nhẹ hắt đứng lên 5 cánh Tháp Trầm Hương ban đêm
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

  // 8) DÃY DÙ BÃI BIỂN TRẮNG KEM & XANH BIỂN THANH LỊCH (chuẩn clip Flycam Henry Cường & Nhà đất Khánh Hoà!)
  for (let i = 0; i < 16; i++) {
    const lz = -95 + i * 16.5;
    const rowOff = (i % 2) * 7.0;
    const [ux, uz] = toSq(33.0 + rowOff, lz);
    const uy = 0.0;
    B.add(matSteel, new THREE.CylinderGeometry(0.038, 0.038, 2.4, 6), ux, uy + 1.2, uz, 0, 0, 0, 1, 1, 1, false);
    B.add(i % 4 === 0 ? matUmbBlue : matUmbCream, new THREE.ConeGeometry(1.75, 0.62, 8, 1, true), ux, uy + 2.38, uz, 0, i * 0.5, 0, 1, 1, 1, true);
    B.addBox(matUmbCream, 1.75, 0.22, 0.66, ux + 0.2, uy + 0.24, uz - 0.72, sqYaw, false);
    B.addBox(matUmbCream, 1.75, 0.22, 0.66, ux + 0.2, uy + 0.24, uz + 0.72, sqYaw, false);
  }

  const built = B.build(group, 'NT_Square24_Merged');
  // Đệ quy LAYER_MAIN_ONLY xuống từng Mesh lá để gương chiếu hậu bỏ qua toàn bộ sân quảng trường
  built.grp.traverse((o) => { if (o.isMesh) o.layers.set(LAYER_MAIN_ONLY); });

  return {
    group,
    draws: built.draws + 6,
    setNight(isNight) {
      const k = isNight ? 1 : 0;
      thNightU.value = k;
      for (const m of petalMats) m.emissiveIntensity = 0.14 * k;
      matLampHead.emissiveIntensity = 2.0 * k;
      welcomeMat.emissiveIntensity = 0.06 + 0.85 * k;
      ledMat.emissiveIntensity = 0.18 + 0.88 * k;
      flagMat.emissiveIntensity = 0.28 * k;
      plazaNightGroup.visible = !!isNight;
    },
    update(timeSec) {
      const pos = flagGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const bx = flagBaseX[i * 3];
        const by = flagBaseX[i * 3 + 1];
        const t = Math.max(0, (bx - 0.14) / flagW);
        const wave = Math.sin(t * 5.2 - timeSec * 4.2) * 0.28 * t + Math.sin(t * 9.5 - timeSec * 6.5 + by) * 0.08 * t;
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
      flagGeo.computeVertexNormals();
    },
  };
}
