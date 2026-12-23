// Nút "Card màn hình" (bảng Tiện ích): cho biết trình duyệt đang vẽ bằng card nào; nếu là card tích hợp thì đưa tới đúng trang cài đặt
// của Windows. Trang web không tự chọn card được: game đã xin powerPreference 'high-performance' (src/main.js) nhưng Chrome trên Windows
// bỏ qua, chỉ theo cài đặt Đồ họa của Windows cho chrome.exe. Cài một lần là nhớ mãi.
import { registerFeature } from '../core/features.js';

// 'roi' | 'tichhop' | 'mem' (vẽ bằng CPU) | '?'
export function loaiCard(ten) {
  if (/SwiftShader|Basic Render|llvmpipe|Software/i.test(ten)) return 'mem';
  if (/NVIDIA|GeForce|Quadro|\bRTX\b|\bGTX\b|Radeon(\(TM\))?\s+(RX|Pro W)|Arc(\(TM\))?\s+[AB]\d{3}/i.test(ten)) return 'roi';
  if (/Intel|Radeon(\(TM\))?\s+(\d{3}M|Graphics|Vega|R\d)|AMD.*Graphics/i.test(ten)) return 'tichhop';
  return '?';
}
export function tenGon(ten) { // "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x28E0) Direct3D11 …)" → "GeForce RTX 4060 Laptop GPU"
  const m = /^ANGLE \([^,]*,\s*(.+?)(?:\s*\(0x|\s+Direct3D|\s+OpenGL|,|\)$)/i.exec(ten);
  return (m ? m[1] : ten).replace(/^NVIDIA\s+/i, '').replace(/\((TM|R)\)/gi, '').replace(/\s+/g, ' ').trim();
}
const KHOA = 'vios.gpuNhac';
const nho = (v) => { try { if (v === undefined) return localStorage.getItem(KHOA); localStorage.setItem(KHOA, v); } catch { return null; } return null; };

registerFeature({
  id: 'gpu-card',
  order: 995,
  init(ctx) {
    const gl = ctx.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), day = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), loai = loaiCard(day), ten = tenGon(day);
    const win = /Windows/i.test(navigator.userAgent), edge = /Edg\//.test(navigator.userAgent), td = edge ? 'Edge' : 'Chrome', lenh = edge ? 'edge://restart' : 'chrome://restart';
    ctx.gpu = { ten, loai };
    const nut = document.getElementById('btn-gpu'); if (!nut) return;
    nut.textContent = loai === 'roi' ? '🖥️ Card: đang dùng card rời ✓' : loai === '?' ? '🖥️ Card màn hình' : '⚠️ Bật card rời cho game';
    nut.title = `Đang vẽ bằng: ${ten}`; nut.classList.toggle('active', loai === 'roi');

    let hop = null;
    const dong = () => { hop?.remove(); hop = null; };
    const mo = () => {
      if (hop) return dong();
      document.getElementById('quick-drawer')?.classList.add('hidden');
      hop = document.createElement('div'); hop.id = 'gpu-hop'; hop.setAttribute('role', 'dialog'); hop.setAttribute('aria-label', 'Card màn hình');
      const dau = { roi: 'Game đang chạy bằng card rời', tichhop: 'Game đang chạy bằng card tích hợp (yếu)', mem: 'Game đang vẽ bằng CPU, rất chậm', '?': 'Card màn hình đang dùng' }[loai];
      hop.innerHTML = `<div class="gpu-the ${loai}"><button class="gpu-x" aria-label="Đóng">✕</button><h3>${dau}</h3><p class="gpu-ten"></p>${loai === 'roi' ? '<p>Không cần chỉnh gì thêm.</p>' : win ? `
        <div class="b1"><p>Chỉ làm một lần, Windows sẽ nhớ mãi. Không phải tải gì cả.</p><button class="to" data-v="bat">Bật card rời</button><small>${td} hỏi thì cho phép mở Cài đặt.</small></div>
        <div class="b2" hidden><p>1. Trong cửa sổ Windows vừa mở: chọn <b>${edge ? 'Microsoft Edge' : 'Google Chrome'}</b>, <b>Tùy chọn</b>, <b>Hiệu suất cao</b>, rồi lưu.<small>Không thấy trong danh sách thì bấm "Thêm ứng dụng", chọn ${edge ? 'msedge.exe' : 'chrome.exe'}.</small></p>
        <p>2. Quay lại đây, bấm <b>Ctrl L</b>, <b>Ctrl V</b>, <b>Enter</b>.<small class="chep"></small></p><button class="phu" data-v="lai">Cửa sổ Windows chưa hiện? Mở lại</button></div>` : '<p>Nếu máy có card rời, hãy đặt trình duyệt dùng card hiệu suất cao trong phần cài đặt của hệ điều hành rồi mở lại trình duyệt.</p>'}</div>`;
      hop.querySelector('.gpu-ten').textContent = ten; // tên card là chữ do máy trả về: không ghép vào HTML
      hop.addEventListener('click', (ev) => {
        if (ev.target === hop || ev.target.closest('.gpu-x')) return dong();
        const v = ev.target.dataset?.v; if (v !== 'bat' && v !== 'lai') return;
        const ghi = hop.querySelector('.chep'), xong = (ok) => { ghi.textContent = ok ? `Lệnh ${lenh} đã được chép sẵn: ${td} khởi động lại và tự mở lại các tab.` : `Không chép được, hãy gõ tay ${lenh} vào thanh địa chỉ rồi Enter.`; };
        hop.querySelector('.b1').hidden = true; hop.querySelector('.b2').hidden = false;
        // chép trước, mở cài đặt sau: cửa sổ Windows hiện lên thì trang mất tiêu điểm, không chép được nữa
        const mo2 = () => { window.location.href = 'ms-settings:display-advancedgraphics'; };
        (navigator.clipboard?.writeText(lenh) || Promise.reject()).then(() => xong(true), () => xong(false)).then(mo2);
      });
      document.body.append(hop);
    };
    nut.addEventListener('click', mo);
    window.addEventListener('keydown', (ev) => { if (hop && ev.key === 'Escape') { ev.stopImmediatePropagation(); dong(); } }, true);

    // lần đầu thấy chạy card yếu thì nhắc; đổi xong thì báo lại một lần
    const cu = nho(), bao = (t, ms) => setTimeout(() => ctx.hud?.showToast(t, ms), 7000); // chờ lời chào lúc vào game tắt đã
    if (loai === 'roi') { if (cu === 'yeu') { bao(`Đã chuyển sang card rời: ${ten}`, 5000); nho('ok'); } }
    else if (win && loai !== '?' && cu !== 'yeu') { nho('yeu'); bao('Game đang chạy card yếu. Mở Tiện ích, bấm "Bật card rời cho game" để mượt hơn', 9000); }
  },
});
