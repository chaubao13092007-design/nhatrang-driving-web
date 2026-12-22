// Đồng hồ khoang lái tối giản của xe không phải Vios: một mặt phẳng canvas đặt đúng mặt đồng hồ (toạ độ mô hình):
// vòng tua ở giữa (kim, tới tachMax), số bên trái, km/h bên phải. Chỉ vẽ lại khi số liệu đổi, tối đa 30 lần/giây.
import * as THREE from 'three';

const W = 768;

export class CarCluster {
  // face: { pos:Vector3, normal:Vector3, up:Vector3, w, h }
  constructor(car, face) {
    this.car = car;
    const H = this.H = Math.round((W * face.h) / face.w);
    const cv = this.canvas = document.createElement('canvas');
    cv.width = W; cv.height = H;
    this.g = cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    const mesh = this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(face.w, face.h), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }));
    mesh.name = 'Car_Cluster';
    const n = face.normal.clone().normalize();
    const u = face.up.clone().addScaledVector(n, -face.up.dot(n)).normalize();
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(u, n), u, n));
    mesh.position.copy(face.pos).addScaledVector(n, 0.004);
    car.modelWrap.add(mesh);
    this._t = 1;
    this._key = '';
    this.update(0);
  }

  update(dt) {
    if ((this._t += dt) < 1 / 30) return;
    this._t = 0;
    const car = this.car, C = car.C;
    const rpm = Math.round(car.rpm / 50) * 50, kmh = Math.round(Math.abs(car.speedMS) * 3.6), gear = car.getGearText();
    const key = `${rpm}|${kmh}|${gear}|${car.tcs}|${car.engineOn}`;
    if (key === this._key) return;
    this._key = key;
    const g = this.g, H = this.H, max = C.tachMax ?? 8000;
    g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H);
    // vòng tua: mặt tròn ở giữa, cung 240°
    const cx = W / 2, cy = H * 0.56, r = H * 0.5 - 4;
    const a0 = (150 * Math.PI) / 180, span = (240 * Math.PI) / 180;
    const at = (v) => a0 + (Math.min(Math.max(v, 0), max) / max) * span;
    g.lineWidth = 5; g.strokeStyle = '#3b4658';
    g.beginPath(); g.arc(cx, cy, r, a0, a0 + span); g.stroke();
    g.strokeStyle = '#ef4444';
    g.beginPath(); g.arc(cx, cy, r, at(C.redlineRPM - 500), a0 + span); g.stroke();
    g.font = `bold ${Math.round(H * 0.11)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k <= max / 1000; k++) {
      const a = at(k * 1000), c = Math.cos(a), s = Math.sin(a);
      g.strokeStyle = '#e2e8f0'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx + c * (r - 9), cy + s * (r - 9)); g.lineTo(cx + c * r, cy + s * r); g.stroke();
      g.fillStyle = k * 1000 >= C.redlineRPM - 500 ? '#fca5a5' : '#cbd5e1';
      g.fillText(String(k), cx + c * (r - 21), cy + s * (r - 21));
    }
    const a = at(car.rpm);
    g.strokeStyle = '#ffb020'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4)); g.stroke();
    g.fillStyle = '#334155'; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
    // số và tốc độ
    g.fillStyle = car.rpm > C.redlineRPM - 600 ? '#ff5050' : '#f8fafc';
    g.font = `bold ${Math.round(H * 0.56)}px sans-serif`;
    g.fillText(gear, W * 0.17, H * 0.52);
    g.fillStyle = '#f8fafc';
    g.fillText(String(kmh), W * 0.79, H * 0.46);
    g.font = `${Math.round(H * 0.15)}px sans-serif`; g.fillStyle = '#94a3b8';
    g.fillText('km/h', W * 0.79, H * 0.84);
    if (!car.tcs) { g.fillStyle = '#f59e0b'; g.fillText('TC OFF', W * 0.17, H * 0.88); }
    if (!car.engineOn) { g.fillStyle = '#ef4444'; g.fillText('TẮT MÁY', W * 0.34, H * 0.88); }
    this.tex.needsUpdate = true;
  }
}
