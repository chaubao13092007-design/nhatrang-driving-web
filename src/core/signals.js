// Đèn tín hiệu: mỗi ngã tư chạy 2 pha lệch giờ nhau. Dùng chung cho đèn vẽ trong phố, xe AI và người đi bộ.
export const CYCLE = 46;
const G0 = 21, G1 = 16, Y = 3; // giây: xanh trục chính, xanh trục phụ, vàng; còn lại đỏ toàn bộ 1,5 s giữa hai pha
const START1 = G0 + Y + 1.5;

// → { c: 'g' | 'y' | 'r', left: giây còn lại của màu này }
const _s = { c: 'r', left: 0 };
export function signalState(time, group, offset) {
  const t = (((time + offset * 2) % CYCLE) + CYCLE) % CYCLE, a = group ? START1 : 0, g = group ? G1 : G0;
  const q = (t - a + CYCLE) % CYCLE;
  if (q < g) { _s.c = 'g'; _s.left = g - q; } else if (q < g + Y) { _s.c = 'y'; _s.left = g + Y - q; } else { _s.c = 'r'; _s.left = CYCLE - q; }
  return _s;
}
