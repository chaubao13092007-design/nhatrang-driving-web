// SỰ NGHIỆP: bảng kết quả sau mỗi nhiệm vụ, khách taxi tới điểm ngẫu nhiên (chỉ đường theo phố thật), mua và nâng cấp xe bằng tiền
// kiếm được, đi tới đâu tô sáng bản đồ tới đó và có thưởng. Dữ liệu nằm trong localStorage của trình duyệt.
import { registerFeature } from '../core/features.js';

const KHOA = 'nt_kham_pha_v1';
export const GIA_XE = { vios: 0, gt_v8: 1500000, supercar_gt: 2500000 };
const NANG = { may: ['Máy', [200000, 400000, 800000]], lop: ['Lốp', [150000, 300000, 600000]], phanh: ['Phanh', [100000, 200000, 400000]] };
const HE_SO = (id) => (id === 'vios' ? 1 : 2);
const tien = (v) => `${Math.round(v).toLocaleString('vi-VN')} đ`;
const gio = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const doc = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const ghi = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* trình duyệt chặn lưu */ } };
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

// Điểm đến của khách (toạ độ thật); điểm nào gần đường nhất thì dừng ở mép đường đó
const NOI = [
  ['Tháp Trầm Hương', -29, 20], ['Quảng trường 2 Tháng 4', -24, 150], ['Ga Nha Trang', -1375, -908], ['Nhà thờ Núi', -955, -695], ['Chùa Long Sơn', -1775, -1180], ['Tháp Bà Po Nagar', -192, -2690],
  ['Chợ Đầm', -495, -1590], ['Công viên Phù Đổng', 230, 1270], ['Cầu Xóm Bóng', -152, -2500], ['Khu đô thị Hà Quang 2', -2540, -503], ['Cầu Trần Phú', 230, -2300], ['Quán Càng Ghẹ Rang Me', -49, -274], ['Quán Ốc Nướng 79', -55, -599], ['Quán Gió Biển', 141, -2015], ['Lẩu Cá Bớp Trần Phú', -22, -1523],
];
const MOC = [...NOI.slice(0, 11), ['Cầu vượt Ngọc Hội', -2829, -1500], ['Cầu Dứa', -3653, -1608], ['Cầu Phong Châu', -2376, 585], ['Cầu Hà Ra', -804, -2127]];

let C = null, xe0 = {}, the = null, bang = null, nl = null, kp = null, diem = null, t0 = 0, tLuu = 0, moiDi = [];
const sn = () => C.missions.career;
const soDu = () => Math.max(0, sn().earnings - (sn().spent || 0));
const thuong = (v, msg) => { sn().earnings += v; C.missions._saveCareer(); C.audio.playMissionChime?.(true); C.hud.showToast(msg, 3600); };

// ---------------------------------------------------------------- đường đi ngắn nhất trên lưới làn đường
function doThi() {
  if (nl) return nl; const sim = C.map.trafficNT?.sim; if (!sim) return null;
  const n = sim.nodes.length, ra = Array.from({ length: n }, () => []); for (const e of sim.edges) if (e) ra[e.from].push(e); return (nl = { sim, n, ra });
}
function gan(x, z) { let b = null, m = 1e9; for (const e of doThi().sim.edges) if (e) for (let i = 0; i < e.X.length; i++) { const j = Math.min(i + 1, e.X.length - 1), dx = e.X[j] - e.X[i], dz = e.Z[j] - e.Z[i], L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - e.X[i]) * dx + (z - e.Z[i]) * dz) / L)), px = e.X[i] + dx * t, pz = e.Z[i] + dz * t, d = (px - x) ** 2 + (pz - z) ** 2; if (d < m) { m = d; const l = Math.sqrt(L); b = { e, i, x: px, z: pz, hx: dx / l, hz: dz / l }; } } return b && { ...b, d: Math.sqrt(m) }; }
export function timDuong(A, B) { // A, B: kết quả của gan()
  const G = doThi(), D = new Float64Array(G.n).fill(1e12), truoc = new Array(G.n), heap = [[0, A.e.to]]; D[A.e.to] = 0; const daoA = G.sim.edges[A.e.id ^ 1]; if (daoA) { D[daoA.to] = 60; heap.push([60, daoA.to]); }
  const day = (q) => { let i = heap.push(q) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, lay = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
  const daoB = G.sim.edges[B.e.id ^ 1], dich = B.e.from, dich2 = daoB ? daoB.from : -1; let cuoi = -1;
  while (heap.length) { const [d, u] = lay(); if (d > D[u]) continue; if (u === dich || u === dich2) { cuoi = u; break; } for (const e of G.ra[u]) if (D[e.to] > d + e.L) { D[e.to] = d + e.L; truoc[e.to] = e; day([D[e.to], e.to]); } }
  if (cuoi < 0) return null; const canh = []; for (let u = cuoi; truoc[u]; u = truoc[u].from) { canh.push(truoc[u]); if (canh.length > 2000) return null; } canh.reverse();
  const P = [[A.x, A.z]]; for (const e of canh) for (let i = 0; i < e.X.length; i++) P.push([e.X[i], e.Z[i]]); P.push([B.x, B.z]); let dai = 0; for (let i = 1; i < P.length; i++) dai += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return { duong: P, dai };
}
const LOI = ['Đưa mình ra', 'Cho em tới', 'Bác tài chở tôi tới', 'Nhà mình 3 người, đi'];
function khachMoi() { // cuốc mới ngay từ chỗ xe đang đứng
  const p = C.car.carGroup.position; if (!doThi() || p.x < C.cityWestLimit) return null; let A = gan(p.x, p.z); if (!A || A.d > 90) return null;
  { const q = C.car.body.rotation(), yaw = 2 * Math.atan2(q.y, q.w), nguoc = doThi().sim.edges[A.e.id ^ 1]; if (nguoc && -Math.sin(yaw) * A.hx - Math.cos(yaw) * A.hz < 0) A = { ...A, e: nguoc }; } // đi theo chiều mũi xe đang hướng
  const ung = NOI.filter(([n, x, z]) => { const d = Math.hypot(x - p.x, z - p.z); return d > 450 && d < 3600 && !moiDi.includes(n); }); for (let k = 0; k < 6 && ung.length; k++) { const [ten, x, z] = ung.splice(Math.floor(Math.random() * ung.length), 1)[0], B = gan(x, z), r = B && timDuong(A, B); if (!r || r.dai < 500) continue; moiDi = [ten, ...moiDi].slice(0, 5); return { name: `Tới ${ten}`, khach: `${LOI[Math.floor(Math.random() * LOI.length)]} ${ten} nhé!`, reward: Math.round((40000 + r.dai * 38) / 1000) * 1000, waypoints: r.duong, dai: r.dai, han: 25 + r.dai / 8.2 }; }
  return null;
}

// ---------------------------------------------------------------- bảng kết quả
function hienKetQua(r) {
  the.innerHTML = ''; the.append(el('div', 'kq-ten', r.ten), el('div', 'kq-sao', [0, 1, 2].map((i) => `<i class="${i < r.sao ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.18}s">★</i>`).join('')), el('div', 'kq-loi', r.loi));
  const b = el('div', 'kq-dong'); for (const [k, v, c] of r.dong) b.append(el('span', '', k), el('b', c || '', v)); the.append(b, el('div', 'kq-tong', `<span>Nhận được</span><b>+${tien(r.tong)}</b>`), el('div', 'kq-du', `Đang có ${tien(soDu())}${goiY()}`));
  const n = el('div', 'kq-nut'), a = el('button', 'chinh', r.tiep), d = el('button', '', 'Lái tự do'); a.type = d.type = 'button'; a.tabIndex = d.tabIndex = -1; a.onclick = () => { dongThe(); r.choiTiep(); }; d.onclick = dongThe; n.append(a, d); the.append(n); the.hidden = false; the._tiep = a; clearTimeout(the._t); the._t = setTimeout(dongThe, 22000);
}
const dongThe = () => { the.hidden = true; clearTimeout(the._t); };
function goiY() { const l = Object.entries(GIA_XE).filter(([id]) => !sn().owned.includes(id)).sort((a, b) => a[1] - b[1])[0]; if (!l) return ''; const ten = { gt_v8: 'GT V8', supercar_gt: 'GT Flat-6' }[l[0]], c = l[1] - soDu(); return c > 0 ? ` · còn thiếu ${tien(c)} để mua ${ten}` : ` · đủ tiền mua ${ten} rồi (phím Tab)`; }

// ---------------------------------------------------------------- mua xe, nâng cấp
function apDung(car) { // chỉ nhân lại 4 con số của xe đang lái, bản gốc giữ nguyên
  const id = car.specId || 'vios', g = (xe0[id] ||= car.C), u = sn().nang?.[id] || {}, m = 1 + 0.07 * (u.may || 0), p = u.phanh || 0;
  car.C = m === 1 && !u.lop && !p ? g : { ...g, torqueCurve: g.torqueCurve.map(([r, t]) => [r, t * m]), clutchMaxTorque: g.clutchMaxTorque * m, grip: g.grip * (1 + 0.045 * (u.lop || 0)), brakeForce: g.brakeForce * (1 + 0.07 * p), ...(g.brakeHeatCap ? { brakeHeatCap: g.brakeHeatCap.map((v) => v * (1 + 0.25 * p)) } : null) };
}
function mua(gia, xong) { if (soDu() < gia) { C.hud.showToast(`Chưa đủ tiền: cần ${tien(gia)}, đang có ${tien(soDu())}`); return false; } sn().spent = (sn().spent || 0) + gia; xong(); C.missions._saveCareer(); C.audio.playMissionChime?.(true); return true; }
function nangCap(k) { const id = C.car.specId || 'vios', u = ((sn().nang ||= {})[id] ||= {}), b = u[k] || 0; if (b >= 3) return C.hud.showToast(`${NANG[k][0]} đã ở mức cao nhất`); const g = NANG[k][1][b] * HE_SO(id); if (mua(g, () => { u[k] = b + 1; })) { apDung(C.car); C.hud.showToast(`Đã nâng ${NANG[k][0].toLowerCase()} lên mức ${b + 1}`); } }
export const xeCuaToi = {
  co: (id) => !C || !!window.__golden || !sn().owned || sn().owned.includes(id), // __golden: bộ ảnh kiểm tra lái được mọi xe
  gia: (id) => tien(GIA_XE[id] || 0),
  mua: (id) => mua(GIA_XE[id], () => { sn().owned.push(id); C.hud.showToast('Xe đã là của bạn!'); }),
  soDu: () => tien(soDu()),
  muc: (k) => sn().nang?.[C.car.specId || 'vios']?.[k] || 0,
  giaNang: (k) => { const id = C.car.specId || 'vios', b = sn().nang?.[id]?.[k] || 0; return b >= 3 ? 'cao nhất' : tien(NANG[k][1][b] * HE_SO(id)); },
  nang: nangCap, NANG,
};

// ---------------------------------------------------------------- khám phá bản đồ
class Vung {
  constructor(id, ten, P, luu) { this.id = id; this.ten = ten; this.P = P; this.n = P.length / 2; this.o = new Map(); for (let i = 0; i < this.n; i++) { const k = Math.floor(P[i * 2] / 40) * 65536 + Math.floor(P[i * 2 + 1] / 40); (this.o.get(k) || this.o.set(k, []).get(k)).push(i); } this.co = new Uint8Array(this.n); this.dem = 0; if (luu && luu.n === this.n) { const s = atob(luu.b); for (let i = 0; i < this.n; i++) if (s.charCodeAt(i >> 3) >> (i & 7) & 1) { this.co[i] = 1; this.dem++; } } }
  di(x, z, r) { let m = 0; const a = Math.floor(x / 40), b = Math.floor(z / 40); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const k of this.o.get((a + i) * 65536 + b + j) || []) if (!this.co[k] && (this.P[k * 2] - x) ** 2 + (this.P[k * 2 + 1] - z) ** 2 < r * r) { this.co[k] = 1; this.dem++; m++; } return m; }
  luu() { const b = new Uint8Array((this.n + 7) >> 3); for (let i = 0; i < this.n; i++) if (this.co[i]) b[i >> 3] |= 1 << (i & 7); let s = ''; for (const c of b) s += String.fromCharCode(c); return { n: this.n, b: btoa(s) }; }
  get phan() { return this.n ? this.dem / this.n * 100 : 0; }
}
const rai = (duong, buoc = 20) => { const out = []; for (const [X, Z] of duong) { let du = 0; for (let i = 0; i < X.length - 1; i++) { const dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], L = Math.hypot(dx, dz); let s = du; for (; s < L; s += buoc) out.push(Math.round(X[i] + dx * s / L), Math.round(Z[i] + dz * s / L)); du = s - L; } } return Float32Array.from(out); };
function taoVung() {
  const luu = kp.v; if (!diem.nt) { const G = doThi(); if (G) { const l = []; for (let i = 0; i < G.sim.edges.length; i += 2) { const e = G.sim.edges[i] || G.sim.edges[i + 1]; if (e) l.push([e.X, e.Z]); } diem.nt = new Vung('nt', 'Nha Trang', rai(l), luu.nt); } }
  (C.map.mountains || []).forEach((m, i) => { const id = 'nui' + i; if (diem[id]) return; const S = m.f.S, X = [], Z = []; for (let k = 0; k < S.n; k += Math.max(1, Math.round(10 / S.ds))) { X.push(S.x[k] + m.off.x); Z.push(S.z[k] + m.off.z); } diem[id] = new Vung(id, i ? 'Đường lên Hòn Bà' : 'Đèo Khánh Lê', rai([[X, Z]], 50), luu[id]); });
  if (C.map.daLat && !diem.dl) { const R = C.map.daLat, l = Object.values(R.D.tim).map((q) => [q.map((a) => a[0] + R.off.x), q.map((a) => a[1] + R.off.z)]); diem.dl = new Vung('dl', 'Chợ đêm Đà Lạt', rai(l), luu.dl); }
}
function luuKp() { for (const v of Object.values(diem)) kp.v[v.id] = v.luu(); ghi(KHOA, kp); tLuu = 0; }

function veBang() {
  const v = diem.nt, c = bang.querySelector('canvas'), g = c.getContext('2d'), W = c.width, H = c.height, xs = [-4050, 700], zs = [-3500, 2850], k = Math.min(W / (xs[1] - xs[0]), H / (zs[1] - zs[0])), ox = (W - (xs[1] - xs[0]) * k) / 2, oz = (H - (zs[1] - zs[0]) * k) / 2, T = (x, z) => [ox + (x - xs[0]) * k, oz + (z - zs[0]) * k]; g.fillStyle = '#0a1322'; g.fillRect(0, 0, W, H);
  if (v) for (const co of [0, 1]) { g.fillStyle = co ? '#35d6f2' : '#2b3a52'; for (let i = 0; i < v.n; i++) if (v.co[i] === co) { const [x, y] = T(v.P[i * 2], v.P[i * 2 + 1]); g.fillRect(x - (co ? 1 : 0.6), y - (co ? 1 : 0.6), co ? 2 : 1.3, co ? 2 : 1.3); } }
  g.font = '600 11px system-ui,sans-serif'; g.textAlign = 'center'; for (const [n, x, z] of MOC) { const [a, b] = T(x, z), co = kp.moc.includes(n); g.fillStyle = co ? '#fbbf24' : '#64748b'; g.beginPath(); g.arc(a, b, co ? 4 : 3, 0, 7); g.fill(); if (co) { const nua = g.measureText(n).width / 2; g.fillStyle = 'rgba(10,19,34,.75)'; const m = Math.max(nua + 4, Math.min(W - nua - 4, a)); g.fillRect(m - nua - 2, b - 18, nua * 2 + 4, 13); g.fillStyle = '#fde68a'; g.fillText(n, m, b - 8); } }
  const p = C.car.carGroup.position; if (p.x > xs[0] && p.x < xs[1] && p.z > zs[0] && p.z < zs[1]) { const [a, b] = T(p.x, p.z); g.fillStyle = '#fff'; g.strokeStyle = '#ef4444'; g.lineWidth = 3; g.beginPath(); g.arc(a, b, 5, 0, 7); g.fill(); g.stroke(); }
  const s = sn(); bang.querySelector('.sn-so').innerHTML = [['Đang có', tien(soDu())], ['Đã kiếm', tien(s.earnings)], ['Số cuốc', s.trips], ['Bằng B2', s.b2Passed ? 'Đã đậu' : 'Chưa'], ['Kỷ lục đèo', s.bestTimeSec ? gio(s.bestTimeSec) : '--:--'], ['Địa danh', `${kp.moc.length}/${MOC.length}`]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  bang.querySelector('.sn-vung').innerHTML = Object.values(diem).map((q) => `<div><span>${q.ten}</span><i><u style="width:${q.phan.toFixed(1)}%"></u></i><b>${q.phan < 10 ? q.phan.toFixed(1).replace('.', ',') : Math.round(q.phan)}%</b></div>`).join('');
}
const CSS = `
#ket-qua{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:58;width:min(380px,92vw);padding:18px 20px;border-radius:14px;background:rgba(9,14,24,.93);border:1px solid rgba(148,163,184,.28);color:#e2e8f0;font:14px/1.45 system-ui,sans-serif;text-align:center;animation:kqvao .28s ease-out}
@keyframes kqvao{from{opacity:0;transform:translate(-50%,-44%)}}@keyframes kqsao{from{opacity:0;transform:scale(2.2)}}
#ket-qua[hidden],#su-nghiep[hidden]{display:none}.kq-ten{font-size:15px;font-weight:700}.kq-sao{font-size:42px;line-height:1.15;margin:2px 0}.kq-sao i{font-style:normal;color:#334155;margin:0 3px;display:inline-block}.kq-sao i.on{color:#fbbf24;animation:kqsao .32s both}
.kq-loi{color:#94a3b8;margin-bottom:12px}.kq-dong{display:grid;grid-template-columns:1fr auto;gap:5px 12px;text-align:left;border-top:1px solid rgba(148,163,184,.2);padding:10px 0}.kq-dong span{color:#94a3b8}.kq-dong b{text-align:right;font-weight:600}.kq-dong .tot{color:#4ade80}.kq-dong .xau{color:#f87171}
.kq-tong{display:flex;justify-content:space-between;align-items:baseline;border-top:1px solid rgba(148,163,184,.2);padding-top:10px}.kq-tong b{font-size:21px;color:#fbbf24}.kq-du{color:#94a3b8;font-size:12.5px;margin:4px 0 14px;text-align:left}
.kq-nut{display:flex;gap:8px}#ket-qua button,#su-nghiep button{flex:1;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,.3);background:#111a2b;color:inherit;font:600 14px system-ui,sans-serif;cursor:pointer}#ket-qua button.chinh{background:#0e7490;border-color:#22d3ee;color:#fff}
#su-nghiep{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:59;width:min(760px,95vw);max-height:92vh;overflow:auto;padding:16px 18px;border-radius:14px;background:rgba(9,14,24,.95);border:1px solid rgba(148,163,184,.28);color:#e2e8f0;font:14px/1.45 system-ui,sans-serif}
#su-nghiep h3{margin:0 0 12px;font-size:16px;display:flex;justify-content:space-between;align-items:center}#su-nghiep h3 button{flex:none;padding:4px 10px}.sn-khung{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:16px}@media(max-width:640px){.sn-khung{grid-template-columns:1fr}}#su-nghiep canvas{width:100%;border-radius:10px;display:block}
.sn-so{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;margin-bottom:14px}.sn-so span{display:block;color:#94a3b8;font-size:12px}.sn-so b{font-size:15px}.sn-vung div{display:grid;grid-template-columns:1fr 70px 44px;gap:8px;align-items:center;margin:7px 0}.sn-vung i{height:6px;border-radius:3px;background:#1e293b;overflow:hidden}.sn-vung u{display:block;height:100%;background:#35d6f2}.sn-vung b{text-align:right}.sn-chu{color:#94a3b8;font-size:12.5px;margin:12px 0 0}
body.cinema-mode #ket-qua,body.cinema-mode #su-nghiep{display:none!important}.career-pill{cursor:pointer}`;

registerFeature({
  id: 'career',
  order: 90, // trước garage (95): xe được khôi phục thì đã có sẵn mức nâng cấp
  init(ctx) {
    C = ctx; const s = sn(); s.nang ||= {}; s.spent ||= 0;
    if (!s.owned) { s.owned = ['vios']; let cu = null; try { cu = [localStorage.getItem('vios.car'), localStorage.getItem('gt.paint') && 'supercar_gt', localStorage.getItem('paint.gt_v8') && 'gt_v8']; } catch { cu = []; } for (const id of cu) if (GIA_XE[id] && !s.owned.includes(id)) s.owned.push(id); if (!s.earnings) s.earnings = 300000; } // ai từng lái xe nào trước khi có cửa hàng thì giữ xe đó
    kp = { moc: [], v: {}, thuong: 0, ...doc(KHOA, {}) }; diem = {};
    const st = el('style'); st.textContent = CSS; document.head.append(st);
    the = el('div'); the.id = 'ket-qua'; the.hidden = true; bang = el('div'); bang.id = 'su-nghiep'; bang.hidden = true;
    bang.innerHTML = '<h3>Sổ hành trình <button type="button" tabindex="-1">Đóng</button></h3><div class="sn-khung"><canvas width="560" height="750"></canvas><div><div class="sn-so"></div><div class="sn-vung"></div><p class="sn-chu">Đường nào đi qua rồi thì sáng lên. Cứ thêm 2% đường Nha Trang được 60.000 đ, tới một địa danh lần đầu được 50.000 đ. Phím 0 mở sổ, Tab mua và nâng cấp xe.</p></div></div>';
    for (const b of [the, bang]) { for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) b.addEventListener(ev, (e) => e.stopPropagation(), { passive: true }); document.body.append(b); }
    const mo = () => { bang.hidden = !bang.hidden; if (!bang.hidden) { taoVung(); veBang(); } }; bang.querySelector('button').onclick = mo; ctx.keymap.on('career', mo); ctx.missions.elCareer?.addEventListener('click', mo);
    addEventListener('keydown', (e) => { if (e.code === 'Escape') { bang.hidden = true; dongThe(); } else if (e.code === 'Enter' && !the.hidden) the._tiep.click(); });
    ctx.missions.taoCuoc = khachMoi; ctx.missions.khiXong = hienKetQua; ctx.missions.soDu = () => tien(soDu()); s && ctx.missions._saveCareer(); apDung(ctx.car);
    ctx.career = { soDu, vung: diem, get kp() { return kp; }, xe: xeCuaToi, hienKetQua, mo };
    addEventListener('pagehide', () => { if (tLuu > 0) luuKp(); });
  },
  onVehicleChange(car) { apDung(car); },
  update(dt, ctx) {
    t0 += dt; if (t0 < 0.2 || ctx.paused || ctx.player.active || ctx.freeze) return; const qua = t0; t0 = 0; if (kp._t === undefined || (kp._t += qua) > 3) { Object.defineProperty(kp, '_t', { value: 0, writable: true, enumerable: false }); taoVung(); }
    if (Math.abs(ctx.car.speedMS) < 1.5) { if (tLuu > 0 && (tLuu += qua) > 3) luuKp(); return; }
    const p = ctx.car.carGroup.position; let moi = 0; for (const v of Object.values(diem)) moi += v.di(p.x, p.z, v.id.startsWith('nui') ? 30 : 13); if (moi) tLuu = tLuu || 0.01;
    if (tLuu > 0 && (tLuu += qua) > 12) luuKp();
    const nt = diem.nt; if (nt && Math.floor(nt.phan / 2) > kp.thuong) { kp.thuong = Math.floor(nt.phan / 2); luuKp(); thuong(60000, `🗺️ Đã khám phá ${kp.thuong * 2}% đường Nha Trang · +60.000 đ`); }
    if (p.x > ctx.cityWestLimit) for (const [n, x, z] of MOC) if (!kp.moc.includes(n) && (x - p.x) ** 2 + (z - p.z) ** 2 < 75 * 75) { kp.moc.push(n); luuKp(); thuong(50000, `📍 Tới ${n} lần đầu · +50.000 đ`); }
  },
});
