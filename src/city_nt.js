import { buildSignalLights } from './signal_lights.js';
import { makeRoadDecals } from './road_decals.js';
import { makeTrafficSignKit, buildTrafficSigns, makeDirSignKit, buildDirSigns } from './traffic_signs.js';
import { TROI_GLSL } from './bau_troi.js';
import { xoayRaPho, lapTuong, timDuong } from './mat_pho.js';
import { HOUSE_GLSL_PARS, genHouseArraysDetailed, HouseFronts } from './house_facades.js';
import * as THREE from 'three';
import { fadeOutsideGrid } from './light_grid_2d.js';
import { writeReflectivity } from './ssr_pass.js';
import { addTrimeshCollider } from './world_cities.js';
import { createWaterShaderMaterial } from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetUrl } from './core/asset_versions.js';
import { makeTreeKit, buildStreetTrees, buildCoconutPalms, updateTreeLOD } from './trees_nt.js';

// [MỚI khuôn thành phố] Nha Trang dựng 1:1 từ OpenStreetMap (© OpenStreetMap contributors, ODbL).
// Dữ liệu sinh offline bằng tools/city/build_city.py:
//   assets/models/nt_city_<ix>_<iz>.glb : mỗi ô 500 m gồm NT_Road (nhựa + vạch sơn), NT_Ground (vỉa hè, bó vỉa, cỏ, cát, kè,
//                                          cầu), NT_Bld (nhà thật OSM), NT_Gen (nhà ống phát sinh, sẽ thay dần)
//   assets/models/nt_city_water.glb      : mặt biển + sông hồ
//   assets/data/nt_city.json             : cây, đèn, đèn tín hiệu, mốc công trình, tên đường, điểm xuất phát
// Toạ độ: 1 đơn vị = 1 m, +X đông, +Z nam; gốc = tâm Tháp Trầm Hương.
const UV_SCALE = 0.42; // một ô ảnh nhựa = 2,4 m → hạt đá 1–2 cm như thật (trước 8,3 m: hạt to 8 cm)
// [HIỆU NĂNG] lớp 1: vật chỉ camera chính thấy — gương (lớp 0) bỏ qua, lượt vẽ bóng (lớp 0) cũng bỏ qua
export const LAYER_MAIN_ONLY = 1; // texture nhựa lặp ~8,3 m (khớp đường spline cũ)

// [MỚI chân thật] Mặt đường khô hắt đèn pha NGƯỢC về phía người lái (hạt đá nhám) — tán xạ Lambert ở góc là là
// tối hơn thực tế ~20 lần. Cộng thêm L = E_đứng · R_L, R_L đo ngoài đời: nhựa khô ~0,02 cd/m²/lx, vạch sơn ~0,12, ướt thì mất gần hết.
// Chỉ áp cho SpotLight (đèn pha), đèn đường/nắng không đổi. `rl` là biểu thức GLSL.
export function addHeadlightRetro(sh, rl) {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const at = chunk.indexOf('getSpotLightInfo(');
  const re = chunk.indexOf('RE_Direct( directLight', at);
  if (at < 0 || re < 0) { console.warn('[city_nt] không gắn được phản quang đèn pha'); return; }
  const patched = chunk.slice(0, re) + `reflectedLight.directDiffuse += directLight.color * (${rl});\n\t\t` + chunk.slice(re);
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', () => patched);
}

// Tấm vát bê tông áp vào mặt bó vỉa: dốc từ mặt vỉa 15 cm xuống lòng đường trong 0,5 m, rộng 1,8 m, hai cánh xiên.
// Dùng vật liệu NT_Ground (màu đá bó vỉa) nên khớp vỉa hè. [x, z, yaw], +Z cục bộ quay ra lòng đường.
function buildCurbRamps(list) {
  const pos = [], col = [], c = new THREE.Color(0xc9c6be), W = 0.9, F = 0.35, D = 0.5, TOP = 0.153;
  // đỉnh: a b = mép trên, c d = chân dốc, e f = chân cánh xiên sát bó vỉa
  const V = { a: [-W, TOP, 0.004], b: [W, TOP, 0.004], c: [W, 0.006, D], d: [-W, 0.006, D], e: [-W - F, 0.004, 0.004], f: [W + F, 0.004, 0.004], g: [-W, TOP, -0.04], h: [W, TOP, -0.04] };
  for (const [x, z, yaw] of list) {
    const s = Math.sin(yaw), k = Math.cos(yaw);
    for (const t of ['adc', 'acb', 'aed', 'bcf', 'gab', 'gbh']) for (const n of t) {
      const [lx, y, lz] = V[n];
      pos.push(x + lx * k + lz * s, y, z - lx * s + lz * k);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Nhựa đường + vạch sơn trong CÙNG một lưới: vạch được cắt sẵn khỏi mặt nhựa (không chồng hình → không nhấp nháy).
// Làm dịu độ rỗ hạt cao, thêm vệt mòn bánh xe & sắc độ nhựa đường thật tự nhiên.
function makeRoadMaterial(asphaltMat) {
  const m = asphaltMat.clone();
  m.vertexColors = true;
  m.flatShading = true;
  if (m.normalScale) m.normalScale = new THREE.Vector2(0.45, 0.45);
  const roadUniforms = {
    uNight: { value: 0.0 },
    uSunset: { value: 0.0 },
    uWet: { value: 0.72 },
    uRain: { value: 0.0 },
    uTime: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.85, 0.35, 0.3) },
    uSunCol: { value: new THREE.Color(0xfff6e0) },
    uSunMul: { value: 1.0 }, // phần nắng lọt qua mây (weather.js)
    uReflMap: { value: null },
    uHasRefl: { value: 0.0 },
    uReflScreen: { value: new THREE.Vector2(1280, 720) },
  };
  m.userData.roadUniforms = roadUniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, roadUniforms);
    // Fresnel của nước: nhìn là là thì như gương, nhìn thẳng xuống gần như không thấy
    writeReflectivity(sh, '(0.02 + 0.98 * pow(1.0 - max(_rdView.y, 0.0), 5.0)) * (_rdPuddle * 0.96 + _rdDamp * mix(0.42, 0.70, uRain)) * _rdWetEff * (1.0 - 0.35 * _rdPaint)');
    addHeadlightRetro(sh, 'mix(0.020, 0.120, _rdPaint) * (1.0 - 0.85 * _rdPuddle * _rdWetEff) * (1.0 - 0.45 * _rdDamp * _rdWetEff)');
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRdWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRdWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vec2 ntUv = (modelMatrix * vec4(position, 1.0)).xz * ${UV_SCALE.toFixed(3)};
        #ifdef USE_MAP
          vMapUv = ntUv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = ntUv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = ntUv;
        #endif`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight;
        uniform float uSunset;
        uniform float uWet;
        uniform float uRain;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform float uSunMul;
        uniform sampler2D uReflMap;
        uniform float uHasRefl;
        uniform vec2 uReflScreen;
        varying vec3 vRdWPos;
        float rdHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float rdNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rdHash(i), rdHash(i + vec2(1.0, 0.0)), u.x),
            mix(rdHash(i + vec2(0.0, 1.0)), rdHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `float _rdAggregate = 0.5;
        float _rdTrack = 0.5;
        float _rdPaint = 0.0;
        float _rdDamp = 0.0;
        float _rdPuddle = 0.0;
        float _rdWetEff = 0.0;
        #if defined( USE_COLOR_ALPHA )
          // Nhựa đường xám ven biển chân thực: vệt mòn bóng bánh xe + hạt đá mịn + vũng nước ẩm + vạch sơn sắc nét
          float _rdDist = length(vRdWPos - cameraPosition);
          float _rdFade = 1.0 - smoothstep(18.0, 120.0, _rdDist);
          float _rdNear = 1.0 - smoothstep(10.0, 50.0, _rdDist);
          float _rdMacro = (rdNoise(vRdWPos.xz * 0.055) - 0.5) * 0.10;
          _rdTrack = smoothstep(0.32, 0.72, rdNoise(vRdWPos.xz * 0.18));
          _rdAggregate = rdNoise(vRdWPos.xz * 1.95);
          float _rdFine = (rdNoise(vRdWPos.xz * 6.5) - 0.5) * 0.04 * _rdNear;
          float _rdMicro = (_rdAggregate - 0.5) * 0.045 * _rdFade + _rdFine;
          // Phong hoá mặt đường thực tế (ETS2/BeamNG): mảng loang tối & vệt mòn (vết nứt, miếng vá: road_decals.js)
          float _tarPatch = smoothstep(0.67, 0.74, rdNoise(vRdWPos.xz * 0.085 + 4.2)) * smoothstep(0.52, 0.70, rdNoise(vRdWPos.xz * 0.23 - 2.1));
          float _trackDark = mix(1.03, 0.87, _rdTrack) * (1.0 - _tarPatch * 0.16);
          #ifdef USE_MAP
            // trộn lần lấy mẫu thứ hai xoay lệch: không lộ ô ảnh lặp
            float _tl = smoothstep(0.35, 0.65, rdNoise(vRdWPos.xz * 0.21 + 9.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.83 + 0.37).rgb, _tl);
          #endif
          vec3 _asph = mix(diffuseColor.rgb, vec3(0.145, 0.147, 0.150), 0.58) * _trackDark * (1.0 + _rdMacro + _rdMicro);
          _rdPaint = vColor.a;
          float _pFade = 1.0 - smoothstep(115.0, 250.0, _rdDist);
          float _pBase = rdNoise(vRdWPos.xz * 0.052 + vec2(1.4, -0.8)) * 0.62 + rdNoise(vRdWPos.xz * 0.16 + vec2(3.1, -1.7)) * 0.28 + rdNoise(vRdWPos.xz * 0.44) * 0.10;
          _rdDamp = smoothstep(0.28, 0.62, _pBase) * _pFade;
          _rdDamp = max(_rdDamp, smoothstep(0.10, 0.45, uRain) * _pFade); // đang mưa thì cả mặt đường ướt, không phải từng mảng
          _rdPuddle = smoothstep(0.47, 0.66, _pBase) * _pFade * (1.0 - _rdPaint * 0.55);
          _rdWetEff = uWet * mix(0.28, 1.0, max(uNight, max(uSunset * 0.92, uRain)));
          float _wetDark = mix(1.0, 0.54, _rdDamp * _rdWetEff);
          _wetDark = mix(_wetDark, 0.36, _rdPuddle * _rdWetEff);
          _asph *= _wetDark;
          diffuseColor.rgb = mix(_asph, vColor.rgb * mix(0.96, 0.86, _rdPuddle * _rdWetEff), vColor.a);
        #elif defined( USE_COLOR )
          diffuseColor.rgb *= vColor;
        #endif`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        vec3 _rdGeoNormal = normal;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float _pFlat = clamp((_rdDamp * 0.80 + _rdPuddle * 0.92) * _rdWetEff, 0.0, 0.95);
        #ifdef USE_NORMALMAP
          normal = normalize(mix(normal, _rdGeoNormal, _pFlat));
        #endif
        vec2 _rpOff = vec2(0.0);
        if (uRain > 0.05 && _rdPuddle > 0.05 && _rdWetEff > 0.1) {
          vec2 _rpUv = vRdWPos.xz * 1.4;
          vec2 _rpCell1 = floor(_rpUv);
          vec2 _rpF1 = fract(_rpUv) - 0.5;
          float _rpT1 = fract(uTime * 1.3 + rdHash(_rpCell1));
          float _rpD1 = length(_rpF1);
          float _rpRing1 = sin((_rpD1 - _rpT1 * 0.48) * 58.0) * smoothstep(0.08, 0.0, abs(_rpD1 - _rpT1 * 0.48)) * (1.0 - _rpT1);
          vec2 _rpUv2 = vRdWPos.xz * 1.4 + vec2(0.53, 0.37);
          vec2 _rpCell2 = floor(_rpUv2);
          vec2 _rpF2 = fract(_rpUv2) - 0.5;
          float _rpT2 = fract(uTime * 1.3 + 0.47 + rdHash(_rpCell2 + 11.7));
          float _rpD2 = length(_rpF2);
          float _rpRing2 = sin((_rpD2 - _rpT2 * 0.48) * 58.0) * smoothstep(0.08, 0.0, abs(_rpD2 - _rpT2 * 0.48)) * (1.0 - _rpT2);
          _rpOff = ((_rpF1 / max(_rpD1, 0.02)) * _rpRing1 + (_rpF2 / max(_rpD2, 0.02)) * _rpRing2) * 0.065 * uRain * _rdPuddle * _rdWetEff;
          // Sửa P0: chuyển nhiễu normal gợn mưa từ world-space sang view-space (viewMatrix) cho khớp chuẩn Three.js!
          vec3 _rpView = (viewMatrix * vec4(_rpOff.x, 0.0, _rpOff.y, 0.0)).xyz;
          normal = normalize(normal + _rpView);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _asphRough = mix(mix(0.86, 0.58, _rdTrack), 0.84, _rdAggregate * 0.38);
        _asphRough = mix(_asphRough, 0.20, _rdDamp * _rdWetEff);
        _asphRough = mix(_asphRough, 0.05, _rdPuddle * _rdWetEff);
        roughnessFactor = mix(_asphRough, mix(0.54, 0.16, _rdPuddle * _rdWetEff), _rdPaint);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        vec3 _rdView = normalize(cameraPosition - vRdWPos);
        float _rdFres = pow(1.0 - max(_rdView.y, 0.0), 2.8);
        metalnessFactor = mix(metalnessFactor, clamp(0.18 + 0.42 * _rdFres, 0.0, 0.56), _rdPuddle * _rdWetEff * (1.0 - _rdPaint * 0.55) * (1.0 - 0.8 * uSsrMask[0]));`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (_rdWetEff > 0.01 && (_rdPuddle + _rdDamp) > 0.01) {
          vec3 _pN = normalize(vec3((rdNoise(vRdWPos.xz * 2.0) - 0.5) * 0.018, 1.0, (rdNoise(vRdWPos.xz * 2.0 + 7.3) - 0.5) * 0.018));
          vec3 _rdSun = normalize(uSunDir);
          vec3 _rdH = normalize(_rdSun + _rdView);
          float _sunSpec = pow(max(dot(_pN, _rdH), 0.0), mix(28.0, 88.0, _rdPuddle));
          vec3 _sunRefl = uSunCol * uSunMul * uSunMul * _sunSpec * (_rdPuddle * 0.72 + _rdDamp * 0.16) * _rdWetEff * (1.0 - uNight) * (0.20 + 0.95 * uSunset);
          // Phản chiếu bầu trời hoàng hôn ấm / trời xanh nhạt trên mặt vũng nước (không phụ thuộc hướng nhìn)
          vec3 _skyMirrorCol = mix(vec3(0.46, 0.62, 0.82), vec3(0.96, 0.64, 0.38), uSunset);
          _skyMirrorCol = mix(vec3(0.50, 0.54, 0.59), _skyMirrorCol, uSunMul); // trời xám thì vũng nước phản chiếu xám
          vec3 _skyMirror = _skyMirrorCol * (0.14 + 0.68 * _rdFres) * _rdPuddle * _rdWetEff * (1.0 - uNight) * mix(0.14, 0.52, uSunset);
          // Phản chiếu dải đèn đường vàng ấm & biển hiệu cửa hàng xanh ngọc/đỏ ven biển ban đêm
          float _lampGrid = 0.5 + 0.5 * sin(vRdWPos.z * 0.21 + sin(vRdWPos.x * 0.12) * 1.1);
          float _lampBands = smoothstep(0.32, 0.94, _lampGrid);
          float _streak = 0.58 + 0.42 * rdNoise(vec2(vRdWPos.x * 0.48, vRdWPos.z * 0.085));
          float _shopHue = rdNoise(vec2(vRdWPos.x * 0.06, vRdWPos.z * 0.06));
          float _inUrban = smoothstep(-520.0, -300.0, vRdWPos.x) * smoothstep(105.0, 15.0, vRdWPos.x);
          vec3 _coolSign = mix(vec3(0.28, 0.78, 1.0), vec3(1.0, 0.44, 0.36), smoothstep(0.55, 0.82, _shopHue));
          vec3 _neonCol = mix(vec3(1.0, 0.68, 0.28), _coolSign, _inUrban * smoothstep(0.38, 0.72, _shopHue) * 0.58);
          vec3 _nightSkyRefl = vec3(0.05, 0.10, 0.18) * (0.3 + 0.7 * _rdFres) * _rdPuddle * _rdWetEff * uNight;
          float _pSharp = pow(_lampBands, 2.2) * _rdPuddle;
          vec3 _nightRefl = _neonCol * _pSharp * _streak * (0.32 + 0.90 * _rdFres) * _rdWetEff * uNight;
          vec3 _dayAdd = (_sunRefl * 0.44 + _skyMirror * 0.28) * (1.0 - _rdPaint);
          vec3 _nightAdd = (_nightSkyRefl * 0.36 + _nightRefl * 0.10) * (1.0 - _rdPaint);
          // Phản chiếu gương mặt phẳng thực tế (Planar Mirror 1/3 res) có 5-tap puddle blur & gợn mưa!
          vec3 _planarAdd = vec3(0.0);
          if (uHasRefl > 0.01 && _rdPuddle > 0.02) {
            vec2 _rUv = vec2(gl_FragCoord.x / max(uReflScreen.x, 1.0), 1.0 - gl_FragCoord.y / max(uReflScreen.y, 1.0));
            _rUv += _pN.xz * 0.09 + _rpOff * 0.18;
            vec2 _rStep = vec2(2.2) / max(uReflScreen, vec2(1.0));
            vec3 _rCol = texture2D(uReflMap, clamp(_rUv, 0.004, 0.996)).rgb * 0.40;
            _rCol += texture2D(uReflMap, clamp(_rUv + vec2(_rStep.x, 0.0), 0.004, 0.996)).rgb * 0.15;
            _rCol += texture2D(uReflMap, clamp(_rUv - vec2(_rStep.x, 0.0), 0.004, 0.996)).rgb * 0.15;
            _rCol += texture2D(uReflMap, clamp(_rUv + vec2(0.0, _rStep.y), 0.004, 0.996)).rgb * 0.15;
            _rCol += texture2D(uReflMap, clamp(_rUv - vec2(0.0, _rStep.y), 0.004, 0.996)).rgb * 0.15;
            float _rW = clamp(0.18 + 0.78 * _rdFres, 0.0, 0.92) * (_rdPuddle * 0.85 + _rdDamp * 0.14) * _rdWetEff * (1.0 - _rdPaint) * uHasRefl * mix(0.38, 0.86, uNight);
            _planarAdd = min(_rCol * _rW, vec3(1.05));
          }
          // đã có phản chiếu thật (ssr_pass.js) thì bỏ các vệt đèn/bầu trời giả
          totalEmissiveRadiance += _planarAdd + min(_dayAdd, vec3(0.15)) * (1.0 - 0.6 * uSsrMask[0]) + min(_nightAdd, vec3(0.065)) * (1.0 - uSsrMask[0]);
        }`
      );
  };
  m.customProgramCacheKey = () => 'ntRoad14';
  return m;
}

// Vật liệu vỉa hè / quảng trường / bó vỉa / công viên / bãi cát (0 draw call thêm, 0 VRAM thêm):
// - Vỉa hè & quảng trường: ron gạch terrazzo 0,45 m × 0,45 m + chênh sáng từng viên + vệt ố mép bó vỉa
// - Thành đứng bó vỉa: vệt bẩn sát lòng đường + khe nối bê tông 1 m
// - Cỏ công viên & cát biển: gợn sắc độ tự nhiên thay mảng màu phẳng
const groundWet = { value: 0 }; // độ ướt vỉa hè, quảng trường (setWetness)
function makeGroundMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  m.name = 'NT_Ground';
  m.onBeforeCompile = (sh) => {
    addHeadlightRetro(sh, '0.020');
    sh.uniforms.uGrWet = groundWet;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrWPos;\nvarying vec3 vGrRPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvec4 _gw = modelMatrix * vec4(transformed, 1.0);\nvGrWPos = _gw.xyz;\nvGrRPos = _gw.xyz - cameraPosition;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGrWet;
        varying vec3 vGrWPos;
        varying vec3 vGrRPos;
        float grHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        // Nhiễu mượt nội suy bilinear (hết sạch ô vuông checkerboard trên cỏ & bãi cát!)
        float grNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(grHash(i), grHash(i + vec2(1.0, 0.0)), u.x),
            mix(grHash(i + vec2(0.0, 1.0)), grHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 _gCr = cross(dFdx(vGrRPos), dFdy(vGrRPos));
        vec3 _gN = dot(_gCr, _gCr) > 1e-10 ? normalize(_gCr) : vec3(0.0, 1.0, 0.0);
        float _gDist = length(vGrRPos);
        float _gFade = 1.0 - smoothstep(32.0, 150.0, _gDist);
        vec3 _gc = diffuseColor.rgb;
        float _gMax = max(_gc.r, max(_gc.g, _gc.b));
        float _gMin = min(_gc.r, min(_gc.g, _gc.b));
        float _gSat = (_gMax - _gMin) / max(_gMax, 0.001);
        float _gLum = dot(_gc, vec3(0.2126, 0.7152, 0.0722));
        float _wetSand = 0.0;
        float _tileGloss = 0.0;
        float _chamf = 0.0; // phần vát cạnh trên bó vỉa
        bool _isGrassCol = (_gc.g > _gc.r * 1.05 && _gc.g > _gc.b * 1.05);
        float _zcS = clamp(vGrWPos.z, -2100.0, 1800.0);
        float _waveCoastS = sin(_zcS * 0.022) * 3.8 + cos(_zcS * 0.058) * 1.9;
        float _coastXS = 66.0 + _zcS * 0.138 + max(0.0, _zcS - 220.0) * 0.145 + max(0.0, -450.0 - _zcS) * 0.04 + _waveCoastS;
        bool _isBeachSand = !_isGrassCol && (_gc.r > _gc.b * 1.24) && (_gLum > 0.26) && ((_gSat >= 0.38) || (vGrWPos.x > _coastXS - 38.0 && vGrWPos.y < 0.08));
        if (abs(_gN.y) > 0.65) {
          if (_isBeachSand) {
            // Bãi cát biển thật + dải cát ướt bóng sẫm uốn lượn tự nhiên khớp sát mép sóng Nha Trang!
            float _s1 = grNoise(vGrWPos.xz * 0.08);
            float _s2 = grNoise(vGrWPos.xz * 0.55);
            float _s3 = grNoise(vGrWPos.xz * 2.40);
            float _toSea = _coastXS - vGrWPos.x;
            _wetSand = smoothstep(16.0, -2.5, _toSea) * step(-2100.0, vGrWPos.z) * step(vGrWPos.z, 1850.0);
            vec3 _sandWarm = vec3(1.00, 0.90, 0.73) * (0.90 + 0.13 * _s1 + 0.06 * _s2 + 0.05 * (_s3 - 0.5) * _gFade);
            vec3 _sandWet = _sandWarm * vec3(0.52, 0.47, 0.40);
            diffuseColor.rgb *= mix(_sandWarm, _sandWet, _wetSand);
          } else if (_gSat < 0.39 && _gLum > 0.22 && !_isGrassCol) {
            // Toàn bộ vỉa hè & quảng trường được đưa về đá granite xám sáng ven biển 0,40 m + ron vát cạnh sắc nét!
            if (_gSat > 0.24) {
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(_gLum * 1.04), 0.56);
            }
            vec2 _tu = vGrWPos.xz / 0.40;
            vec2 _tf = fract(_tu);
            float _grout = max(step(_tf.x, 0.048), step(_tf.y, 0.048));
            float _edgeDist = min(min(_tf.x, 1.0 - _tf.x), min(_tf.y, 1.0 - _tf.y));
            float _bevel = smoothstep(0.048, 0.11, _edgeDist);
            float _tId = grHash(floor(_tu));
            float _speck = (grNoise(vGrWPos.xz * 8.0) - 0.5) * 0.08 + (grNoise(vGrWPos.xz * 21.0) - 0.5) * 0.055;
            float _macro = (grNoise(vGrWPos.xz * 0.075) - 0.5) * 0.09;
            float _tileMul = (1.0 - _grout * 0.24) * (0.93 + 0.07 * _bevel) * (0.94 + 0.10 * _tId + _speck) + _macro;
            // gạch vỉa hè thật phản xạ ~35–45 %, bám bụi và loang nước theo mảng lớn (không trắng gần bằng xe)
            float _st = grNoise(vGrWPos.xz * 0.31 + 3.0) * 0.6 + grNoise(vGrWPos.xz * 1.1) * 0.4;
            diffuseColor.rgb *= mix(1.0, _tileMul, _gFade * 0.94) * mix(0.66, 0.84, smoothstep(0.25, 0.7, _st));
            _tileGloss = (1.0 - _grout) * (0.12 + 0.14 * _tId) * _gFade;
          } else if (_isGrassCol) {
            // Thảm cỏ lá gừng ven biển: xanh ô-liu, chỗ dày chỗ thưa, mảng ngả vàng và lộ đất; ngọn cỏ là nhiễu cao tần
            // (mờ dần theo cỡ điểm ảnh nên không nhấp nháy)
            float _px = max(fwidth(vGrWPos.x), fwidth(vGrWPos.z));
            float _n1 = grNoise(vGrWPos.xz * 0.085), _n2 = grNoise(vGrWPos.xz * 0.34 + 7.0), _n3 = grNoise(vGrWPos.xz * 1.45);
            float _b1 = grNoise(mat2(0.8, 0.6, -0.6, 0.8) * vGrWPos.xz * vec2(17.0, 19.0) + _n3 * 3.0), _b2 = grNoise(vec2(vGrWPos.x * 61.0, vGrWPos.z * 38.0));
            float _bl = mix(0.5, _b1, 1.0 - smoothstep(0.03, 0.10, _px)) * 0.6 + mix(0.5, _b2, 1.0 - smoothstep(0.008, 0.03, _px)) * 0.4;
            vec3 _grs = mix(vec3(0.050, 0.092, 0.026), vec3(0.098, 0.138, 0.044), _n1 * 0.55 + _n2 * 0.45);
            float _dry = smoothstep(0.60, 0.86, _n2 * 0.6 + _n3 * 0.4);
            _grs = mix(_grs, vec3(0.165, 0.150, 0.070), _dry * 0.65);
            _grs = mix(_grs, vec3(0.150, 0.118, 0.080), smoothstep(0.74, 0.90, _n3 * 0.55 + _n1 * 0.45) * 0.8);
            diffuseColor.rgb = _grs * mix(0.45, 1.55, _bl);
          }
        } else if (vGrWPos.y > -0.1 && vGrWPos.y < 0.25) {
          // Thành đứng bó vỉa đá granite tự nhiên xám sáng: vệt ố rãnh thoát nước + khe nối khối đá 0,85 m
          float _curbAO = mix(0.62, 1.02, smoothstep(0.0, 0.12, vGrWPos.y));
          float _seam = step(fract((vGrWPos.x + vGrWPos.z) / 0.85), 0.04);
          float _gSpeck = (grNoise(vGrWPos.xz * 8.0 + vGrWPos.y * 12.0) - 0.5) * 0.06;
          diffuseColor.rgb *= _curbAO * (1.0 - _seam * 0.26 * _gFade + _gSpeck * _gFade);
          // cạnh trên vát 3,5 cm (mòn sáng) + đất cát bám chân bó vỉa; mờ dần theo khoảng cách để khỏi nhấp nháy
          _chamf = smoothstep(0.108, 0.128, vGrWPos.y) * (1.0 - smoothstep(0.155, 0.17, vGrWPos.y)) * (1.0 - smoothstep(18.0, 45.0, _gDist));
          diffuseColor.rgb *= 1.0 + 0.16 * _chamf;
          float _grime = (1.0 - smoothstep(0.012, 0.028 + 0.04 * grNoise(vGrWPos.xz * 3.1), vGrWPos.y)) * _gFade;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.058, 0.040), _grime * (0.45 + 0.35 * grNoise(vGrWPos.xz * 14.0)));
        }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (_chamf > 0.0) normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.62 * _chamf));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = _isGrassCol ? 0.97 : mix(mix(0.88, 0.66, _tileGloss), 0.18, _wetSand);
        if (uGrWet > 0.01) { float _w = uGrWet * (_isGrassCol ? 0.35 : 1.0) * smoothstep(0.2, 0.7, abs(_gN.y)); diffuseColor.rgb *= 1.0 - 0.42 * _w; roughnessFactor = mix(roughnessFactor, 0.26, _w); }`
      );
  };
  m.customProgramCacheKey = () => 'ntGroundTile7';
  return m;
}

// Vật liệu nhà phố & cao ốc (bám sát quy hoạch thực tế từ NT_ZoneMask.png — 10 KB, 0 draw call thêm):
// - R (phố thương mại thật OSM): phối 55% shopfront + 45% cửa nhà dân để tránh lặp đều.
// - G (khách sạn / cao ốc ven biển): sảnh đá marble & kính lobby ấm về đêm.
// - B (bệnh viện, trường học, chùa, nhà thờ, chợ, công trình đặc biệt): tường trơn trang trọng, không dán shop giả.
// - Vùng còn lại (~80% nhà dân & hẻm): cửa cuốn / cửa nhà ở gọn gàng theo màu từng căn.
function makeBuildingMaterial(shopTex = null, zoneMaskTex = null, zoneBounds = [-4021.1, 1963.4, -3478.1, 2827.3], perHouseBase = false) {
  const uniforms = {
    uNight: { value: 0.0 },
    uShopTex: { value: shopTex },
    uHasShopTex: { value: shopTex ? 1.0 : 0.0 },
    uShopFlipY: { value: shopTex && !shopTex.flipY ? 1.0 : 0.0 },
    uZoneMask: { value: zoneMaskTex },
    uHasZoneMask: { value: zoneMaskTex ? 1.0 : 0.0 },
    uZoneBounds: { value: new THREE.Vector4(zoneBounds[0], zoneBounds[1], zoneBounds[2], zoneBounds[3]) },
    uFrontR: { value: 150 }, // trong bán kính này chi tiết mặt tiền là 3D thật (house_facades.js)
  };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, flatShading: true });
  m.name = 'NT_Building';
  m.userData.facadeUniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.uNight;
    sh.uniforms.uShopTex = uniforms.uShopTex;
    sh.uniforms.uHasShopTex = uniforms.uHasShopTex;
    sh.uniforms.uShopFlipY = uniforms.uShopFlipY;
    sh.uniforms.uZoneMask = uniforms.uZoneMask;
    sh.uniforms.uHasZoneMask = uniforms.uHasZoneMask;
    sh.uniforms.uZoneBounds = uniforms.uZoneBounds;
    sh.uniforms.uFrontR = uniforms.uFrontR;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWall;\nvarying vec4 vWall;\nvarying vec3 vBldWPos;\nvarying vec3 vBldRPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWall = aWall;\nvec4 _bw = modelMatrix * vec4(transformed, 1.0);\nvBldWPos = _bw.xyz;\nvBldRPos = _bw.xyz - cameraPosition;');
    if (perHouseBase) sh.vertexShader = sh.vertexShader.replace('attribute vec4 aWall;', 'attribute vec4 aWall;\nattribute float aBase;').replace('vBldWPos = _bw.xyz;', 'vBldWPos = _bw.xyz; vBldWPos.y -= aBase + modelMatrix[3][1];'); // phố dốc: chiều cao tính từ nền từng nhà
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight;
        uniform sampler2D uShopTex;
        uniform float uHasShopTex;
        uniform float uShopFlipY;
        uniform sampler2D uZoneMask;
        uniform float uHasZoneMask;
        ${TROI_GLSL}
        uniform vec4 uZoneBounds;
        varying vec3 vBldWPos;
        varying vec3 vBldRPos;
        // Hash không dùng sin() để không mất độ chính xác ở toạ độ lớn (vd. Hà Quang 2 x = -2540 m)
        float ntHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float ntNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(ntHash(i), ntHash(i + vec2(1.0, 0.0)), u.x),
            mix(ntHash(i + vec2(0.0, 1.0)), ntHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        vec4 ntFacade(out vec3 winEmit, out float isGlass, out float useShopTex, out vec3 skyReflCol) {
          winEmit = vec3(0.0);
          isGlass = 0.0;
          useShopTex = 0.0;
          skyReflCol = vec3(0.0);
          // Tính pháp tuyến bằng toạ độ tương đối camera (giữ trọn 24-bit FP32, không nhiễu ở xa gốc)
          vec3 cr = cross(dFdx(vBldRPos), dFdy(vBldRPos));
          if (dot(cr, cr) < 1e-10) return vec4(1.0, 1.0, 1.0, 0.0);
          vec3 wN = normalize(cr);
          float dist = length(vBldRPos);
          // Kéo dài tầm hiển thị cửa sổ cao ốc tới 860 m (tránh khối hộp trơn bệt ở trung cảnh!)
          float fade = 1.0 - smoothstep(380.0, 860.0, dist);
          if (abs(wN.y) > 0.65) {
            if (vBldWPos.y > 2.5) {
              // Mái tôn nhà phố Nha Trang: gân sóng tôn mảnh + phong hóa nhẹ
              float rId = ntHash(floor(vBldWPos.xz * 0.032));
              float ribs = 0.93 + 0.07 * sin(vBldWPos.x * 16.0 + rId * 6.0);
              float rWeather = 0.92 + 0.16 * ntNoise(vBldWPos.xz * 0.24);
              vec3 rCol = (rId < 0.22 ? vec3(0.18, 0.36, 0.56)
                : (rId < 0.40 ? vec3(0.56, 0.24, 0.20)
                : (rId < 0.52 ? vec3(0.20, 0.44, 0.42)
                : vec3(0.66, 0.67, 0.69)))) * ribs * rWeather;
              useShopTex = 0.72 * (1.0 - smoothstep(1400.0, 3200.0, dist));
              return vec4(rCol, 0.0);
            }
            return vec4(1.0, 1.0, 1.0, 0.0);
          }
          if (fade <= 0.01 || vBldWPos.y < 0.18) return vec4(1.0, 1.0, 1.0, 0.0);
          float h = vBldWPos.y - 0.15;
          bool xDom = abs(wN.x) > abs(wN.z);
          float u = xDom ? (-vBldWPos.z * sign(wN.x)) : (vBldWPos.x * sign(wN.z));
          float vPerp = xDom ? vBldWPos.x : vBldWPos.z;
          float vSnap = floor(vPerp * 0.5 + 0.5) * 2.0;
          float houseId = ntHash(vec2(floor(u * 0.16), floor(vSnap * 0.08)));
          float ao = mix(0.74, 1.0, smoothstep(0.0, 2.4, h));
          float plaster = 1.0 + (ntNoise(vec2(u, h) * 1.8) - 0.5) * 0.065;
          if (h < 4.10) {
            vec3 zMask = vec3(0.0);
            if (uHasZoneMask > 0.5) {
              vec2 zUv = clamp((vBldWPos.xz - uZoneBounds.xz) / (uZoneBounds.yw - uZoneBounds.xz), 0.0, 1.0);
              zMask = texture2D(uZoneMask, zUv).rgb;
            }
            float blkU = floor(u / 10.8);
            float blkId = ntHash(vec2(blkU, floor(vSnap * 0.07) + (xDom ? 19.0 : 3.0)));
            float doorHash = ntHash(vec2(floor(u / 5.0), floor(vSnap * 0.09) + (xDom ? 11.0 : 5.0)));

            // 1. Bệnh viện / trường học / chùa / nhà thờ / chợ / công sở: chân tường đá/vữa sạch, KHÔNG dán shop
            if (zMask.b > 0.32) {
              float pl = step(h, 0.85);
              float sVal = ao * mix(1.0, 0.78, pl) * plaster;
              float bu = fract(u / 2.6) * 2.6 - 1.3, pxz = max(fwidth(u), fwidth(h)), kieu = ntHash(vec2(floor(vSnap * 0.05), 7.0)); // ô 2,6 m: cửa rộng 1,4 m
              float gx = abs(bu);
              if (gx < 0.86 && ((h > 0.86 && h < 0.98) || (h > 2.75 && h < 2.86))) { useShopTex = fade; return vec4(vec3(0.60, 0.585, 0.55) * ao, 0.0); } // bậu cửa, lanh tô
              if (gx < 0.70 && h > 0.98 && h < 2.75 && doorHash > 0.12) {
                float khung = smoothstep(0.05 + pxz, 0.05 - pxz, 0.70 - gx) + smoothstep(0.05 + pxz, 0.05 - pxz, min(h - 0.98, 2.75 - h)) + smoothstep(0.03 + pxz, 0.03 - pxz, gx) + smoothstep(0.022 + pxz, 0.022 - pxz, abs(h - 2.2));
                float bong = 1.0 - 0.55 * smoothstep(0.28, 0.0, 2.75 - h) - 0.25 * smoothstep(0.16, 0.0, 0.70 + bu);
                if (kieu < 0.45) { // cửa chớp gỗ sơn
                  float la = 0.72 + 0.28 * sin(h * 88.0) * (1.0 - smoothstep(0.015, 0.04, pxz)); vec3 g = kieu < 0.25 ? vec3(0.13, 0.27, 0.20) : vec3(0.33, 0.20, 0.12);
                  useShopTex = fade; return vec4(g * mix(la, 1.25, clamp(khung, 0.0, 1.0)) * bong * ao, 0.0);
                }
                float song = smoothstep(0.011 + pxz, 0.011 - pxz * 0.5, abs(fract(bu / 0.13) - 0.5) * 0.13) * (1.0 - smoothstep(0.02, 0.05, pxz)); khung = clamp(khung + song * step(0.5, fract(kieu * 7.0)), 0.0, 1.0);
                vec3 rw = normalize(vBldRPos); float fr2 = pow(1.0 - abs(dot(rw, wN)), 4.0); vec3 soi = reflect(rw, wN);
                vec3 kinh = mix(vec3(0.045, 0.05, 0.055), min(troiMau(normalize(vec3(soi.x, abs(soi.y) + 0.06, soi.z)), 0.0), vec3(0.95)), 0.24 + 0.6 * fr2);
                isGlass = (1.0 - khung) * 0.8 * fade; winEmit = vec3(0.95, 0.78, 0.46) * 0.35 * step(0.6, doorHash) * (1.0 - khung) * fade; useShopTex = fade;
                return vec4(mix(kinh, vec3(0.62, 0.62, 0.60), khung) * bong * mix(1.0, ao, khung), 0.0);
              }
              return vec4(vec3(mix(1.0, sVal, fade)), 0.0);
            }

            // 2. Khách sạn / cao ốc ven biển: sảnh đá sáng + kính lobby ấm áp ban đêm, KHÔNG dán phở/tạp hóa
            if (zMask.g > 0.32) {
              float bxLobby = fract(u / 4.4);
              float inGlass = step(0.10, bxLobby) * step(bxLobby, 0.90) * step(0.18, h) * step(h, 3.45);
              if (inGlass > 0.5) {
                isGlass = 0.85 * fade;
                winEmit = vec3(1.0, 0.82, 0.52) * 0.52 * fade;
                useShopTex = fade * 0.86;
                return vec4(vec3(0.08, 0.12, 0.16) * ao, 0.0);
              }
              useShopTex = fade * 0.55;
              return vec4(vec3(0.84, 0.80, 0.72) * ao, 0.0);
            }

            // 3. Phố thương mại thật OSM: xen kẽ ~55% shopfront (giảm lặp), 45% mặt tiền nhà dân
            bool showShop = (uHasShopTex > 0.5) && (zMask.r > 0.28) && (blkId < 0.58);
            if (showShop) {
              float qIdx = blkId < 0.17 ? 0.0 : (blkId < 0.34 ? 1.0 : (blkId < 0.50 ? 2.0 : 3.0));
              float qCol = mod(qIdx, 2.0);
              float qRow = floor(qIdx * 0.5);
              float qOff = floor(ntHash(vec2(blkU + 7.1, floor(vSnap * 0.07))) * 4.0) * 0.25;
              float lu = fract(u / 10.8 + qOff);
              float lv = clamp(h / 4.10, 0.0, 1.0);
              vec2 sUv = vec2(
                qCol * 0.5 + mix(0.004, 0.496, lu),
                (1.0 - qRow) * 0.5 + mix(0.006, 0.494, lv)
              );
              sUv.y = mix(sUv.y, 1.0 - sUv.y, uShopFlipY);
              vec3 sc = texture2D(uShopTex, sUv).rgb * ao;
              float lum = dot(sc, vec3(0.2126, 0.7152, 0.0722));
              float openShop = qIdx < 2.5 ? 1.0 : 0.18;
              float signBand = smoothstep(2.55, 2.85, h);
              float glow = smoothstep(0.16, 0.62, lum) * mix(0.45, 0.90, signBand) * openShop;
              winEmit = sc * glow * fade;
              isGlass = (h < 2.55 && qIdx < 2.5) ? 0.35 * fade : 0.0;
              useShopTex = fade;
              return vec4(sc, 0.0);
            }

            // 4. Nhà ở dân cư & hẻm (~80% TP): cửa cuốn / cửa gỗ / cổng rào nhẹ nhàng, KHÔNG biển quảng cáo giả
            float rxBay = fract(u / 4.8);
            float inDoor = step(0.16, rxBay) * step(rxBay, 0.84) * step(h, 2.75);
            float lintel = step(2.75, h) * step(h, 2.95) * step(0.12, rxBay) * step(rxBay, 0.88);
            float slats = 0.88 + 0.12 * sin(h * 26.0);
            if (inDoor > 0.5) {
              vec3 doorCol = doorHash < 0.42
                ? vec3(0.48, 0.50, 0.52) * slats    // cửa cuốn xám nhạt
                : (doorHash < 0.74 ? vec3(0.22, 0.34, 0.28) * slats : vec3(0.32, 0.24, 0.19)); // cửa sắt xanh / gỗ
              float litWin = step(0.84, doorHash) * step(1.1, h) * step(h, 2.3);
              winEmit = vec3(1.0, 0.80, 0.48) * litWin * 0.38 * fade;
              useShopTex = fade * 0.92;
              return vec4(doorCol * ao, 0.0);
            }
            float baseTone = ao * mix(1.0, 0.76, lintel) * mix(0.92, 1.0, smoothstep(0.0, 0.5, h));
            return vec4(vec3(mix(1.0, baseTone, fade)), 0.0);
          }
          // Tầng trên: chiều sâu hốc cửa + phản chiếu trời Fresnel + lan can ban công & cục nóng điều hòa!
          float shade = ao * plaster;
          float tintMode = 0.0;
          float fl = floor((h - 4.10) / 3.3);
          float fy = fract((h - 4.10) / 3.3);
          float hi = smoothstep(15.0, 22.0, h);
          float bayW = 3.6;
          float bx = fract(u / bayW);
          float bIdx = floor(u / bayW);
          float seed = ntHash(vec2(bIdx + houseId * 17.0, fl * 1.37 + floor(vSnap * 0.07)));
          float houseSeam = step(fract(u / 5.2), 0.032) * (1.0 - hi);
          float ledge = step(fy, 0.10);
          float under = smoothstep(0.08, 0.24, fy);
          float rain = (0.93 + 0.07 * ntHash(vec2(floor(u * 1.6), floor(vSnap * 0.5))));
          shade *= (ledge > 0.5 ? mix(0.78, 1.06, hi) : mix(0.78, 1.0, under)) * mix(1.0, 0.72, houseSeam) * rain;
          float wx0 = mix(0.22, 0.09, hi), wx1 = mix(0.78, 0.91, hi);
          float wy0 = mix(0.28, 0.18, hi), wy1 = mix(0.82, 0.86, hi);
          float inWin = step(wx0, bx) * step(bx, wx1) * step(wy0, fy) * step(fy, wy1);
          float frame = inWin * (step(bx, wx0 + 0.035) + step(wx1 - 0.035, bx) + step(fy, wy0 + 0.035) + step(wy1 - 0.035, fy));
          float mullion = step(0.475, bx) * step(bx, 0.525);
          // Lan can ban công thanh mảnh trên các nhịp nhà ở / khách sạn
          float balcBand = step(0.10, fy) * step(fy, 0.29) * step(0.10, bx) * step(bx, 0.90) * step(0.42, fract(seed * 5.7));
          float balcRail = balcBand * max(step(0.26, fy), step(0.78, fract(bx * 18.0)));
          if (inWin > 0.5 && mullion < 0.5 && frame < 0.5) {
            isGlass = 1.0;
            tintMode = 8.0;
            vec3 viewDir = normalize(-vBldRPos);
            float fres = pow(1.0 - abs(dot(viewDir, wN)), 3.0);
            vec2 wUv = vec2((bx - wx0) / max(0.01, wx1 - wx0), (fy - wy0) / max(0.01, wy1 - wy0));
            // Parallax Interior Mapping 3D dùng tiếp tuyến thật của tường (hết lệch phối cảnh nhà xoay nghiêng Trần Phú!)
            vec3 tU = normalize(cross(vec3(0.0, 1.0, 0.0), wN));
            vec3 tV = vec3(0.0, 1.0, 0.0);
            vec3 rayW = normalize(vBldRPos);
            float rx = dot(rayW, tU);
            float ry = dot(rayW, tV);
            float rz = max(0.08, dot(rayW, -wN));
            float D = 0.65;
            float tBack = D / rz;
            float tWallX = (rx > 0.0 ? (1.0 - wUv.x) : wUv.x) / (abs(rx) + 1e-4);
            float tWallY = (ry > 0.0 ? (1.0 - wUv.y) : wUv.y) / (abs(ry) + 1e-4);
            float tMin = min(tBack, min(tWallX, tWallY));
            vec3 hitP = vec3(wUv, 0.0) + vec3(rx, ry, rz) * tMin;
            float depthK = clamp(hitP.z / D, 0.0, 1.0);
            float cornerAO = mix(1.0, 0.52, depthK * depthK);
            float isCeil = step(tWallY, min(tBack, tWallX)) * step(0.0, ry);
            float isFloor = step(tWallY, min(tBack, tWallX)) * step(ry, 0.0);
            float isSide = step(tWallX, min(tBack, tWallY));
            float isBack = 1.0 - max(max(isCeil, isFloor), isSide);
            vec3 wallTint = mix(vec3(0.62, 0.58, 0.52), vec3(0.50, 0.57, 0.64), fract(seed * 9.3));
            float ceilLamp = isCeil * step(abs(hitP.x - 0.5), 0.19) * step(abs(hitP.z - D * 0.45), 0.16);
            float backArt = isBack * step(abs(hitP.x - 0.5), 0.22) * step(abs(hitP.y - 0.56), 0.18) * step(0.45, fract(seed * 3.7));
            float curtain = step(0.56, seed) * step(wUv.x, 0.24);
            vec3 roomBase = wallTint * (0.34 * cornerAO);
            roomBase = mix(roomBase, vec3(0.72, 0.70, 0.66) * cornerAO * 0.42, isCeil);
            roomBase = mix(roomBase, vec3(0.18, 0.15, 0.12) * cornerAO * 0.65, isFloor);
            roomBase = mix(roomBase, mix(vec3(0.18, 0.22, 0.26), vec3(0.32, 0.26, 0.22), fract(seed * 11.1)) * cornerAO, backArt);
            roomBase = mix(roomBase, vec3(0.44, 0.43, 0.40) * cornerAO, curtain * 0.65);
            vec3 interiorDay = roomBase * mix(0.28, 0.62, 1.0 - wUv.y) * mix(0.65, 1.0, smoothstep(wy1, wy1 - 0.12, fy));
            skyReflCol = mix(interiorDay, min(troiMau(normalize(reflect(rayW, wN) * vec3(1.0, 1.0, 1.0) + vec3(0.0, 0.05, 0.0)), 0.0) * 1.15, vec3(1.3)), clamp(0.24 + fres * 0.70, 0.0, 0.92) * (1.0 - uNight));
            shade = 1.0;
            skyReflCol *= 1.0 - 0.50 * smoothstep(0.10, 0.0, wy1 - fy) - 0.22 * smoothstep(0.06, 0.0, bx - wx0); // hốc cửa đổ bóng
            float isLit = step(mix(0.76, 0.66, hi), seed);
            vec3 lightHue = mix(vec3(1.0, 0.77, 0.44), vec3(0.78, 0.89, 1.0), fract(seed * 13.7));
            float roomLight = mix(0.52, 0.96, isBack * 0.72 + isCeil * 0.85 + ceilLamp * 1.15) * cornerAO;
            roomLight = mix(roomLight, roomLight * 0.48, isFloor);
            roomLight = mix(roomLight, roomLight * 0.55, curtain);
            winEmit = lightHue * (0.28 + roomLight * 0.68 + ceilLamp * 0.55) * isLit * mix(0.55, 0.78, hi);
          } else if (inWin > 0.5) { // khung nhôm: sáng hoặc nâu tuỳ nhà
            useShopTex = fade; return vec4((fract(houseId * 5.0) < 0.6 ? vec3(0.50, 0.51, 0.51) : vec3(0.16, 0.13, 0.11)) * ao * (1.0 - 0.45 * smoothstep(0.08, 0.0, wy1 - fy)), 0.0);
          } else if (balcRail > 0.5) {
            shade *= 0.68;
          } else if (seed > 0.72 && bx > 0.80 && bx < 0.94 && fy > 0.24 && fy < 0.44 && hi < 0.5) {
            // Cục nóng điều hòa màu trắng xám đặc trưng mặt tiền phố Việt Nam
            useShopTex = 0.85 * fade;
            return vec4(vec3(0.76, 0.77, 0.75) * ao, 0.0);
          }
          if (hi > 0.5 && fy > 0.12 && fy < 0.34) {
            shade *= 0.58;
            isGlass = max(isGlass, 0.5);
          }
          return vec4(vec3(mix(1.0, shade, fade)), tintMode * step(0.01, fade));
        }
        ${HOUSE_GLSL_PARS}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 _ntEmit = vec3(0.0);
        float _ntGlass = 0.0, _ntRough = 0.0;
        if (vWall.z > 0.5) {
          ntHouse(diffuseColor.rgb, _ntEmit, _ntGlass, _ntRough); // nhà ống: mặt tiền riêng từng căn
        } else {
        float _ntUseShop;
        vec3 _ntSkyRefl;
        vec4 _ntF = ntFacade(_ntEmit, _ntGlass, _ntUseShop, _ntSkyRefl);
        if (_ntUseShop > 0.001) {
          diffuseColor.rgb = mix(diffuseColor.rgb, _ntF.rgb, _ntUseShop);
        } else if (_ntF.a >= 7.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, _ntSkyRefl, 0.94);
        } else {
          diffuseColor.rgb *= _ntF.r;
          if (_ntF.a >= 5.5) {
            vec3 glassTint = _ntF.a < 6.5 ? vec3(0.05, 0.08, 0.12) : vec3(0.06, 0.14, 0.22);
            diffuseColor.rgb = mix(diffuseColor.rgb, glassTint * clamp(_ntF.r, 0.55, 1.4), 0.86);
          }
        }
        float _gh = vBldWPos.y - 0.15;
        if (_gh < 1.7) { // chân tường: bụi đất, nước bắn, ít ánh trời lọt vào
          float _gn = ntNoise(vec2((vBldWPos.x + vBldWPos.z) * 1.3, _gh * 0.7)) * 0.65 + ntNoise(vec2((vBldWPos.x - vBldWPos.z) * 6.0, _gh * 2.5)) * 0.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.030, 0.025, 0.018), 0.62 * smoothstep(0.30 + 0.75 * _gn, 0.0, _gh)) * mix(0.80, 1.0, smoothstep(0.0, 1.6, _gh));
        }
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(clamp(roughnessFactor + _ntRough, 0.1, 1.0), 0.07, _ntGlass);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.22, _ntGlass);`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += _ntEmit * uNight;`
      );
  };
  m.customProgramCacheKey = () => 'ntBld9' + (perHouseBase ? 'y' : '');
  return m;
}

// [HIỆU NĂNG] Cây, dừa, đèn, đèn tín hiệu được chia theo ô 500 m (mỗi ô vài InstancedMesh) thay vì một khối cho cả thành
// phố: máy chỉ vẽ ô gần xe và trong khung nhìn; lượt vẽ bóng chỉ còn 1–4 ô quanh xe. Hình dạng/màu giữ y như cũ.
// Bộ hình + vật liệu dùng chung cho mọi ô.
// Quầng sáng vàng ấm dưới chân đèn đường ban đêm (Additive, 0 đèn PointLight động → giữ 60 FPS!)
function makeLampPoolTexture() {
  const s = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(s * 0.5, s * 0.5, 2, s * 0.5, s * 0.5, s * 0.5);
  g.addColorStop(0.0, 'rgba(255, 224, 160, 0.92)');
  g.addColorStop(0.32, 'rgba(255, 182, 86, 0.52)');
  g.addColorStop(0.68, 'rgba(245, 138, 42, 0.16)');
  g.addColorStop(1.0, 'rgba(245, 138, 42, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Tô vôi trắng gốc cây (0..1,45 m đặc trưng phố biển Trần Phú Nha Trang — 0 draw call thêm!)
function makeGantrySignTex() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 176;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0b4da2';
  ctx.fillRect(0, 0, 512, 176);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 160);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 42px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRẦN PHÚ / TRUNG TÂM', 256, 68);
  ctx.font = '700 44px "Segoe UI", Arial, sans-serif';
  ctx.fillText('←   ↑   →', 256, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makePropKit() {
  const trees = makeTreeKit();
  const windUniforms = trees.windUniforms;

  // Bồn nước inox Sơn Hà sân thượng (đặc trưng mái nhà ống Việt Nam)
  const wtCyl = new THREE.CylinderGeometry(0.46, 0.46, 1.35, 10).toNonIndexed();
  wtCyl.rotateZ(Math.PI * 0.5); wtCyl.translate(0, 0.92, 0);
  const wtLeg1 = new THREE.BoxGeometry(0.92, 0.46, 0.08).toNonIndexed();
  wtLeg1.translate(0, 0.23, 0.34);
  const wtLeg2 = new THREE.BoxGeometry(0.92, 0.46, 0.08).toNonIndexed();
  wtLeg2.translate(0, 0.23, -0.34);
  const waterTank = mergeGeometries([wtCyl, wtLeg1, wtLeg2], false);
  wtCyl.dispose(); wtLeg1.dispose(); wtLeg2.dispose();

  // Quầng đèn đường phẳng dán sát mặt nhựa
  const lampPool = new THREE.PlaneGeometry(11.5, 11.5);
  lampPool.rotateX(-Math.PI * 0.5);
  lampPool.translate(0, 0.05, -2.2);

  // cột đèn ven biển thon sáng uốn cong 3 đoạn mượt + chao đèn LED phẳng hiện đại (0 draw call thêm!)
  const lampBase = new THREE.CylinderGeometry(0.14, 0.16, 0.55, 7);
  lampBase.translate(0, 0.275, 0);
  const lampPole = new THREE.CylinderGeometry(0.065, 0.105, 6.65, 7);
  lampPole.translate(0, 3.85, 0);
  const lSeg1 = new THREE.CylinderGeometry(0.055, 0.065, 0.95, 6);
  lSeg1.rotateX(-0.36); lSeg1.translate(0, 7.50, -0.18);
  const lSeg2 = new THREE.CylinderGeometry(0.048, 0.055, 0.98, 6);
  lSeg2.rotateX(-0.88); lSeg2.translate(0, 8.12, -0.74);
  const lSeg3 = new THREE.CylinderGeometry(0.040, 0.048, 0.92, 6);
  lSeg3.rotateX(-1.32); lSeg3.translate(0, 8.42, -1.52);
  const lampPoleArm = mergeGeometries([lampBase.toNonIndexed(), lampPole.toNonIndexed(), lSeg1.toNonIndexed(), lSeg2.toNonIndexed(), lSeg3.toNonIndexed()], false);
  lampBase.dispose(); lampPole.dispose(); lSeg1.dispose(); lSeg2.dispose(); lSeg3.dispose();
  const lampHead = new THREE.BoxGeometry(0.28, 0.09, 0.68);
  lampHead.rotateX(0.12);
  lampHead.translate(0, 8.48, -2.04);
  // Dải LED trắng dọc thân cột đèn đường (chuẩn video 18h30 Trần Phú — chỉ bật ban đêm!)
  const lampLed = new THREE.BoxGeometry(0.058, 5.8, 0.058);
  lampLed.translate(0, 4.15, -0.09);
  // Đèn tín hiệu giao thông chuẩn Việt Nam: đế bê tông + trụ thép 6,0 m + tay vươn 3,4 m + mái che chóa + đồng hồ đếm ngược + biển hướng xanh!
  const sigPed = new THREE.BoxGeometry(0.48, 0.65, 0.48);
  sigPed.translate(0, 0.325, 0);
  const sigPoleV = new THREE.CylinderGeometry(0.09, 0.125, 6.0, 7);
  sigPoleV.translate(0, 3.0, 0);
  const sigArm = new THREE.CylinderGeometry(0.055, 0.075, 3.4, 6);
  sigArm.rotateZ(Math.PI * 0.5);
  sigArm.translate(-1.68, 5.82, 0);
  const sigBrace = new THREE.BoxGeometry(1.15, 0.05, 0.05);
  sigBrace.rotateZ(0.55);
  sigBrace.translate(-0.48, 5.52, 0);
  const sigPole = mergeGeometries([sigPed.toNonIndexed(), sigPoleV.toNonIndexed(), sigArm.toNonIndexed(), sigBrace.toNonIndexed()], false);
  sigPed.dispose(); sigPoleV.dispose(); sigArm.dispose(); sigBrace.dispose();
  const sigBody = new THREE.BoxGeometry(0.44, 1.24, 0.30);
  sigBody.translate(-2.78, 5.18, 0.02);
  const visor1 = new THREE.BoxGeometry(0.44, 0.04, 0.22); visor1.translate(-2.78, 5.64, 0.22);
  const visor2 = new THREE.BoxGeometry(0.44, 0.04, 0.22); visor2.translate(-2.78, 5.29, 0.22);
  const visor3 = new THREE.BoxGeometry(0.44, 0.04, 0.22); visor3.translate(-2.78, 4.94, 0.22);
  const sigBox = mergeGeometries([sigBody.toNonIndexed(), visor1.toNonIndexed(), visor2.toNonIndexed(), visor3.toNonIndexed()], false);
  sigBody.dispose(); visor1.dispose(); visor2.dispose(); visor3.dispose();
  const sigTimerGeo = new THREE.BoxGeometry(0.50, 0.62, 0.22);
  sigTimerGeo.translate(-2.22, 5.18, 0.02);
  const sigGantryGeo = new THREE.BoxGeometry(1.85, 0.62, 0.08);
  sigGantryGeo.translate(-0.98, 5.82, 0.12);
  // Nhà chờ xe buýt kiểu Nha Trang (khung thép + tựa lưng + kính sau + bảng lộ trình + mái xanh dốc nhẹ)
  const bsPostL = new THREE.CylinderGeometry(0.055, 0.06, 2.48, 6);
  bsPostL.translate(-1.65, 1.24, -0.58);
  const bsPostR = new THREE.CylinderGeometry(0.055, 0.06, 2.48, 6);
  bsPostR.translate(1.65, 1.24, -0.58);
  const bsBench = new THREE.BoxGeometry(2.75, 0.09, 0.44);
  bsBench.translate(0, 0.48, -0.35);
  const bsBackRest = new THREE.BoxGeometry(2.75, 0.34, 0.06);
  bsBackRest.translate(0, 0.80, -0.54);
  const bsPanel = new THREE.BoxGeometry(3.22, 1.82, 0.06);
  bsPanel.translate(0, 1.38, -0.60);
  const bsFrame = mergeGeometries([bsPostL.toNonIndexed(), bsPostR.toNonIndexed(), bsBench.toNonIndexed(), bsBackRest.toNonIndexed(), bsPanel.toNonIndexed()], false);
  bsPostL.dispose(); bsPostR.dispose(); bsBench.dispose(); bsBackRest.dispose(); bsPanel.dispose();
  const bsRoof = new THREE.BoxGeometry(4.0, 0.11, 1.65);
  bsRoof.rotateX(0.08);
  bsRoof.translate(0, 2.52, -0.02);
  // Cột biển tên đường (ống thép mạ kẽm Ø52–68 mm cao 3,35 m đặt trên vỉa hè y = 0,15 m)
  const signPole = new THREE.CylinderGeometry(0.026, 0.034, 3.35, 6);
  signPole.translate(0, 1.675, 0);
  const poolTex = makeLampPoolTexture();
  const sigGantryTex = makeGantrySignTex();
  return {
    trees, lampPoleArm, lampHead, lampLed, lampPool, waterTank,
    sigPole, sigBox, sigTimerGeo, sigGantryGeo, bsFrame, bsRoof, signPole,
    windUniforms,
    steel: new THREE.MeshStandardMaterial({ color: 0xdce2e8, metalness: 0.42, roughness: 0.38 }),
    tankMat: new THREE.MeshStandardMaterial({ color: 0xdbe2e8, metalness: 0.86, roughness: 0.24 }),
    lampHeadMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.34, metalness: 0.35, emissive: 0xffd28a, emissiveIntensity: 0 }),
    lampLedMat: (() => {
      const lm = new THREE.MeshBasicMaterial({ color: 0xfff3db, transparent: true, opacity: 0.92 });
      lm.userData.keepBasic = true;
      return lm;
    })(),
    lampLedMeshes: [],
    lampPoolMat: Object.assign(fadeOutsideGrid(new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })), { userData: { keepBasic: true } }),
    lampPoolMeshes: [],
    sigPoleMat: new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.5, roughness: 0.45 }),
    sigBoxMat: new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.5 }),
    sigGantryMat: new THREE.MeshStandardMaterial({ map: sigGantryTex, roughness: 0.38, metalness: 0.08 }),
    bsRoofMat: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.25 }),
    signPlateMat: null,
  };
}

// Tạo một ảnh atlas duy nhất cho toàn bộ biển tên đường chuẩn Việt Nam (nền xanh dương #0b4da2, viền trắng bo góc, chữ in hoa đậm)
function makeStreetSignAtlas(signs) {
  const names = [];
  const uvMap = new Map();
  for (const s of signs) {
    for (const nm of (s.length >= 6 ? [s[3], s[5]] : [s[3]])) {
      if (nm && !uvMap.has(nm)) { uvMap.set(nm, null); names.push(nm); }
    }
  }
  if (!names.length) return null;
  const big = names.length > 64;
  // Giảm VRAM atlas biển tên đường (384 nhãn: 2560×2496 ≈ ~34 MB cả mipmap thay vì 3840×3744 ≈ ~77 MB)
  const COLS = big ? 10 : 4;
  const SLOT_W = big ? 256 : 512;
  const SLOT_H = big ? 64 : 128;
  const ROWS = Math.max(1, Math.ceil(names.length / COLS));
  const W = COLS * SLOT_W, H = ROWS * SLOT_H;
  const strokeW = Math.max(3, Math.round(SLOT_H * 0.047));
  const inset = Math.round(SLOT_H * 0.078);
  const rad = Math.round(SLOT_H * 0.094);
  const fontPx = Math.round(SLOT_H * 0.45);
  const maxTextW = Math.round(SLOT_W * 0.865);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#0b4da2';
  ctx.fillRect(0, 0, W, H);
  const rr = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };
  const padU = 1.5 / W, padV = 1.5 / H;
  names.forEach((nm, idx) => {
    const c = idx % COLS, r = Math.floor(idx / COLS);
    const x0 = c * SLOT_W, y0 = r * SLOT_H;
    // viền ngoài thép/trắng mảnh + nền xanh + khung trắng bo góc kiểu QCVN 41:2019/BGTVT
    ctx.fillStyle = '#0b4da2';
    ctx.fillRect(x0, y0, SLOT_W, SLOT_H);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = strokeW;
    rr(x0 + inset, y0 + inset, SLOT_W - inset * 2, SLOT_H - inset * 2, rad);
    ctx.stroke();
    const label = nm.toLocaleUpperCase('vi-VN');
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${fontPx}px "Roboto Condensed", "Arial Narrow", "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(label).width;
    ctx.save();
    ctx.translate(x0 + SLOT_W * 0.5, y0 + SLOT_H * 0.5 + Math.round(SLOT_H * 0.023));
    ctx.scale(Math.min(1, maxTextW / Math.max(1, tw)), 1);
    ctx.fillText(label, 0, 0);
    ctx.restore();
    // Toạ độ UV (flipY=true mặc định của Three.js: v=1 là đỉnh ảnh)
    uvMap.set(nm, {
      u0: c / COLS + padU,
      u1: (c + 1) / COLS - padU,
      v1: 1 - r / ROWS - padV,
      v0: 1 - (r + 1) / ROWS + padV,
      bu: (x0 + 3) / W,
      bv: 1 - (y0 + 3) / H,
    });
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.36,
    metalness: 0.08,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0,
  });
  return { mat, uvMap };
}

// Dựng biển tên đường theo ô 500 m: 1 InstancedMesh cho cột thép + 1 lưới gộp (1 lệnh vẽ) cho toàn bộ bảng 2 mặt không ngược chữ
function buildStreetSigns(kit, uvMap, parent, list) {
  if (!list.length || !kit.signPlateMat) return;
  const poles = new THREE.InstancedMesh(kit.signPole, kit.steel, list.length);
  poles.castShadow = false; // cột mảnh Ø5 cm: tắt shadow pass để giảm tải GPU
  poles.layers.set(LAYER_MAIN_ONLY); // không cần vẽ biển nhỏ trong gương chiếu hậu
  const d = new THREE.Object3D();
  const pos = [], nor = [], uv = [], idx = [];
  const pushQuad = (px, py, pz, cy, sy, p0, p1, p2, p3, nx, ny, nz, uvs) => {
    const base = pos.length / 3;
    const wnx = nx * cy + nz * sy, wnz = -nx * sy + nz * cy;
    for (const [lx, ly, lz] of [p0, p1, p2, p3]) {
      pos.push(px + lx * cy + lz * sy, py + ly, pz - lx * sy + lz * cy);
      nor.push(wnx, ny, wnz);
    }
    for (let k = 0; k < 4; k++) uv.push(uvs[k * 2], uvs[k * 2 + 1]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const addPlate = (px, py, pz, yaw, w, h, rect) => {
    if (!rect) return;
    const hw = w * 0.5, hh = h * 0.5, hz = 0.032; // > bán kính cột 0,026 m để cột không xuyên qua mặt chữ
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const { u0, u1, v0, v1, bu, bv } = rect;
    // Mặt trước (+Z) và mặt sau (-Z): đều đọc trái → phải, không bị lật ngược chữ
    pushQuad(px, py, pz, cy, sy, [-hw, -hh, hz], [hw, -hh, hz], [hw, hh, hz], [-hw, hh, hz], 0, 0, 1, [u0, v0, u1, v0, u1, v1, u0, v1]);
    pushQuad(px, py, pz, cy, sy, [hw, -hh, -hz], [-hw, -hh, -hz], [-hw, hh, -hz], [hw, hh, -hz], 0, 0, -1, [u0, v0, u1, v0, u1, v1, u0, v1]);
    // 4 cạnh mép mỏng lấy màu xanh nền
    const bUv = [bu, bv, bu, bv, bu, bv, bu, bv];
    pushQuad(px, py, pz, cy, sy, [-hw, hh, hz], [hw, hh, hz], [hw, hh, -hz], [-hw, hh, -hz], 0, 1, 0, bUv);
    pushQuad(px, py, pz, cy, sy, [-hw, -hh, -hz], [hw, -hh, -hz], [hw, -hh, hz], [-hw, -hh, hz], 0, -1, 0, bUv);
    pushQuad(px, py, pz, cy, sy, [hw, -hh, hz], [hw, -hh, -hz], [hw, hh, -hz], [hw, hh, hz], 1, 0, 0, bUv);
    pushQuad(px, py, pz, cy, sy, [-hw, -hh, -hz], [-hw, -hh, hz], [-hw, hh, hz], [-hw, hh, -hz], -1, 0, 0, bUv);
  };
  list.forEach((s, i) => {
    const [x, z] = s;
    d.position.set(x, 0.15, z);
    d.rotation.set(0, 0, 0);
    d.updateMatrix();
    poles.setMatrixAt(i, d.matrix);
    if (s.length >= 6) {
      addPlate(x, 0.15 + 3.06, z, s[2], 1.24, 0.31, uvMap.get(s[3]));
      addPlate(x, 0.15 + 2.68, z, s[4], 1.24, 0.31, uvMap.get(s[5]));
    } else {
      addPlate(x, 0.15 + 2.95, z, s[2], 1.60, 0.40, uvMap.get(s[3]));
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const plates = new THREE.Mesh(geo, kit.signPlateMat);
  plates.name = 'NT_StreetSigns';
  plates.castShadow = false;
  plates.layers.set(LAYER_MAIN_ONLY);
  parent.add(poles, plates);
}

// Cột đèn đường (cột 8 m + tay vươn + chao đèn + dải LED dọc cột + quầng sáng vàng ấm dưới mặt đường, 0 đèn động!)
function buildLamps(kit, parent, list) {
  if (!list.length) return;
  const n = list.length;
  const poles = new THREE.InstancedMesh(kit.lampPoleArm, kit.steel, n);
  const heads = new THREE.InstancedMesh(kit.lampHead, kit.lampHeadMat, n);
  const leds = new THREE.InstancedMesh(kit.lampLed, kit.lampLedMat, n);
  const pools = new THREE.InstancedMesh(kit.lampPool, kit.lampPoolMat, n);
  poles.castShadow = false;
  leds.castShadow = false;
  leds.layers.set(LAYER_MAIN_ONLY);
  leds.visible = kit.lampPoolMat.opacity > 0.01;
  pools.castShadow = false;
  pools.receiveShadow = false;
  pools.renderOrder = 2;
  pools.layers.set(LAYER_MAIN_ONLY);
  pools.visible = kit.lampPoolMat.opacity > 0.01;
  const d = new THREE.Object3D();
  const dp = new THREE.Object3D();
  list.forEach(([x, z, yaw, y], i) => {
    const by = y !== undefined ? y : 0.15;
    d.position.set(x, by, z);
    d.rotation.set(0, yaw, 0);
    d.updateMatrix();
    poles.setMatrixAt(i, d.matrix);
    heads.setMatrixAt(i, d.matrix);
    leds.setMatrixAt(i, d.matrix);
    // Quầng sáng đặt sát mặt đường dưới đầu tay vươn đèn
    dp.position.set(x, by - 0.15 + 0.04, z);
    dp.rotation.set(0, yaw, 0);
    dp.updateMatrix();
    pools.setMatrixAt(i, dp.matrix);
  });
  kit.lampLedMeshes.push(leds);
  kit.lampPoolMeshes.push(pools);
  parent.add(poles, heads, leds, pools);
}

// Đèn tín hiệu giao thông tại nút OSM highway=traffic_signals (trụ tay vươn 6,0 m + 3 bóng đỏ/vàng/xanh + đồng hồ đếm ngược + biển chỉ làn xanh)
function buildSignals(kit, parent, list) {
  if (!list.length) return null;
  const n = list.length;
  const poles = new THREE.InstancedMesh(kit.sigPole, kit.sigPoleMat, n);
  const boxes = new THREE.InstancedMesh(kit.sigBox, kit.sigBoxMat, n);
  const timers = new THREE.InstancedMesh(kit.sigTimerGeo, kit.sigBoxMat, n);
  const gantries = new THREE.InstancedMesh(kit.sigGantryGeo, kit.sigGantryMat, n);
  poles.castShadow = boxes.castShadow = true;
  timers.castShadow = gantries.castShadow = false;
  timers.layers.set(LAYER_MAIN_ONLY);
  gantries.layers.set(LAYER_MAIN_ONLY);
  const d = new THREE.Object3D();
  list.forEach(([x, z, yaw], i) => {
    d.position.set(x, 0.15, z);
    d.rotation.set(0, yaw, 0);
    d.updateMatrix();
    poles.setMatrixAt(i, d.matrix);
    boxes.setMatrixAt(i, d.matrix);
    timers.setMatrixAt(i, d.matrix);
    gantries.setMatrixAt(i, d.matrix);
  });
  parent.add(poles, boxes, timers, gantries);
  return buildSignalLights(parent, list);
}

// Nhà chờ xe buýt OSM highway=bus_stop
function buildBusStops(kit, parent, list) {
  if (!list.length) return;
  const n = list.length;
  const frames = new THREE.InstancedMesh(kit.bsFrame, kit.steel, n);
  const roofs = new THREE.InstancedMesh(kit.bsRoof, kit.bsRoofMat, n);
  frames.castShadow = false;
  roofs.castShadow = true;
  const d = new THREE.Object3D();
  list.forEach(([x, z, yaw], i) => {
    d.position.set(x, 0.15, z);
    d.rotation.set(0, yaw, 0);
    d.updateMatrix();
    frames.setMatrixAt(i, d.matrix);
    roofs.setMatrixAt(i, d.matrix);
  });
  parent.add(frames, roofs);
}
// lệch sang bên phải hướng đường một nửa bề rộng + 1 m (lên vỉa hè)
const signalPos = ([x, z, yaw, w, , grp = 0, off = 0]) => { // → [x, z, yaw, nhóm pha, lệch pha]
  const side = w / 2 + 1.0;
  return [x + Math.cos(yaw) * side, z - Math.sin(yaw) * side, yaw, grp, off];
};

// Nhà ống phát sinh (assets/data/nt_gen_houses.bin, 24 byte/căn) → lưới khối hộp theo từng ô, cùng định dạng đỉnh với
// NT_Bld trong GLB (vị trí float32 + màu RGBA8 tuyến tính) để gộp chung một lệnh vẽ mỗi ô.
const srgbToLin8 = (c) => {
  const v = c / 255;
  return Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 255);
};
const SAN_CHO_DAM = [[-557, -1587, 66], [-600, -1640, 50], [-555, -1655, 44]];
function parseGenHouses(buf, palette, tileOf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'NTGH') throw new Error('nt_gen_houses.bin sai định dạng');
  const count = dv.getUint32(6, true);
  const pal = palette.map((h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  });
  const perTile = new Map();
  let off = 10;
  for (let i = 0; i < count; i++, off += 24) {
    const ox = dv.getFloat32(off, true), oz = dv.getFloat32(off + 4, true);
    const ux = dv.getFloat32(off + 8, true), uz = dv.getFloat32(off + 12, true);
    const w = dv.getUint16(off + 16, true) / 100, d = dv.getUint16(off + 18, true) / 100, h = dv.getUint16(off + 20, true) / 100;
    const ci = dv.getUint8(off + 22);
    const nx = uz, nz = -ux; // chiều sâu: vào trong ô phố
    const cx = ox + ux * w * 0.5 + nx * d * 0.5, cz = oz + uz * w * 0.5 + nz * d * 0.5;
    if (SAN_CHO_DAM.some(([x, z, r]) => (cx - x) ** 2 + (cz - z) ** 2 < r * r)) continue; // sân chợ Đầm là sân trống, không có nhà
    const key = tileOf(cx, cz);
    if (!perTile.has(key)) perTile.set(key, []);
    perTile.get(key).push([ox, oz, ux, uz, nx, nz, w, d, h, pal[ci] || pal[0]]);
  }
  return { count, perTile };
}
function genHouseArrays(list, yBase) {
  const n = list.length;
  const pos = new Float32Array(n * 12 * 3);
  const col = new Uint8Array(n * 12 * 4);
  const idx = new Uint32Array(n * 30);
  let v = 0, t = 0;
  for (const [ox, oz, ux, uz, nx, nz, w, d, h, c] of list) {
    const P = [
      [ox, oz], [ox + ux * w, oz + uz * w], [ox + ux * w + nx * d, oz + uz * w + nz * d], [ox + nx * d, oz + nz * d],
    ];
    const wall = [srgbToLin8(c[0]), srgbToLin8(c[1]), srgbToLin8(c[2])];
    const roof = [srgbToLin8(c[0] * 0.62), srgbToLin8(c[1] * 0.62), srgbToLin8(c[2] * 0.62)];
    const v0 = v;
    // 4 đỉnh chân + 4 đỉnh đỉnh tường (màu tường) + 4 đỉnh mái (màu mái)
    for (let k = 0; k < 4; k++) { pos.set([P[k][0], yBase, P[k][1]], v * 3); col.set([...wall, 255], v * 4); v++; }
    for (let k = 0; k < 4; k++) { pos.set([P[k][0], yBase + h, P[k][1]], v * 3); col.set([...wall, 255], v * 4); v++; }
    for (let k = 0; k < 4; k++) { pos.set([P[k][0], yBase + h, P[k][1]], v * 3); col.set([...roof, 255], v * 4); v++; }
    // P ngược chiều kim đồng hồ khi nhìn từ trên xuống → tường (chân a, chân b, đỉnh b) quay mặt ra ngoài; mái quay lên
    for (let k = 0; k < 4; k++) {
      const a = v0 + k, b = v0 + ((k + 1) % 4);
      idx.set([a, b, b + 4, a, b + 4, a + 4], t);
      t += 6;
    }
    idx.set([v0 + 8, v0 + 9, v0 + 10, v0 + 8, v0 + 10, v0 + 11], t);
    t += 6;
  }
  return { pos, col, idx };
}
function mergeInto(mesh, arrays) {
  // gộp lưới nhà phát sinh vào lưới NT_Bld của ô (hoặc tạo mới)
  const g0 = mesh ? mesh.geometry : null;
  const p0 = g0 ? g0.attributes.position : null;
  const c0 = g0 ? g0.attributes.color : null;
  const i0 = g0 ? g0.index : null;
  const n0 = p0 ? p0.count : 0;
  const pos = new Float32Array(n0 * 3 + arrays.pos.length);
  const col = new Uint8Array(n0 * 4 + arrays.col.length);
  const idx = new Uint32Array((i0 ? i0.count : 0) + arrays.idx.length);
  const wall = new Float32Array((n0 + arrays.pos.length / 3) * 4); // nhà OSM để 0 → shader dùng mặt tiền chung
  wall.set(arrays.wall, n0 * 4);
  if (p0) {
    if (p0.array instanceof Float32Array && p0.itemSize === 3) {
      pos.set(p0.array, 0);
    } else {
      for (let i = 0; i < n0; i++) { pos[i * 3] = p0.getX(i); pos[i * 3 + 1] = p0.getY(i); pos[i * 3 + 2] = p0.getZ(i); }
    }
    if (c0 && c0.array instanceof Uint8Array && c0.itemSize === 4) col.set(c0.array, 0);
    else for (let i = 0; i < n0; i++) col.set([200, 190, 175, 255], i * 4);
    idx.set(i0.array, 0);
  }
  pos.set(arrays.pos, n0 * 3);
  col.set(arrays.col, n0 * 4);
  for (let i = 0; i < arrays.idx.length; i++) idx[(i0 ? i0.count : 0) + i] = arrays.idx[i] + n0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('aWall', new THREE.BufferAttribute(wall, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  if (g0) g0.dispose();
  return g;
}

// [HIỆU NĂNG] Mặt đất + khối nhà rút gọn cho ô ở xa (ngoài bán kính vẽ chi tiết): một lưới, một lệnh vẽ mỗi ô.
//  - nhà thật OSM: chép nguyên (cả thành phố chỉ ~22 nghìn tam giác) → đường chân trời khách sạn ven biển giữ đúng
//  - nhà ống phát sinh: gộp theo ô 25 m thành một khối hộp (cao = cao trung bình, diện tích = tổng diện tích nhà, hướng =
//    hướng mặt tiền trung bình)
//  - mặt đất: ô 25 m nào có ≥ 40 % diện tích là đường/vỉa hè/cỏ/cát thì đặt một ô vuông phẳng màu trung bình (biển,
//    sông để trống cho mặt nước bên dưới lộ ra); bỏ qua mặt cầu cao và kè thấp
const FAR_CELL = 25;
const ROAD_FAR_LIN = [0.085, 0.085, 0.09]; // màu nhựa đường nhìn từ xa (tuyến tính, ước tính theo texture nhựa × 1,5)
const LOT_FAR_LIN = [0.5, 0.48, 0.44]; // nền sân/vỉa hè dưới chân nhà (tuyến tính, ước tính)
function farTileGeometry(t, T, geos, yGround) {
  const N = Math.round(T / FAR_CELL);
  const x0 = t.cx - T / 2, z0 = t.cz - T / 2;
  const cellOf = (x, z) => {
    const i = Math.min(N - 1, Math.max(0, Math.floor((x - x0) / FAR_CELL)));
    const j = Math.min(N - 1, Math.max(0, Math.floor((z - z0) / FAR_CELL)));
    return j * N + i;
  };
  // --- mặt đất ---
  const area = new Float32Array(N * N), cr = new Float32Array(N * N), cg = new Float32Array(N * N), cb = new Float32Array(N * N);
  const brPos = [], brCol = [];
  const acc = (geo, fixed, yFilter = true, keepBridge = false) => {
    if (!geo) return;
    const pos = geo.attributes.position, col = geo.attributes.color, idx = geo.index;
    const triN = idx ? idx.count / 3 : pos.count / 3;
    for (let k = 0; k < triN; k++) {
      const a = idx ? idx.getX(k * 3) : k * 3, b = idx ? idx.getX(k * 3 + 1) : k * 3 + 1, c = idx ? idx.getX(k * 3 + 2) : k * 3 + 2;
      const ya = pos.getY(a), yb = pos.getY(b), yc = pos.getY(c);
      const ym = (ya + yb + yc) / 3;
      if (yFilter && (ym > 1.0 || ym < -0.5)) {
        // Giữ lại mặt cầu/lan can/trụ cầu cao (> 1 m) trong lưới xa để cầu Trần Phú/Xóm Bóng không biến mất khi > 1 km
        if (keepBridge && ym > 1.0) {
          const verts = [a, b, c];
          for (let vi = 0; vi < 3; vi++) {
            const id = verts[vi];
            brPos.push(pos.getX(id), pos.getY(id), pos.getZ(id));
            if (fixed) {
              brCol.push(Math.round(fixed[0] * 255), Math.round(fixed[1] * 255), Math.round(fixed[2] * 255), 255);
            } else if (col && col.array instanceof Uint8Array && col.itemSize === 4) {
              brCol.push(col.array[id * 4], col.array[id * 4 + 1], col.array[id * 4 + 2], 255);
            } else {
              brCol.push(190, 186, 178, 255);
            }
          }
        }
        continue;
      }
      const ax = pos.getX(a), az = pos.getZ(a), bx = pos.getX(b), bz = pos.getZ(b), qx = pos.getX(c), qz = pos.getZ(c);
      const ar = Math.abs((bx - ax) * (qz - az) - (qx - ax) * (bz - az)) * 0.5;
      if (ar <= 0) continue;
      const ci = cellOf((ax + bx + qx) / 3, (az + bz + qz) / 3);
      area[ci] += ar;
      if (fixed || !col) {
        const f = fixed || [0.3, 0.3, 0.28];
        cr[ci] += f[0] * ar; cg[ci] += f[1] * ar; cb[ci] += f[2] * ar;
      } else {
        cr[ci] += ((col.getX(a) + col.getX(b) + col.getX(c)) / 3) * ar;
        cg[ci] += ((col.getY(a) + col.getY(b) + col.getY(c)) / 3) * ar;
        cb[ci] += ((col.getZ(a) + col.getZ(b) + col.getZ(c)) / 3) * ar;
      }
    }
  };
  acc(geos.road, ROAD_FAR_LIN, true, true);
  acc(geos.ground, null, true, true);
  // nền dưới chân nhà (lưới mặt đất không phủ chỗ có nhà): mái nhà OSM (diện tích chiếu bằng) + mặt bằng nhà ống
  acc(geos.osm, LOT_FAR_LIN, false);
  for (const h of t.gen || []) {
    const [ox, oz, ux, uz, nx, nz, w, d] = h;
    const ci = cellOf(ox + ux * w * 0.5 + nx * d * 0.5, oz + uz * w * 0.5 + nz * d * 0.5);
    const a = w * d;
    area[ci] += a; cr[ci] += LOT_FAR_LIN[0] * a; cg[ci] += LOT_FAR_LIN[1] * a; cb[ci] += LOT_FAR_LIN[2] * a;
  }
  const ground = [];
  for (let ci = 0; ci < N * N; ci++) {
    if (area[ci] < 0.4 * FAR_CELL * FAR_CELL) continue;
    const i = ci % N, j = Math.floor(ci / N);
    ground.push([x0 + i * FAR_CELL, z0 + j * FAR_CELL, cr[ci] / area[ci], cg[ci] / area[ci], cb[ci] / area[ci]]);
  }
  // --- khối nhà ống gộp ---
  const blocks = new Map();
  for (const h of t.gen || []) {
    const [ox, oz, ux, uz, nx, nz, w, d, hh, c] = h;
    const cx = ox + ux * w * 0.5 + nx * d * 0.5, cz = oz + uz * w * 0.5 + nz * d * 0.5;
    const ci = cellOf(cx, cz);
    let b = blocks.get(ci);
    if (!b) blocks.set(ci, (b = { a: 0, h: 0, x: 0, z: 0, r: 0, g: 0, bl: 0, c2: 0, s2: 0 }));
    const a = w * d;
    b.a += a; b.h += hh * a; b.x += cx * a; b.z += cz * a;
    b.r += c[0] * a; b.g += c[1] * a; b.bl += c[2] * a;
    const ang = Math.atan2(uz, ux) * 2; // góc nhân đôi: mặt tiền hai bên phố (ngược chiều nhau) cộng dồn được
    b.c2 += Math.cos(ang) * a; b.s2 += Math.sin(ang) * a;
  }
  const boxes = [];
  for (const b of blocks.values()) {
    const s = Math.min(FAR_CELL, Math.sqrt(b.a));
    const ang = Math.atan2(b.s2, b.c2) / 2;
    const ux = Math.cos(ang), uz = Math.sin(ang), nx = uz, nz = -ux;
    const cx = b.x / b.a, cz = b.z / b.a;
    boxes.push([cx - ux * s / 2 - nx * s / 2, cz - uz * s / 2 - nz * s / 2, ux, uz, nx, nz, s, s, b.h / b.a,
      [b.r / b.a, b.g / b.a, b.bl / b.a]]);
  }
  const genArr = genHouseArrays(boxes, yGround);
  // --- gộp: nhà OSM + mặt đất + khối nhà ống + cầu cao ---
  const osm = geos.osm;
  const nO = osm ? osm.attributes.position.count : 0, iO = osm && osm.index ? osm.index.count : 0;
  const nG = ground.length * 4, nB = genArr.pos.length / 3, nBr = brPos.length / 3;
  const pos = new Float32Array((nO + nG + nB + nBr) * 3);
  const col = new Uint8Array((nO + nG + nB + nBr) * 4);
  const idx = new Uint32Array(iO + ground.length * 6 + genArr.idx.length + nBr);
  let v = 0, ii = 0;
  if (osm) {
    const p0 = osm.attributes.position, c0 = osm.attributes.color;
    for (let i = 0; i < nO; i++) { pos[i * 3] = p0.getX(i); pos[i * 3 + 1] = p0.getY(i); pos[i * 3 + 2] = p0.getZ(i); }
    if (c0 && c0.array instanceof Uint8Array && c0.itemSize === 4) col.set(c0.array, 0);
    else for (let i = 0; i < nO; i++) col.set([200, 190, 175, 255], i * 4);
    if (osm.index) idx.set(osm.index.array, 0);
    v = nO; ii = iO;
  }
  const yG = yGround - 0.07;
  for (const [gx, gz, r, g, b] of ground) {
    const c8 = [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), 255];
    pos.set([gx, yG, gz, gx + FAR_CELL, yG, gz, gx + FAR_CELL, yG, gz + FAR_CELL, gx, yG, gz + FAR_CELL], v * 3);
    for (let k = 0; k < 4; k++) col.set(c8, (v + k) * 4);
    idx.set([v, v + 2, v + 1, v, v + 3, v + 2], ii); // mặt quay lên
    v += 4; ii += 6;
  }
  pos.set(genArr.pos, v * 3);
  col.set(genArr.col, v * 4);
  for (let i = 0; i < genArr.idx.length; i++) idx[ii + i] = genArr.idx[i] + v;
  v += nB; ii += genArr.idx.length;
  if (nBr > 0) {
    pos.set(brPos, v * 3);
    col.set(brCol, v * 4);
    for (let i = 0; i < nBr; i++) idx[ii + i] = v + i;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

// [HIỆU NĂNG] Bán kính nạp va chạm (m, tính tới mép ô). Không phụ thuộc chế độ đồ họa để vật lý luôn như nhau.
//  - mặt đường/vỉa hè/nhà (trimesh theo ô 500 m): nạp khi mép ô cách xe < 450 m, gỡ khi > 650 m
//  - thân cây/cột đèn (trụ tròn, ô 125 m): nạp < 220 m, gỡ > 320 m. Rapier tốn ~1 µs mỗi va chạm mỗi bước kể cả khi
//    đứng yên: 6.690 trụ cả thành phố từng ngốn ~7 ms mỗi bước vật lý (120 bước/giây) — nguyên nhân giật chính.
// [TỐI ƯU] Bán kính nạp va chạm thu gọn (260 m ~ 8 s chạy ở 120 km/h) → giảm số ô trimesh & trụ đang hoạt động ~50 %,
// giảm mạnh chi phí raycast Rapier (từ ~13 ms xuống thấp hơn nhiều) mà vẫn giữ nguyên vật lý & va chạm quanh xe.
const PHYS_TILE_IN = 260, PHYS_TILE_OUT = 400;
const POST_CELL = 125, PHYS_POST_IN = 140, PHYS_POST_OUT = 220;
const DRAW_HYST = 150, PROP_HYST = 80; // vùng đệm chống nhấp nháy khi chạy qua ranh giới

export async function buildNhaTrangCity({ RAPIER, world, parent, loader, assets = null, asphaltMat, sunDir, waterMaterials, onProgress = () => {} }) {
  const res = await fetch(assetUrl('./assets/data/nt_city.json'));
  const data = await res.json();
  const group = new THREE.Group();
  group.name = 'NT_City_OSM';
  parent.add(group);

  let shopTex = null;
  let zoneMaskTex = null;
  if (assets) {
    [shopTex, zoneMaskTex] = await Promise.all([
      assets.loadTexture('./assets/textures/NT_Shops_Color.ktx2', {
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        anisotropy: 4,
        minFilter: THREE.LinearMipmapLinearFilter,
      }),
      assets.loadTexture('./assets/textures/NT_ZoneMask.png', {
        colorSpace: THREE.NoColorSpace,
        flipY: false,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      }),
    ]);
  } else {
    const texLoader = new THREE.TextureLoader();
    zoneMaskTex = texLoader.load(assetUrl('./assets/textures/NT_ZoneMask.png'));
    zoneMaskTex.colorSpace = THREE.NoColorSpace;
    zoneMaskTex.flipY = false;
    zoneMaskTex.wrapS = zoneMaskTex.wrapT = THREE.ClampToEdgeWrapping;
    zoneMaskTex.minFilter = THREE.LinearFilter;
    zoneMaskTex.magFilter = THREE.LinearFilter;
  }

  const mats = {
    NT_Road: makeRoadMaterial(asphaltMat),
    NT_Ground: makeGroundMaterial(),
    NT_Building: makeBuildingMaterial(shopTex, zoneMaskTex, [-4021.1, 1963.4, -3478.1, 2827.3]),
  };
  mats.NT_Road.name = 'NT_Road';
  mats.NT_Ground.name = 'NT_Ground';

  // Bản đồ khu thương mại đọc bằng JS (cùng ảnh shader dùng) để không lắp mái hiên đè lên biển hiệu cửa hàng
  let zonePx = null;
  try {
    const im = zoneMaskTex.image, cv = document.createElement('canvas');
    cv.width = im.width; cv.height = im.height;
    const cx2 = cv.getContext('2d', { willReadFrequently: true });
    cx2.drawImage(im, 0, 0);
    zonePx = { d: cx2.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height };
  } catch { /* thiếu ảnh thì coi như khu dân cư */ }
  const zoneIsCommercial = (x, z) => {
    if (!zonePx) return false;
    const i = Math.min(zonePx.w - 1, Math.max(0, Math.floor(((x + 4021.1) / 5984.5) * zonePx.w)));
    const j = Math.min(zonePx.h - 1, Math.max(0, Math.floor(((z + 3478.1) / 6305.4) * zonePx.h)));
    return zonePx.d[(j * zonePx.w + i) * 4] > 71;
  };

  const stats = { tiles: 0, tris: 0, colliders: 0, genHouses: 0, osmBuildings: data.stats.osm_buildings };
  const T = data.tile_size;
  const bx0 = data.bbox.x0 - data.bbox.ring, bz1 = data.bbox.z1 + data.bbox.ring; // góc tây–nam của lưới ô
  const tileOf = (x, z) => `nt_city_${String(Math.floor((x - bx0) / T)).padStart(2, '0')}_${String(Math.floor((bz1 - z) / T)).padStart(2, '0')}.glb`;

  // Bảng ô: mỗi ô giữ lưới gần (chi tiết), lưới xa (rút gọn), nhóm cây/đèn, danh sách va chạm đang nạp
  const tiles = new Map();
  const nearGroup = new THREE.Group(); nearGroup.name = 'NT_Tiles';
  const farGroup = new THREE.Group(); farGroup.name = 'NT_TilesFar';
  const props = new THREE.Group(); props.name = 'NT_Props';
  group.add(nearGroup, farGroup, props);
  const getTile = (file) => {
    let t = tiles.get(file);
    if (t) return t;
    const m = /nt_city_(\d+)_(\d+)\.glb/.exec(file);
    const ix = +m[1], iz = +m[2];
    const cx = bx0 + (ix + 0.5) * T, cz = bz1 - (iz + 0.5) * T;
    const root = new THREE.Group();
    root.name = file;
    root.visible = false;
    nearGroup.add(root);
    t = { file, cx, cz, x0: cx - T / 2, x1: cx + T / 2, z0: cz - T / 2, z1: cz + T / 2, root, road: null, ground: null, bld: null,
      gen: null, genBuilt: false, far: null, props: null, park: [], near: false, propsOn: false, colliders: null };
    tiles.set(file, t);
    return t;
  };
  const rectDist = (t, x, z) => Math.hypot(Math.max(t.x0 - x, 0, x - t.x1), Math.max(t.z0 - z, 0, z - t.z1));

  let done = 0;
  const loadOne = (td) =>
    new Promise((resolve, reject) => {
      loader.load(assetUrl(`./assets/models/${td.file}`), (gltf) => {
        const t = getTile(td.file);
        const meshes = [];
        gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
        for (const o of meshes) {
          const kind = o.name;
          o.material = kind === 'NT_Road' ? mats.NT_Road : kind === 'NT_Ground' ? mats.NT_Ground : mats.NT_Building;
          o.receiveShadow = true;
          o.castShadow = kind === 'NT_Bld' || kind === 'NT_Gen';
          o.userData.osmKind = kind; // NT_Bld = nhà thật OSM (+ nhà ống phát sinh gộp vào khi ô được nạp gần)
          o.removeFromParent();
          o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); // toạ độ đỉnh đã là toạ độ thế giới
          t.root.add(o);
          if (kind === 'NT_Road') t.road = o;
          else if (kind === 'NT_Ground') t.ground = o;
          else t.bld = o;
          stats.tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
        }
        stats.tiles++;
        done++;
        if (done % 8 === 0) onProgress(18 + Math.round((done / data.tiles.length) * 30), `Đang nạp khuôn phố Nha Trang (OSM) ${done}/${data.tiles.length} ô...`);
        resolve();
      }, undefined, reject);
    });
  const genReq = fetch(assetUrl(`./assets/data/${data.gen_houses.file}`)).then((r) => r.arrayBuffer());
  await Promise.all(data.tiles.map(loadOne));

  // Nhà ống phát sinh: chỉ đọc danh sách theo ô. Lưới chi tiết dựng khi ô lần đầu vào bán kính vẽ gần (dàn ra từng ô
  // một mỗi khung hình) thay vì dựng cả 53 nghìn căn lúc mở game.
  onProgress(48, 'Đang chia dãy nhà ống theo ô (lấp chỗ OSM chưa vẽ nhà)...');
  const gen = parseGenHouses(await genReq, data.gen_houses.palette_srgb, tileOf);
  stats.genHouses = gen.count;
  let bayThem = [];
  try { // nhà mặt đường Trần Phú (src/mat_pho.js)
    const gan = timDuong(data.road_names['Trần Phú']); stats.nhaXoay = xoayRaPho(gen.perTile, gan);
    const [hero, poi] = await Promise.all(['nt_hero_facades', 'nt_real_pois'].map((f) => fetch(assetUrl(`./assets/data/${f}.json`)).then((r) => r.json())));
    const geos = [], ganDuong = []; for (const t of tiles.values()) if (t.bld) { const b = t.bld.geometry; b.computeBoundingBox(); if (gan(t.cx, t.cz).d < T) geos.push(b); }
    for (const l of gen.perTile.values()) for (const g of l) if (gan(g[0], g[1]).d < 75) ganDuong.push(g);
    const chan = (x, z) => ganDuong.some((g) => { const dx = x - g[0], dz = z - g[1], u = dx * g[2] + dz * g[3], n = dx * g[4] + dz * g[5]; return u > 0 && u < g[6] && n > 0 && n < g[7]; });
    const congSo = (x, z) => { if (!zonePx) return false; const i = Math.floor(((x + 4021.1) / 5984.5) * zonePx.w), j = Math.floor(((z + 3478.1) / 6305.4) * zonePx.h); return zonePx.d[(j * zonePx.w + i) * 4 + 2] > 81; };
    const tranh = (x, z) => congSo(x, z) || poi.landmarks.some((l) => { const c = Math.cos(l.yaw), s = Math.sin(l.yaw), dx = x - l.x, dz = z - l.z; return Math.abs(dx * c - dz * s) < l.w / 2 + 3 && Math.abs(dx * s + dz * c) < l.d / 2 + 3; });
    const r = lapTuong({ geos, bays: hero.bays, gan, tranh, chan }); bayThem = r.bays; stats.nhaOp = r.nha.length; stats.bayThem = bayThem.length;
    for (const g of r.nha) { const k = tileOf(g[0] + g[4] * 2.5, g[1] + g[5] * 2.5); if (!gen.perTile.has(k)) gen.perTile.set(k, []); gen.perTile.get(k).push(g); }
  } catch (e) { console.warn('Không lắp được mặt phố Trần Phú:', e); }
  for (const [file, list] of gen.perTile) getTile(file).gen = list;
  const fronts = new HouseFronts({ parent: group, perTile: gen.perTile, yBase: data.heights.ground, toLin8: srgbToLin8, isCommercial: zoneIsCommercial });
  const ensureNear = (t) => {
    if (t.genBuilt) return;
    t.genBuilt = true;
    if (!t.gen || !t.gen.length) return;
    const arrays = genHouseArraysDetailed(t.gen, data.heights.ground, srgbToLin8);
    if (t.bld) {
      t.bld.geometry = mergeInto(t.bld, arrays);
    } else {
      t.bld = new THREE.Mesh(mergeInto(null, arrays), mats.NT_Building);
      t.bld.name = 'NT_Bld';
      t.bld.receiveShadow = true;
      t.bld.castShadow = true;
      t.root.add(t.bld);
      t.bld.updateMatrixWorld(true);
    }
    t.bld.userData.genHouses = t.gen.length; // số nhà phát sinh đã gộp vào ô này
    // Bồn nước inox Sơn Hà sân thượng (~16% nhà ống >= 2 tầng, 1 draw call / ô, chỉ camera chính)
    const tanks = [];
    for (let i = 0; i < t.gen.length; i++) {
      const gh = t.gen[i];
      const [ox, oz, ux, uz, nx, nz, w, d, h] = gh;
      if (h < 6.0 || w < 3.4 || d < 4.5) continue;
      if (((Math.imul(i + 17, 2654435761) >>> 0) % 100) >= 16) continue;
      tanks.push([ox + ux * w * 0.5 + nx * d * 0.62, data.heights.ground + h, oz + uz * w * 0.5 + nz * d * 0.62, Math.atan2(uz, ux)]);
    }
    if (tanks.length && kit.waterTank) {
      const tm = new THREE.InstancedMesh(kit.waterTank, kit.tankMat, tanks.length);
      tm.name = 'NT_WaterTanks';
      tm.castShadow = false;
      tm.receiveShadow = false;
      tm.layers.set(LAYER_MAIN_ONLY);
      const td = new THREE.Object3D();
      tanks.forEach(([tx, ty, tz, ry], k) => {
        td.position.set(tx, ty, tz);
        td.rotation.set(0, ry, 0);
        td.updateMatrix();
        tm.setMatrixAt(k, td.matrix);
      });
      t.root.add(tm);
    }
    t.gen = null;
  };

  // Lưới xa của từng ô (dùng NT_Ground thay NT_Building để cầu ở xa >750 m KHÔNG bị sơn thành mái tôn xanh/đỏ!)
  // Gộp 3 × 3 ô một lưới (~60 lệnh vẽ → ~8); ô nào đang hiện bản gần thì bỏ tam giác của nó ra khỏi danh sách.
  const farBlocks = new Map();
  for (const t of tiles.values()) {
    const geo = farTileGeometry(t, T, { road: t.road?.geometry, ground: t.ground?.geometry, osm: t.bld?.geometry }, data.heights.ground);
    if (!geo.index.count) { geo.dispose(); continue; }
    const m = /_(\d+)_(\d+)\.glb/.exec(t.file), key = `${Math.floor(m[1] / 3)}_${Math.floor(m[2] / 3)}`;
    if (!farBlocks.has(key)) farBlocks.set(key, []);
    farBlocks.get(key).push([t, geo]);
  }
  const farDirty = new Set();
  for (const [key, list] of farBlocks) {
    const geo = mergeGeometries(list.map((q) => q[1]), false), src = geo.index.array.slice();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mats.NT_Ground), parts = [];
    mesh.name = 'NT_Far_' + key;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.layers.set(LAYER_MAIN_ONLY); // không vẽ trong gương, không đổ bóng
    let at = 0;
    for (const [t, g] of list) {
      const part = { at, n: g.index.count, on: true };
      at += part.n; parts.push(part); g.dispose();
      t.far = { set visible(v) { if (part.on !== v) { part.on = v; farDirty.add(block); } }, get visible() { return part.on; } };
    }
    const block = { rebuild() {
      let k = 0;
      for (const p of parts) if (p.on) { geo.index.array.set(src.subarray(p.at, p.at + p.n), k); k += p.n; }
      geo.index.needsUpdate = true; geo.setDrawRange(0, k); mesh.visible = k > 0;
    } };
    farGroup.add(mesh);
  }

  // Mặt biển + sông hồ (một lưới, shader nước sẵn có; toạ độ cục bộ x/bắc như PlaneGeometry cũ)
  const waterGltf = await new Promise((resolve, reject) => loader.load(assetUrl('./assets/models/nt_city_water.glb'), resolve, undefined, reject));
  const oceanMat = createWaterShaderMaterial({ shallow: 0x1e969e, deep: 0x0b4368, skyTint: 0xb7dcf2, waveAmp: 0.08, sunDir, coastalNT: true });
  waterMaterials.push(oceanMat);
  const farLand = [];
  waterGltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'NT_FarLand') {
      // đất liền ngoài vành (theo DEM Copernicus), phẳng, thấp hơn địa hình xa nt_vista
      o.material = mats.NT_Ground;
      o.receiveShadow = true;
      farLand.push(o);
    } else {
      o.material = oceanMat;
      o.userData.ignoreGTAO = true;
    }
  });
  const water = waterGltf.scene;
  water.rotation.x = -Math.PI / 2;
  water.position.y = data.heights.water;
  water.name = 'NT_Water';
  group.add(water);
  water.updateMatrixWorld(true);
  for (const o of farLand) if (addTrimeshCollider(RAPIER, world, o.geometry, o.matrixWorld)) stats.colliders++; // vĩnh viễn (1 lưới)

  // Cây, đèn, đèn tín hiệu, biển tên đường theo ô (instanced: vài lệnh vẽ mỗi ô)
  const kit = makePropKit();
  const streetSigns = data.street_signs || [];
  const signAtlas = makeStreetSignAtlas(streetSigns);
  if (signAtlas) {
    kit.signPlateMat = signAtlas.mat;
    signAtlas.mat.onBeforeCompile = (sh) => addHeadlightRetro(sh, 'diffuseColor.rgb * 0.30');
    signAtlas.mat.customProgramCacheKey = () => 'ntStreetName1';
  }
  const trafficSigns = [...(data.traffic_signs || []), ...(data.extra_signs || [])];
  const dirSigns = data.dir_signs || [];
  const dirKit = dirSigns.length ? makeDirSignKit(dirSigns, addHeadlightRetro) : null;
  const trafficKit = trafficSigns.length ? makeTrafficSignKit(addHeadlightRetro) : null;
  const perTile = new Map();
  const bucket = (x, z) => {
    const f = tileOf(x, z);
    let b = perTile.get(f);
    if (!b) perTile.set(f, (b = { palms: [], trees: [], park: [], lamps: [], signals: [], busStops: [], signs: [], traffic: [], dir: [] }));
    return b;
  };
  data.palms.forEach(([x, z, s], i) => bucket(x, z).palms.push([x, z, s, i]));
  data.trees.forEach((tr) => bucket(tr[0], tr[1]).trees.push(tr));
  (data.trees_park || []).forEach((tr) => bucket(tr[0], tr[1]).park.push(tr));
  data.lamps.forEach((l) => bucket(l[0], l[1]).lamps.push(l));
  data.signals.forEach((s) => { const p = signalPos(s); bucket(p[0], p[1]).signals.push(p); });
  (data.bus_stops || []).forEach((bs) => bucket(bs[0], bs[1]).busStops.push(bs));
  streetSigns.forEach((sg) => bucket(sg[0], sg[1]).signs.push(sg));
  trafficSigns.forEach((sg) => bucket(sg[0], sg[1]).traffic.push(sg));
  dirSigns.forEach((sg) => bucket(sg[0], sg[1]).dir.push(sg));
  const decals = makeRoadDecals({ roadNames: data.road_names, bridges: data.bridges, tileOf, roadUniforms: mats.NT_Road.userData.roadUniforms, addHeadlightRetro, layer: LAYER_MAIN_ONLY });
  for (const [file, b] of perTile) {
    const t = getTile(file);
    const g = new THREE.Group();
    g.name = 'NT_Props_' + file;
    g.visible = false;
    // Cây (src/trees_nt.js): cây công viên không đổ bóng và không vẽ trong gương
    const palms = buildCoconutPalms(kit.trees, g, b.palms);
    const street = buildStreetTrees(kit.trees, g, b.trees);
    const park = buildStreetTrees(kit.trees, g, b.park, { castShadow: false, layer: LAYER_MAIN_ONLY, oneSpecies: true });
    t.park = park ? park.meshes : [];
    t.lod = [palms, street, park].filter(Boolean);
    buildLamps(kit, g, b.lamps);
    t.signals = buildSignals(kit, g, b.signals);
    buildBusStops(kit, g, b.busStops);
    decals.build(file, g);
    if (trafficKit) buildTrafficSigns(trafficKit, g, b.traffic, data.heights.ground, LAYER_MAIN_ONLY);
    if (dirKit) buildDirSigns(dirKit, g, b.dir, data.heights.ground, LAYER_MAIN_ONLY);
    if (signAtlas && b.signs.length) buildStreetSigns(kit, signAtlas.uvMap, g, b.signs);
    props.add(g);
    t.props = g;
  }
  // ram dốc ở đầu vạch sang đường (chỉ để nhìn, không va chạm)
  const rampsByTile = new Map();
  for (const r of data.curb_ramps || []) { const f = tileOf(r[0], r[1]); if (!rampsByTile.has(f)) rampsByTile.set(f, []); rampsByTile.get(f).push(r); }
  for (const [file, list] of rampsByTile) {
    const t = getTile(file), o = new THREE.Mesh(buildCurbRamps(list), mats.NT_Ground);
    o.name = 'NT_CurbRamps'; o.receiveShadow = true; o.layers.set(LAYER_MAIN_ONLY);
    if (!t.props) { t.props = new THREE.Group(); t.props.visible = false; props.add(t.props); }
    t.props.add(o);
  }

  // va chạm thân cây/cột đèn (trụ tròn tĩnh): chỉ ghi danh sách theo ô 125 m, tạo khi xe tới gần (xem streamPhysics)
  const postCells = new Map();
  const addPost = (x, z, r, h) => {
    const key = `${Math.floor(x / POST_CELL)},${Math.floor(z / POST_CELL)}`;
    let c = postCells.get(key);
    if (!c) postCells.set(key, (c = { i: Math.floor(x / POST_CELL), j: Math.floor(z / POST_CELL), list: [], colliders: null }));
    c.list.push([x, z, r, h]);
  };
  data.palms.forEach(([x, z, s]) => addPost(x, z, 0.2 * s, 6));
  data.trees.forEach(([x, z, s]) => addPost(x, z, 0.24 * s, 3));
  (data.trees_park || []).forEach(([x, z, s]) => addPost(x, z, 0.24 * s, 3));
  data.lamps.forEach(([x, z, , y]) => { if (y === undefined || y < 1.0) addPost(x, z, 0.1, 6); });
  data.signals.forEach((s) => { const [x, z] = signalPos(s); addPost(x, z, 0.11, 5.2); });
  (data.bus_stops || []).forEach(([x, z]) => addPost(x, z, 0.25, 2.2));
  streetSigns.forEach(([x, z]) => addPost(x, z, 0.06, 3.0));
  trafficSigns.forEach(([x, z]) => addPost(x, z, 0.06, 3.0));
  for (const [x, z, yaw, w] of dirSigns) for (const k of [-0.32, 0.32]) addPost(x + k * w * Math.cos(yaw), z - k * w * Math.sin(yaw), 0.07, 3.0);

  // Thành phố đứng yên: tính ma trận một lần rồi khỏi duyệt lại mỗi khung hình
  group.updateMatrixWorld(true);
  group.matrixWorldAutoUpdate = false;

  // ---------------- [HIỆU NĂNG] nạp/ẩn theo vị trí ----------------
  const cfg = { drawRadius: 1000, propRadius: 500, parkTrees: true };
  const nearQueue = [];
  let genMaxMs = 0; // lâu nhất một lần dựng lưới nhà ống của một ô (ms), để theo dõi giật
  const tileList = [...tiles.values()];
  const applyVis = (t) => {
    const showNear = t.near && t.genBuilt;
    t.root.visible = showNear;
    if (t.far) t.far.visible = !showNear;
    if (t.props) t.props.visible = showNear && t.propsOn;
    for (const m of t.park) { m.userData.off = !cfg.parkTrees; m.visible = cfg.parkTrees && m.count > 0; }
  };
  // camPos: vị trí camera (xz). Gọi mỗi khung hình: rẻ (93 ô).
  const updateVisibility = (camPos, flush = false) => {
    const R = cfg.drawRadius, PR = cfg.propRadius;
    for (const t of tileList) {
      const d = rectDist(t, camPos.x, camPos.z);
      const near = t.near ? d < R + DRAW_HYST : d < R;
      const propsOn = t.propsOn ? d < PR + PROP_HYST : d < PR;
      if (near !== t.near || propsOn !== t.propsOn) {
        t.near = near;
        t.propsOn = propsOn;
        if (near && !t.genBuilt && !nearQueue.includes(t)) nearQueue.push(t);
        applyVis(t);
      }
      t._d = d;
      // cây gần dùng bản chi tiết, xa dùng bản nhẹ
      if (t.lod && t.near && t.propsOn) for (const set of t.lod) updateTreeLOD(set, camPos.x, camPos.z);
    }
    // dựng lưới nhà ống chi tiết: ô gần nhất trước, mỗi khung một ô (flush: dựng hết ngay, dùng khi dịch chuyển)
    if (nearQueue.length) {
      nearQueue.sort((a, b) => a._d - b._d);
      let n = flush ? nearQueue.length : 1;
      while (n-- > 0 && nearQueue.length) {
        const t = nearQueue.shift();
        if (!t.near) continue;
        const t0 = performance.now();
        ensureNear(t);
        genMaxMs = Math.max(genMaxMs, performance.now() - t0);
        applyVis(t);
      }
    }
    if (farDirty.size) { for (const b of farDirty) b.rebuild(); farDirty.clear(); }
  };

  // Va chạm theo vị trí xe. budget: số ô trimesh được tạo trong một lần gọi (dàn ra nhiều khung để không giật).
  const phys = { tiles: 0, posts: 0, lastX: Infinity, lastZ: Infinity, pending: false, lastMs: 0, maxMs: 0 };
  const loadedPosts = new Set();
  const buildTileColliders = (t) => {
    const t0 = performance.now();
    ensureNear(t); // va chạm nhà cần lưới nhà ống chi tiết
    applyVis(t);
    t.colliders = [];
    for (const o of [t.road, t.ground, t.bld]) {
      if (!o) continue;
      const c = addTrimeshCollider(RAPIER, world, o.geometry, o.matrixWorld);
      if (c) t.colliders.push(c);
    }
    phys.tiles++;
    phys.lastMs = performance.now() - t0;
    phys.maxMs = Math.max(phys.maxMs, phys.lastMs);
  };
  const dropTileColliders = (t) => {
    for (const c of t.colliders) world.removeCollider(c, false);
    t.colliders = null;
    phys.tiles--;
  };
  const streamPhysics = (pos, budget = 1) => {
    const x = pos.x, z = pos.z;
    if (!phys.pending && Math.abs(x - phys.lastX) < 4 && Math.abs(z - phys.lastZ) < 4) return;
    phys.lastX = x; phys.lastZ = z;
    const want = [];
    for (const t of tileList) {
      if (!t.road && !t.ground && !t.bld && !t.gen) continue;
      const d = rectDist(t, x, z);
      if (t.colliders) { if (d > PHYS_TILE_OUT) dropTileColliders(t); }
      else if (d < PHYS_TILE_IN) want.push([d, t]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < Math.min(budget, want.length); k++) buildTileColliders(want[k][1]);
    phys.pending = want.length > budget;
    // trụ cây/cột đèn: tạo/gỡ cả ô 125 m một lúc (vài chục trụ, không cần BVH nên rất nhanh)
    for (const key of loadedPosts) {
      const c = postCells.get(key);
      const dx = Math.max(c.i * POST_CELL - x, 0, x - (c.i + 1) * POST_CELL), dz = Math.max(c.j * POST_CELL - z, 0, z - (c.j + 1) * POST_CELL);
      if (Math.hypot(dx, dz) > PHYS_POST_OUT) {
        for (const col of c.colliders) world.removeCollider(col, false);
        phys.posts -= c.colliders.length;
        c.colliders = null;
        loadedPosts.delete(key);
      }
    }
    const i0 = Math.floor((x - PHYS_POST_IN) / POST_CELL), i1 = Math.floor((x + PHYS_POST_IN) / POST_CELL);
    const j0 = Math.floor((z - PHYS_POST_IN) / POST_CELL), j1 = Math.floor((z + PHYS_POST_IN) / POST_CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = `${i},${j}`;
      const c = postCells.get(key);
      if (!c || c.colliders) continue;
      const dx = Math.max(i * POST_CELL - x, 0, x - (i + 1) * POST_CELL), dz = Math.max(j * POST_CELL - z, 0, z - (j + 1) * POST_CELL);
      if (Math.hypot(dx, dz) > PHYS_POST_IN) continue;
      c.colliders = c.list.map(([px, pz, r, h]) =>
        world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(px, 0.15 + h / 2, pz).setFriction(0.8)));
      phys.posts += c.colliders.length;
      loadedPosts.add(key);
    }
  };

  // Tra tên đường gần nhất (cho HUD): lưới băm 50 m các đoạn đường chính
  const segGrid = new Map();
  const cell = 50;
  for (const [name, lines] of Object.entries(data.road_names || {})) {
    const rules = data.road_rules?.[name];
    for (const [li, pts] of lines.entries()) {
      const [limit, ow] = rules?.[li] || [50, 0];
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const minx = Math.floor(Math.min(ax, bx) / cell) - 1, maxx = Math.floor(Math.max(ax, bx) / cell) + 1;
        const minz = Math.floor(Math.min(az, bz) / cell) - 1, maxz = Math.floor(Math.max(az, bz) / cell) + 1;
        for (let gx = minx; gx <= maxx; gx++) for (let gz = minz; gz <= maxz; gz++) {
          const key = gx * 100003 + gz;
          if (!segGrid.has(key)) segGrid.set(key, []);
          segGrid.get(key).push([ax, az, bx, bz, name, limit, ow]);
        }
      }
    }
  }
  // Đường gần nhất: { name, limit (km/h), oneway: 1|0|-1 theo chiều nét, dx, dz }. `dirX, dirZ` (hướng xe, đơn vị) giúp chọn
  // đúng chiều trên đường đôi và đúng đường ở giao lộ.
  const roadInfo = (x, z, dirX = 0, dirZ = 0) => {
    const segs = segGrid.get(Math.floor(x / cell) * 100003 + Math.floor(z / cell));
    if (!segs) return null;
    let best = null, bd = 30 * 30;
    for (const s of segs) {
      const [ax, az, bx, bz] = s;
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
      const ex = ax + dx * t - x, ez = az + dz * t - z;
      let d2 = ex * ex + ez * ez;
      if (d2 >= 900) continue;
      if (dirX || dirZ) d2 += 60 * (1 - Math.abs((dx * dirX + dz * dirZ) / Math.sqrt(L2)));
      if (d2 < bd) { bd = d2; best = s; }
    }
    if (!best) return null;
    const L = Math.hypot(best[2] - best[0], best[3] - best[1]) || 1;
    return { name: best[4], limit: best[5], oneway: best[6], dx: (best[2] - best[0]) / L, dz: (best[3] - best[1]) / L, dist: Math.sqrt(bd) };
  };
  const nearestRoad = (x, z) => roadInfo(x, z)?.name || null;

  const bb = data.bbox;
  return {
    group,
    data,
    bayThem,
    stats,
    shared: { mats, kit, shopTex, makeBuildingMaterial, buildLamps, srgbToLin8 }, // khu khác (chợ đêm Đà Lạt) dùng chung vật liệu
    spawn: data.spawn,
    landmarks: Object.fromEntries((data.landmarks || []).map((m) => [m.key, m])),
    // vùng Nha Trang (khung dữ liệu + vành), dùng để bật/tắt núi xa và chú thích OSM
    contains: (x, z) => x > bb.x0 - bb.ring - 4000 && x < bb.x1 + 30000 && z > bb.z0 - bb.ring - 30000 && z < bb.z1 + bb.ring + 30000,
    nearestRoad,
    roadInfo,
    setNight(isNight) {
      kit.lampHeadMat.emissiveIntensity = isNight ? 7 : 0; // đủ sáng để toả quầng
      kit.lampPoolMat.opacity = isNight ? 0.54 : 0.0;
      for (const lm of kit.lampLedMeshes) lm.visible = !!isNight;
      for (const pm of kit.lampPoolMeshes) pm.visible = !!isNight;
      if (kit.signPlateMat) kit.signPlateMat.emissiveIntensity = isNight ? 0.18 : 0;
      if (mats.NT_Building.userData.facadeUniforms) mats.NT_Building.userData.facadeUniforms.uNight.value = isNight ? 1.0 : 0.0;
      if (mats.NT_Road.userData.roadUniforms) mats.NT_Road.userData.roadUniforms.uNight.value = isNight ? 1.0 : 0.0;
    },
    setTimeLighting({ isNight, isSunset, sunDir, sunCol }) {
      const ru = mats.NT_Road.userData.roadUniforms;
      if (!ru) return;
      if (isNight !== undefined) ru.uNight.value = isNight ? 1.0 : 0.0;
      if (isSunset !== undefined) ru.uSunset.value = isSunset ? 1.0 : 0.0;
      if (sunDir) ru.uSunDir.value.copy(sunDir);
      if (sunCol) ru.uSunCol.value.copy(sunCol);
    },
    // Cây của công trình (quảng trường, đồi Tháp Bà): trees [x, z, cỡ, cao độ?], palms [x, z, cỡ]; ẩn/hiện + xa/gần theo ô như cây phố
    addTrees(trees = [], palms = []) {
      const by = new Map(), at = (x, z) => { const f = tileOf(x, z); if (!by.has(f)) by.set(f, { t: [], p: [] }); return by.get(f); };
      trees.forEach((q) => at(q[0], q[1]).t.push(q));
      palms.forEach((q, i) => at(q[0], q[1]).p.push([...q, i]));
      for (const [file, b] of by) {
        const t = getTile(file);
        if (!t.props) { t.props = new THREE.Group(); t.props.visible = false; props.add(t.props); }
        t.lod = [...(t.lod || []), buildStreetTrees(kit.trees, t.props, b.t), buildCoconutPalms(kit.trees, t.props, b.p)].filter(Boolean);
        applyVis(t);
      }
    },
    // [HIỆU NĂNG] gọi mỗi khung hình: ẩn/hiện ô theo camera, nạp/gỡ va chạm theo xe
    update(camPos, carPos) {
      if (camPos) { updateVisibility(camPos); fronts.update(camPos); }
      if (carPos) streamPhysics(carPos, 1);
    },
    streamPhysics,
    // dịch chuyển: nạp đủ va chạm + lưới gần quanh điểm đích NGAY (trước khi đặt xe) để xe không rơi
    prepareAt(x, z) {
      const p = { x, z };
      updateVisibility(p, true);
      fronts.update(p, 99);
      phys.pending = true;
      streamPhysics(p, Infinity);
      if (world.updateSceneQueries) world.updateSceneQueries();
    },
    fronts,
    setQuality({ drawRadius, propRadius, parkTrees }) {
      if (drawRadius) {
        const fr = drawRadius <= 560 ? 80 : drawRadius <= 800 ? 130 : drawRadius <= 1300 ? 180 : 230;
        fronts.setRadius(fr);
        fronts.temporal = drawRadius > 560; // mức Thấp không có TAA → nhiễu đứng yên
        if (mats.NT_Building.userData.facadeUniforms) mats.NT_Building.userData.facadeUniforms.uFrontR.value = fr;
      }
      if (drawRadius) {
        cfg.drawRadius = drawRadius;
        this._wetCap = drawRadius <= 560 ? 0.0 : (drawRadius >= 1100 ? 1.0 : 0.78);
        if (mats.NT_Road.userData.roadUniforms) {
          mats.NT_Road.userData.roadUniforms.uWet.value = this._wetCap * (this._weatherWet !== undefined ? this._weatherWet : 0.72);
        }
      }
      if (propRadius) cfg.propRadius = propRadius;
      if (parkTrees !== undefined) cfg.parkTrees = parkTrees;
      for (const t of tileList) applyVis(t);
    },
    setWetness(w, rain = 0.0, timeSec = 0.0, sunMul = 1.0) {
      this._weatherWet = Math.max(0, Math.min(1, w));
      groundWet.value = Math.max(0, Math.min(1, (w - 0.25) / 0.55));
      const ru = mats.NT_Road.userData.roadUniforms;
      if (ru) {
        const cap = this._wetCap !== undefined ? this._wetCap : 0.92;
        ru.uWet.value = cap * this._weatherWet;
        ru.uSunMul.value = sunMul;
        if (ru.uRain) ru.uRain.value = Math.max(0, Math.min(1, rain));
        if (ru.uTime) ru.uTime.value = timeSec;
      }
      // Tăng quầng sương sáng nhẹ dưới chao đèn đường ban đêm khi trời mưa
      if (kit.lampPoolMat && kit.lampPoolMeshes.length && kit.lampPoolMeshes[0].visible) {
        kit.lampPoolMat.opacity = 0.54 + Math.min(0.24, rain * 0.24);
      }
    },
    setRoadReflection(tex, strength = 0.0, bufW = 1280, bufH = 720) {
      const ru = mats.NT_Road.userData.roadUniforms;
      if (!ru) return;
      ru.uReflMap.value = tex || null;
      ru.uHasRefl.value = tex ? Math.max(0, Math.min(1, strength)) : 0.0;
      if (ru.uReflScreen) ru.uReflScreen.value.set(Math.max(1, bufW), Math.max(1, bufH));
    },
    setWind(timeSec = 0, amp = 0.35) {
      if (kit.windUniforms) {
        kit.windUniforms.uWindTime.value = timeSec;
        kit.windUniforms.uWindAmp.value = amp;
      }
    },
    getReflectHideList() {
      const list = [water];
      for (const t of tileList) {
        if (!t.near) continue;
        if (t.road) list.push(t.road);
        if (t.props) list.push(t.props);
      }
      return list;
    },
    updateSignals(timeSec) {
      for (const t of tileList) if (t.signals && t.near && t.propsOn) t.signals.update(timeSec);
    },
    streamStats() {
      let near = 0, propsOn = 0;
      for (const t of tileList) { if (t.near) near++; if (t.near && t.propsOn) propsOn++; }
      return { tiles: tileList.length, near, propsOn, colTiles: phys.tiles, posts: phys.posts,
        colBuildMaxMs: +phys.maxMs.toFixed(1), genBuildMaxMs: +genMaxMs.toFixed(1) };
    },
  };
}
