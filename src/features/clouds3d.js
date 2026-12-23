// Mây khối 3D, chỉ bật ở chế độ Siêu thực (xem volumetric_clouds.js). Chế độ khác giữ mây 2D và không tốn gì.
import { registerFeature } from '../core/features.js';
import { VolumetricClouds } from '../volumetric_clouds.js';

let clouds = null, on = false;

function stop(ctx) {
  if (!clouds) return;
  clouds.dispose();
  clouds = null;
  const flat = ctx.map.skyLayers?.clouds;
  if (flat) flat.visible = true;
}

registerFeature({
  id: 'clouds3d',
  order: 75, // trước car-probe (80) để ảnh phản chiếu xe thấy mây mới
  onPresetChange(name, ctx) {
    on = name === 'SieuThuc' || name === 'Cao';
    if (!on) stop(ctx);
  },
  update(dt, ctx) {
    const { map } = ctx;
    const sky = map.skyLayers;
    if (!on || !sky) return;
    clouds ||= new VolumetricClouds(ctx.renderer, ctx.scene);
    const shown = clouds.update(dt, {
      sky: sky.cloudMat.uniforms,
      camPos: ctx.camera.position,
      domePos: sky.clouds.position,
      fogColor: ctx.scene.fog.color,
      weather: ctx.weather,
      night: !!map._isNight,
      paused: ctx.paused,
    });
    sky.clouds.visible = !shown;
  },
  dispose: stop,
});
