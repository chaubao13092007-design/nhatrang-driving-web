// Mạng rớt giữa chừng thì tự tải lại (tối đa 4 lần) thay vì dừng ở màn hình nạp. Phải được import trước các tệp nạp mô hình.
const raw = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const method = (init?.method || input?.method || 'GET').toUpperCase();
  for (let i = 0; ; i++) {
    try { return await raw(input, init); } catch (e) {
      if (method !== 'GET' || i >= 3 || init?.signal?.aborted) throw e;
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
};
// Lưu tệp game trên máy (sw.js), chỉ trên trang web thật; chạy thử ở máy mình thì không để khỏi thấy bản cũ.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
