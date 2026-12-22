// Cho node hiểu các tên gói trong importmap của game (three, rapier nằm ở vendor/).
const V = new URL('../vendor/', import.meta.url);
const MAP = { three: new URL('three.module.js', V).href, '@dimforge/rapier3d-compat': new URL('rapier.es.js', V).href };
export function resolve(spec, ctx, next) {
  spec = spec.split('?')[0];
  if (spec.startsWith('three/addons/')) return { url: new URL('addons/' + spec.slice(13), V).href, shortCircuit: true, format: 'module' };
  if (MAP[spec]) return { url: MAP[spec], shortCircuit: true, format: 'module' };
  return next(spec, ctx);
}
export async function load(url, ctx, next) {
  if (url.startsWith(V.href)) return next(url, { ...ctx, format: 'module' });
  if (url.endsWith('.js')) return next(url, { ...ctx, format: 'module' });
  return next(url, ctx);
}
