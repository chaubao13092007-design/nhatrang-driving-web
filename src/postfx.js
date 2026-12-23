import { MotionBlurPass } from './motion_blur.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PostChain, ORDER } from './core/post_chain.js';
import { TAAPass } from './taa_pass.js';
import { AtmospherePass } from './atmosphere_pass.js';
import { FSR1 } from './fsr1_pass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Cinematic colour grading + subtle directional sun atmospheric glare (linear HDR space, before AgX)
const GradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.06 },
    uShadowTint: { value: new THREE.Vector3(0.96, 0.99, 1.05) },
    uHighlightTint: { value: new THREE.Vector3(1.05, 1.01, 0.95) },
    uVignette: { value: 0.30 },
    uExposure: { value: 1.0 },
    tAdapt: { value: null }, // 1 điểm ảnh: hệ số phơi sáng tự động
    uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
    uSunGlare: { value: 0.0 },
    uSunColor: { value: new THREE.Color(0xffd7a0) },
    uAspect: { value: 1.777 },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uSharpen: { value: 0.18 },
    uSpeedFrac: { value: 0.0 },
    uImpactPulse: { value: 0.0 },
    uTime: { value: 0.0 },
    uGrain: { value: 0.013 },
    uUvRect: { value: new THREE.Vector4(1, 1, 0, 0) }, // Photo Mode chụp ghép ô: ô này nằm đâu trong cả ảnh
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uExposure;
    uniform sampler2D tAdapt;
    uniform vec2 uSunScreen;
    uniform float uSunGlare;
    uniform vec3 uSunColor;
    uniform float uAspect;
    uniform vec2 uTexelSize;
    uniform float uSharpen;
    uniform float uSpeedFrac;
    uniform float uImpactPulse;
    uniform float uTime;
    uniform float uGrain;
    uniform vec4 uUvRect;
    varying vec2 vUv;

    void main() {
      vec2 fullUv = vUv * uUvRect.xy + uUvRect.zw;
      vec2 toCenter = fullUv - vec2(0.5, 0.46);
      float edgeDist = length(fullUv - 0.5);
      float edgeMask = smoothstep(0.18, 0.72, edgeDist);
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 baseRgb = c.rgb;

      // Edge-only 6-tap radial speed blur + subtle peripheral chromatic aberration at high speed / crash impact
      float caAmt = (0.0014 * uSpeedFrac + 0.0042 * uImpactPulse) * edgeMask;
      if (uSpeedFrac > 0.01 || uImpactPulse > 0.01) {
        vec2 radDir = toCenter;
        float blurAmt = uSpeedFrac * edgeMask * 0.022;
        if (blurAmt > 0.0002) {
          vec3 acc = baseRgb * 0.28;
          acc += texture2D(tDiffuse, clamp(vUv - radDir * blurAmt * 0.30, 0.001, 0.999)).rgb * 0.18;
          acc += texture2D(tDiffuse, clamp(vUv - radDir * blurAmt * 0.60, 0.001, 0.999)).rgb * 0.14;
          acc += texture2D(tDiffuse, clamp(vUv - radDir * blurAmt * 0.90, 0.001, 0.999)).rgb * 0.10;
          acc += texture2D(tDiffuse, clamp(vUv - radDir * blurAmt * 1.25, 0.001, 0.999)).rgb * 0.08;
          acc += texture2D(tDiffuse, clamp(vUv + radDir * blurAmt * 0.35, 0.001, 0.999)).rgb * 0.12;
          acc += texture2D(tDiffuse, clamp(vUv + radDir * blurAmt * 0.70, 0.001, 0.999)).rgb * 0.10;
          baseRgb = acc;
        }
        if (caAmt > 0.0001) {
          vec2 caOff = radDir * caAmt;
          float rCh = texture2D(tDiffuse, clamp(vUv + caOff, 0.001, 0.999)).r;
          float bCh = texture2D(tDiffuse, clamp(vUv - caOff, 0.001, 0.999)).b;
          baseRgb = vec3(mix(baseRgb.r, rCh, 0.55), baseRgb.g, mix(baseRgb.b, bCh, 0.55));
        }
      }

      if (uSharpen > 0.001 && uSpeedFrac < 0.85) {
        vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexelSize.y)).rgb;
        vec3 s = texture2D(tDiffuse, vUv - vec2(0.0, uTexelSize.y)).rgb;
        vec3 e = texture2D(tDiffuse, vUv + vec2(uTexelSize.x, 0.0)).rgb;
        vec3 w = texture2D(tDiffuse, vUv - vec2(uTexelSize.x, 0.0)).rgb;
        vec3 avg = (n + s + e + w) * 0.25;
        vec3 mn = min(baseRgb, min(min(n, s), min(e, w)));
        vec3 mx = max(baseRgb, max(max(n, s), max(e, w)));
        float shEff = uSharpen * (1.0 - edgeMask * uSpeedFrac * 0.75);
        baseRgb = clamp(baseRgb + (baseRgb - avg) * shEff, mn, mx);
      }
      vec3 col = max(baseRgb * uExposure * texelFetch(tAdapt, ivec2(0), 0).r, 0.0);

      // Soft directional sun veiling glare + sleek horizontal anamorphic flare streak (golden hour cinema lens)
      if (uSunGlare > 0.001) {
        vec2 sd = (fullUv - uSunScreen);
        sd.x *= uAspect;
        float dist = length(sd);
        float halo = exp(-dist * 2.6) * 0.24 + exp(-dist * 9.0) * 0.42;
        float anam = exp(-abs(sd.y) * 28.0) * exp(-abs(sd.x) * 2.2) * 0.28;
        col += uSunColor * (halo + anam) * uSunGlare;
      }

      // Đèn màu đậm (đèn hậu, đèn tín hiệu, bảng hiệu) quá sáng thì AgX kéo về hồng/trắng: nén riêng phần sáng để giữ màu
      {
        float hi = max(col.r, max(col.g, col.b)), lo = min(col.r, min(col.g, col.b));
        float pure = smoothstep(0.86, 0.97, 1.0 - lo / max(hi, 1e-4));
        if (pure > 0.0 && hi > 0.24) col *= mix(1.0, 0.24 * (1.0 + 0.26 * log(hi / 0.24)) / hi, pure); // 0,24: đỏ đậm như kính đèn thật, quầng sáng quanh đèn cho cảm giác chói
      }

      // Film-style saturation, pivot contrast around middle grey (0.18), warm/cool split toning
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSaturation);
      col *= pow(max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 1e-4) / 0.18, uContrast - 1.0); // theo độ sáng chung: giữ nguyên sắc màu, bóng râm không bị đẩy xanh thêm
      float w = clamp(l / (l + 0.55), 0.0, 1.0);
      col *= mix(uShadowTint, uHighlightTint, w);

      // Gentle optical vignette (subtly tightens on impact / high speed)
      vec2 d = fullUv - 0.5;
      float vig = uVignette + uSpeedFrac * 0.12 + uImpactPulse * 0.18;
      col *= clamp(1.0 - dot(d, d) * vig * 1.9, 0.0, 1.0);

      // Filmic micro-grain eliminates 8-bit sky banding
      if (uGrain > 0.0005) {
        float g = fract(sin(dot(vUv * 1200.0 + uTime * 17.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        col += g * uGrain * (0.45 + 0.55 * (1.0 - w));
      }

      gl_FragColor = vec4(max(col, 0.0), c.a);
    }
  `,
};

// Tông màu cho AgX (giữ màu ở vùng sáng như phim/máy ảnh, không cháy trắng). key: độ sáng trung bình chuẩn của cảnh giờ đó.
const PROFILES = {
  dawn:   { bloom: [0.30, 0.62, 1.05], sat: 1.20, contrast: 1.36, shadow: [0.98, 1.00, 1.02], high: [1.05, 1.01, 0.94], vignette: 0.24, exposure: 1.22, glare: 0.10, key: 0.13 },
  noon:   { bloom: [0.18, 0.50, 1.40], sat: 1.20, contrast: 1.32, shadow: [1.00, 1.00, 1.00], high: [1.03, 1.01, 0.97], vignette: 0.18, exposure: 1.10, glare: 0.06, key: 0.30 },
  sunset: { bloom: [0.34, 0.64, 1.00], sat: 1.18, contrast: 1.38, shadow: [0.99, 1.00, 1.00], high: [1.06, 1.00, 0.93], vignette: 0.28, exposure: 1.22, glare: 0.12, key: 0.115 },
  night:  { bloom: [0.30, 0.52, 1.14], sat: 1.12, contrast: 1.32, shadow: [0.96, 0.99, 1.05], high: [1.05, 1.00, 0.94], vignette: 0.32, exposure: 1.14, glare: 0.00, key: 0.026 },
};

// Post-processing stack: Scene (MSAA HDR HalfFloat) -> GTAO (ultra) -> Bloom -> Grading + Sun Glare -> AgX OutputPass
// PHƠI SÁNG TỰ ĐỘNG như mắt/máy ảnh: đo độ sáng trung bình (64 điểm, ưu tiên giữa khung), ra nắng thì khép dần, vào chỗ tối
// thì mở dần. Tính hết trên card đồ hoạ (ảnh 1 điểm), không phải đọc ngược về CPU. Chỉ bù một phần nên đêm vẫn là đêm.
class AutoExposure {
  constructor() {
    const mk = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rt = [mk(), mk()];
    this.flip = 0;
    this.reset = true;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: null }, tPrev: { value: null }, uKey: { value: 0.1 }, uK: { value: 1 }, uSeed: { value: 0 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D tScene, tPrev;
        uniform float uKey, uK, uSeed;
        void main() {
          float sum = 0.0, ws = 0.0;
          for (int i = 0; i < 64; i++) {
            vec2 g = (vec2(float(i & 7), float(i >> 3)) + 0.5 + 0.6 * (fract(vec2(0.7549, 0.5698) * (float(i) + uSeed)) - 0.5)) / 8.0;
            vec3 c = texture2D(tScene, g).rgb;
            float l = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0005, 20.0);
            vec2 d = (g - vec2(0.5, 0.45)) * vec2(1.6, 1.9);
            float w = exp(-dot(d, d) * 1.6);
            sum += log(l) * w; ws += w;
          }
          float want = clamp(pow(uKey / exp(sum / ws), 0.5), 0.72, 1.7);
          float prev = texelFetch(tPrev, ivec2(0), 0).r;
          gl_FragColor = vec4(mix(prev, want, uK), exp(sum / ws), 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  update(renderer, sceneTex, dt, key) {
    const u = this.mat.uniforms, out = this.rt[this.flip], prev = this.rt[1 - this.flip];
    this.flip = 1 - this.flip;
    u.tScene.value = sceneTex; u.tPrev.value = prev.texture; u.uKey.value = key;
    u.uK.value = this.reset ? 1 : 1 - Math.exp(-dt / 0.8);
    u.uSeed.value = (u.uSeed.value + 1) % 64;
    this.reset = false;
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(out); this.quad.render(renderer);
    renderer.setRenderTarget(old);
    return out.texture;
  }
}

export class PostFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = 'ultra';
    this._mode = 'dawn';
    this._sunVec = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();
    this._size = new THREE.Vector2();

    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = renderer.getPixelRatio();

    // Tối ưu GPU: tắt MSAA 4× trên HalfFloat HDR render target (rất nặng băng thông trên laptop/iGPU)
    const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)), {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    // Độ sâu của lượt vẽ chính dùng lại cho GTAO và TAA → không phải vẽ cảnh thêm lần nào
    rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height, THREE.UnsignedIntType);
    this.composer = new EffectComposer(renderer, rt);
    // r170 nhân bản đích vẽ nhưng hai DepthTexture vẫn trỏ chung một ảnh độ sâu → pass nào vừa đọc độ sâu vừa vẽ ra ảnh kia là lỗi
    this.composer.renderTarget2.depthTexture = new THREE.DepthTexture(rt.width, rt.height, THREE.UnsignedIntType);
    this.composer.renderToScreen = false; // bước cuối là FSR1 (phóng + làm nét) vẽ ra màn hình
    this.chain = new PostChain(this.composer);
    this.fsr = new FSR1();
    this.renderScale = 1; // độ phân giải vẽ cảnh / độ phân giải màn hình
    this.frame = 0;
    this.composer._pixelRatio = 1;

    this.renderPass = new RenderPass(scene, camera);
    const mainRender = this.renderPass.render.bind(this.renderPass);
    this.renderPass.render = (r, writeBuffer, readBuffer, ...rest) => {
      this.atmos.beginMain();
      mainRender(r, writeBuffer, readBuffer, ...rest);
      this.atmos.endMain();
      this.taa.sceneDepth = readBuffer.depthTexture;
      this.gtao.gtaoMaterial.uniforms.tDepth.value = this.gtao.pdMaterial.uniforms.tDepth.value = readBuffer.depthTexture;
    };
    this.chain.add('main', ORDER.MAIN, this.renderPass, 'chính');

    // Ground-Truth Ambient Occlusion (ray-traced-style contact shadows under cars, curbs, walls, towers)
    this.gtao = new GTAOPass(scene, camera, w, h);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.65;
    // Pháp tuyến dựng lại từ độ sâu của lượt vẽ chính: đúng cả lưới phố không có pháp tuyến, lá cây đục lỗ và cây đung đưa,
    // và bỏ hẳn lượt vẽ cảnh thứ hai của GTAO.
    this.gtao.setGBuffer(rt.depthTexture, undefined);
    // Vật sát mắt (khoang lái): vùng dò phủ gần hết màn hình làm card đọc bộ nhớ loạn (đo thật: 60 ms) → giới hạn theo khoảng cách
    const gm = this.gtao.gtaoMaterial;
    if (!gm.fragmentShader.includes('float radiusToUse = radius;')) throw new Error('GTAO của three.js đã đổi, cần xem lại postfx.js');
    gm.uniforms.uShift = { value: new THREE.Vector2() }; // đổi nhiễu mỗi khung cho TAA cộng dồn
    gm.fragmentShader = 'uniform vec2 uShift;\n' + gm.fragmentShader
      .replace('float radiusToUse = radius;', 'float radiusToUse = min(radius, -viewPos.z * 0.16);')
      .replace('vec2 noiseUv = vUv * resolution / noiseResolution;', 'vec2 noiseUv = (vUv * resolution + uShift) / noiseResolution;');
    this.gtao.normalRenderTarget.setSize(1, 1);
    this.gtao.updateGtaoMaterial({
      radius: 1.25,
      distanceExponent: 1.6,
      thickness: 1.9,
      scale: 1.0,
      samples: 12,
      distanceFallOff: 1.0,
      screenSpaceRadius: false,
    });
    this.gtao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      radiusExponent: 1,
      rings: 2,
      samples: 8, // TAA làm mịn nốt
    });

    // Run AO at scaled resolution for smooth high FPS (0.45 on 'high', 0.60 on 'ultra')
    const gtaoSetSize = this.gtao.setSize.bind(this.gtao);
    this._gtaoScale = 0.60;
    this.gtao.setSize = (sw, sh) => {
      gtaoSetSize(Math.max(1, Math.floor(sw * this._gtaoScale)), Math.max(1, Math.floor(sh * this._gtaoScale)));
      this.gtao.normalRenderTarget.setSize(1, 1);
    };
    this.gtao.blendMaterial.blendSrcAlpha = THREE.ZeroFactor; this.gtao.blendMaterial.blendDstAlpha = THREE.OneFactor; // giữ alpha: độ bóng mặt đường, vật trong suốt bay nhanh
    this.taa = new TAAPass(camera);
    this.atmos = new AtmospherePass(this);
    this.chain.add('gtao', ORDER.SCREEN_SPACE, this.gtao, 'GTAO');
    this.chain.add('khong-khi', ORDER.SCREEN_SPACE + 20, this.atmos, 'không khí');
    this.chain.add('taa', ORDER.TAA, this.taa);
    this.motion = new MotionBlurPass(this.taa);
    this.chain.add('nhoe-chuyen-dong', ORDER.TAA + 10, this.motion);

    // Bloom nửa độ phân giải: ánh sáng mềm tương đương nhưng nhẹ ~4× chi phí fill-rate
    this.bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))), 0.30, 0.58, 0.94);
    { // quầng sáng xét cả kênh màu mạnh nhất: đèn hậu đỏ, đèn vàng, đèn tín hiệu cũng toả sáng (lọc theo độ sáng chung thì đỏ chỉ tính 21 %)
      const h = this.bloom.materialHighPassFilter, a = 'float v = luminance( texel.xyz );';
      if (!h.fragmentShader.includes(a)) throw new Error('bộ lọc bloom của three.js đã đổi');
      h.fragmentShader = h.fragmentShader.replace(a, 'float v = mix( luminance( texel.xyz ), max( texel.r, max( texel.g, texel.b ) ), 0.7 );');
    }
    const bloomSetSize = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (sw, sh) =>
      bloomSetSize(Math.max(1, Math.floor(sw * 0.5)), Math.max(1, Math.floor(sh * 0.5)));
    this.chain.add('bloom', ORDER.BLOOM, this.bloom);

    this.grading = new ShaderPass(GradingShader);
    this.grading.uniforms.uAspect.value = w / Math.max(1, h);
    this.auto = new AutoExposure();
    const gradeRender = this.grading.render.bind(this.grading);
    this.grading.render = (r, writeBuffer, readBuffer, dt, ...rest) => {
      this.grading.uniforms.tAdapt.value = this.auto.update(r, readBuffer.texture, Math.min(0.1, dt || 0.016), (PROFILES[this._mode] || PROFILES.dawn).key);
      gradeRender(r, writeBuffer, readBuffer, dt, ...rest);
    };
    this.chain.add('grading', ORDER.GRADE, this.grading);

    this.output = new OutputPass();
    this.chain.add('output', ORDER.OUTPUT, this.output);

    this.setSize(w, h);
    this.setTimeProfile('dawn');
    this.setQuality(this.quality);
  }

  // GpuTimer (main.js gắn): đo ms từng pass
  get gpu() { return this.chain.gpu; }
  set gpu(g) { this.chain.gpu = g; }
  // Đoạn đang vẽ (cho bảng F3)
  get activeStage() { return this.chain.activeStage; }

  // Cỡ thật của lượt vẽ chính (điểm ảnh); shader dùng gl_FragCoord phải chia cho cỡ này
  get mainSize() {
    if (this.quality === 'low') return this.renderer.getDrawingBufferSize(this._size);
    return this._size.set(this.composer.renderTarget1.width, this.composer.renderTarget1.height);
  }

  // Biên dịch trước mọi vật liệu trong cảnh cho đúng đích vẽ đang dùng; quá maxMs thì vào game luôn, phần còn lại card làm nốt
  async precompile(maxMs = 30000) {
    this.renderer.setRenderTarget(this.quality === 'low' ? null : this.composer.renderTarget1);
    let done;
    try { done = Promise.all([this.renderer.compileAsync(this.scene, this.camera), this._dichLopAnh()]); } finally { this.renderer.setRenderTarget(null); }
    await Promise.race([done, new Promise((r) => setTimeout(r, maxMs))]).catch((e) => console.warn('biên dịch trước lỗi:', e));
  }

  // Các lớp xử lý ảnh chỉ bật giữa chừng (nhoè chuyển động khi > 20 km/h, phản chiếu khi mưa…): dịch luôn từ lúc nạp để khỏi khựng
  _dichLopAnh() {
    const ds = new Set(), da = new Set();
    const tim = (o, sau) => {
      if (!o || typeof o !== 'object' || da.has(o) || sau > 5 || o === this.renderer || o === this.scene || o === this.camera || o.isTexture || o.isObject3D || ArrayBuffer.isView(o)) return;
      da.add(o); if (o.isShaderMaterial) { ds.add(o); return; }
      for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch (_) { continue; } if (v?.isMesh && v.material?.isShaderMaterial) ds.add(v.material); else tim(v, sau + 1); }
    };
    tim(this, 0);
    const g = new THREE.PlaneGeometry(2, 2), nhom = new THREE.Group(); for (const m of ds) nhom.add(new THREE.Mesh(g, m));
    this.soLop = ds.size;
    return this.renderer.compileAsync(nhom, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  }

  setRenderScale(scale) {
    if (Math.abs(scale - this.renderScale) < 1e-3) return;
    this.renderScale = scale;
    this.setSize(window.innerWidth, window.innerHeight);
  }

  // Xe người chơi: hộp bao để TAA dời điểm ảnh theo xe
  setDynamicObject(object, box) { this.taa.dyn = { object, box }; }

  setSize(w, h) {
    const k = this.renderer.getPixelRatio() * this.renderScale;
    this.composer._pixelRatio = 1; // tính sẵn cỡ nguyên để mọi pass khớp từng điểm ảnh
    this.composer.setSize(Math.max(16, Math.round(w * k)), Math.max(16, Math.round(h * k)));
    this.grading.uniforms.uAspect.value = w / Math.max(1, h);
    this.grading.uniforms.uTexelSize.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
  }

  setQuality(q) {
    this.quality = q;
    // Chế độ Thấp vẽ thẳng ra màn hình, không qua bước chỉnh màu nên dùng tông ACES (đậm sẵn)
    this.renderer.toneMapping = q === 'low' ? THREE.ACESFilmicToneMapping : THREE.AgXToneMapping;
    this.taa.enabled = q !== 'low';
    this.taa.reset = true;
    this.atmos.enabled = q !== 'low';
    this.gtao.enabled = false; // che khuất + ánh dội giờ do src/ssgi.js làm (trong atmosphere_pass.js)
    if (q === 'ultra' || q === 'max') {
      this._gtaoScale = 0.5;
      this.gtao.blendIntensity = 0.65;
      this.gtao.updateGtaoMaterial({ radius: 1.25, distanceExponent: 1.6, thickness: 1.9, scale: 1.0, samples: 9, distanceFallOff: 1.0, screenSpaceRadius: false }); // TAA làm mịn thêm
    }
    this.grading.uniforms.uSharpen.value = 0; // làm nét và hạt phim do FSR1 lo ở bước cuối
    this.grading.uniforms.uGrain.value = 0;
    this.bloom.enabled = q !== 'low';
    this.motion.allowed = q !== 'low';
    this.grading.enabled = q !== 'low';
  }

  setDrivingFX(speedKmh, impactPulse = 0, timeSec = 0) {
    const u = this.grading.uniforms;
    const sf = THREE.MathUtils.clamp((speedKmh - 60) / 95, 0, 1);
    u.uSpeedFrac.value = sf * sf * (3 - 2 * sf) * (this.motion.enabled ? 0.35 : 1); // có nhoè thật rồi thì bớt nhoè toả giả
    u.uImpactPulse.value = THREE.MathUtils.clamp(impactPulse, 0, 1);
    u.uTime.value = timeSec % 60;
  }

  setTimeProfile(mode) {
    this._mode = mode;
    this.auto.reset = true;
    const p = PROFILES[mode] || PROFILES.dawn;
    this.bloom.strength = p.bloom[0];
    this.bloom.radius = p.bloom[1];
    this.bloom.threshold = p.bloom[2];
    const u = this.grading.uniforms;
    u.uSaturation.value = p.sat;
    u.uContrast.value = p.contrast;
    u.uShadowTint.value.set(...p.shadow);
    u.uHighlightTint.value.set(...p.high);
    u.uVignette.value = p.vignette;
    u.uExposure.value = p.exposure;
  }

  updateSunGlare(sunDir, sunColor) {
    const p = PROFILES[this._mode] || PROFILES.dawn;
    const u = this.grading.uniforms;
    if (p.glare <= 0.001 || sunDir.y <= -0.02) {
      u.uSunGlare.value = 0;
      return;
    }
    this.camera.getWorldDirection(this._camFwd);
    const align = this._camFwd.dot(sunDir);
    if (align <= 0.05) {
      u.uSunGlare.value = 0;
      return;
    }
    // Project a far point along sunDir into screen UV
    this._sunVec.copy(this.camera.position).addScaledVector(sunDir, 2000).project(this.camera);
    const sx = this._sunVec.x * 0.5 + 0.5;
    const sy = this._sunVec.y * 0.5 + 0.5;
    u.uSunScreen.value.set(sx, sy);
    u.uSunColor.value.copy(sunColor);
    const fade = THREE.MathUtils.smoothstep(align, 0.05, 0.85);
    const horizBoost = THREE.MathUtils.lerp(1.25, 0.65, THREE.MathUtils.clamp(sunDir.y, 0, 1));
    u.uSunGlare.value = p.glare * fade * horizBoost;
  }

  render(dt) {
    if (this.quality === 'low') {
      const prev = this.chain.activeStage;
      this.chain.activeStage = 'chính';
      const t = this.gpu?.begin('chính');
      try {
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.scene, this.camera);
      } finally {
        this.gpu?.end(t);
        this.chain.activeStage = prev;
      }
      return;
    }
    const f8 = this.frame % 8;
    this.gtao.gtaoMaterial.uniforms.uShift.value.set((f8 * 3) % 5, (f8 * 2) % 5);
    const undo = this.taa.applyJitter(this.frame++);
    this.composer.render(dt);
    undo();
    const t = this.gpu?.begin('phóng + nét');
    const size = this.renderer.getDrawingBufferSize(this._size);
    this.fsr.rcas.uniforms.uTime.value = this.grading.uniforms.uTime.value;
    this.fsr.render(this.renderer, this.composer.readBuffer, size.x, size.y);
    this.gpu?.end(t);
  }
}
