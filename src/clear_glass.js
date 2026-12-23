import * as THREE from 'three';

// Kính trong: KHÔNG có phần tán xạ trắng (mặt kính không tự sáng như màng sữa), chỉ hơi sẫm + phản chiếu đủ cường độ.
// blendSrcAlpha 0: giữ nguyên kênh alpha của cảnh (TAA và phản chiếu đường ướt dùng kênh này).
export const CLEAR_GLASS = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// Ngồi trong xe nhìn ra: mặt trong của kính phản chiếu khoang lái tối chứ không phải bầu trời → gần như không thấy phản chiếu.
export const glassInside = { value: 1 };
export function dimInside(m) {
  const old = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    old?.call(m, sh, r);
    sh.uniforms.uGlassIn = glassInside;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlassIn;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= uGlassIn;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => (key ? key() : '') + '|kinhtrong';
  return m;
}
