// Tra nhanh "điểm này có nằm trên lòng đường không" từ đồ thị làn (assets/data/nt_lane_graph.json).
const C = 40;
const key = (x, z) => (Math.floor(x / C) + 4096) * 8192 + Math.floor(z / C) + 4096;

export function roadArea(data) {
  const grid = new Map();
  for (const s of data.segs) {
    const hw = s[3], f = s[9];
    for (let i = 0; i + 5 < f.length; i += 3) {
      const q = [f[i], f[i + 1], f[i + 3], f[i + 4], hw], m = hw + 2;
      for (let x = Math.floor((Math.min(q[0], q[2]) - m) / C); x <= Math.floor((Math.max(q[0], q[2]) + m) / C); x++) {
        for (let z = Math.floor((Math.min(q[1], q[3]) - m) / C); z <= Math.floor((Math.max(q[1], q[3]) + m) / C); z++) {
          const k = key(x * C + 1, z * C + 1);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(q);
        }
      }
    }
  }
  // > 0: nằm trong lòng đường, cách mép chừng đó mét; < 0: ngoài lòng đường (chỉ đúng trong khoảng 2 m)
  return (x, z) => {
    let best = -2;
    for (const [ax, az, bx, bz, hw] of grid.get(key(x, z)) || []) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.max(best, hw - Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  };
}
