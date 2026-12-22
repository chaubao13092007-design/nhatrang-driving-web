import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PostChain, ORDER } from './core/post_chain.js';
import { TAAPass } from './taa_pass.js';
import { FSR1 } from './fsr1_pass.js';

// Cinematic colour grading + subtle directional sun atmospheric glare (linear HDR space, before ACES)
const GradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.06 },
    uShadowTint: { value: new THREE.Vector3(0.96, 0.99, 1.05) },
    uHighlightTint: { value: new THREE.Vector3(1.05, 1.01, 0.95) },
    uVignette: { value: 0.30 },
    uExposure: { value: 1.0 },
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
    varying vec2 vUv;

    void main() {
      vec2 toCenter = vUv - vec2(0.5, 0.46);
      float edgeDist = length(vUv - 0.5);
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
      vec3 col = max(baseRgb * uExposure, 0.0);

      // Soft directional sun veiling glare + sleek horizontal anamorphic flare streak (golden hour cinema lens)
      if (uSunGlare > 0.001) {
        vec2 sd = (vUv - uSunScreen);
        sd.x *= uAspect;
        float dist = length(sd);
        float halo = exp(-dist * 2.6) * 0.24 + exp(-dist * 9.0) * 0.42;
        float anam = exp(-abs(sd.y) * 28.0) * exp(-abs(sd.x) * 2.2) * 0.28;
        col += uSunColor * (halo + anam) * uSunGlare;
      }

      // Film-style saturation, pivot contrast around middle grey (0.18), warm/cool split toning
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSaturation);
      col = pow(max(col / 0.18, 0.0), vec3(uContrast)) * 0.18;
      float w = clamp(l / (l + 0.55), 0.0, 1.0);
      col *= mix(uShadowTint, uHighlightTint, w);

      // Gentle optical vignette (subtly tightens on impact / high speed)
      vec2 d = vUv - 0.5;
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

// Tuned per time of day (exposure stays 1.0 so world.js's TIME_PRESETS.exposure remains single source of truth)
const PROFILES = {
  dawn:   { bloom: [0.20, 0.45, 1.15], sat: 1.10, contrast: 1.06, shadow: [0.95, 0.99, 1.06], high: [1.07, 1.01, 0.92], vignette: 0.28, exposure: 1.00, glare: 0.42 },
  noon:   { bloom: [0.12, 0.40, 1.30], sat: 1.08, contrast: 1.08, shadow: [0.95, 0.99, 1.06], high: [1.03, 1.01, 0.96], vignette: 0.22, exposure: 1.00, glare: 0.22 },
  sunset: { bloom: [0.24, 0.50, 1.08], sat: 1.14, contrast: 1.07, shadow: [0.93, 0.96, 1.08], high: [1.10, 0.99, 0.87], vignette: 0.32, exposure: 1.00, glare: 0.55 },
  night:  { bloom: [0.28, 0.44, 1.14], sat: 1.06, contrast: 1.06, shadow: [0.91, 0.97, 1.12], high: [1.05, 1.00, 0.93], vignette: 0.36, exposure: 1.00, glare: 0.00 },
};

// Post-processing stack: Scene (MSAA HDR HalfFloat) -> GTAO (ultra) -> Bloom -> Grading + Sun Glare -> ACES OutputPass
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
    this.composer.renderToScreen = false; // bước cuối là FSR1 (phóng + làm nét) vẽ ra màn hình
    this.chain = new PostChain(this.composer);
    this.fsr = new FSR1();
    this.renderScale = 1; // độ phân giải vẽ cảnh / độ phân giải màn hình
    this.frame = 0;
    this.composer._pixelRatio = 1;

    this.renderPass = new RenderPass(scene, camera);
    const mainRender = this.renderPass.render.bind(this.renderPass);
    this.renderPass.render = (r, writeBuffer, readBuffer, ...rest) => {
      mainRender(r, writeBuffer, readBuffer, ...rest);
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
      samples: 16,
    });

    // Run AO at scaled resolution for smooth high FPS (0.45 on 'high', 0.60 on 'ultra')
    const gtaoSetSize = this.gtao.setSize.bind(this.gtao);
    this._gtaoScale = 0.60;
    this.gtao.setSize = (sw, sh) => {
      gtaoSetSize(Math.max(1, Math.floor(sw * this._gtaoScale)), Math.max(1, Math.floor(sh * this._gtaoScale)));
      this.gtao.normalRenderTarget.setSize(1, 1);
    };
    this.taa = new TAAPass(camera);
    this.chain.add('gtao', ORDER.SCREEN_SPACE, this.gtao, 'GTAO');
    this.chain.add('taa', ORDER.TAA, this.taa);

    // Bloom nửa độ phân giải: ánh sáng mềm tương đương nhưng nhẹ ~4× chi phí fill-rate
    this.bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))), 0.30, 0.58, 0.94);
    const bloomSetSize = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (sw, sh) =>
      bloomSetSize(Math.max(1, Math.floor(sw * 0.5)), Math.max(1, Math.floor(sh * 0.5)));
    this.chain.add('bloom', ORDER.BLOOM, this.bloom);

    this.grading = new ShaderPass(GradingShader);
    this.grading.uniforms.uAspect.value = w / Math.max(1, h);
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
    this.taa.enabled = q !== 'low';
    this.taa.reset = true;
    this.gtao.enabled = q === 'ultra' || q === 'max';
    if (q === 'ultra' || q === 'max') {
      this._gtaoScale = q === 'max' ? 0.75 : 0.55;
      this.gtao.blendIntensity = 0.65;
      this.gtao.updateGtaoMaterial({ radius: 1.25, distanceExponent: 1.6, thickness: 1.9, scale: 1.0, samples: q === 'max' ? 14 : 8, distanceFallOff: 1.0, screenSpaceRadius: false }); // TAA làm mịn thêm
    }
    this.grading.uniforms.uSharpen.value = 0; // làm nét và hạt phim do FSR1 lo ở bước cuối
    this.grading.uniforms.uGrain.value = 0;
    this.bloom.enabled = q !== 'low';
    this.grading.enabled = q !== 'low';
  }

  setDrivingFX(speedKmh, impactPulse = 0, timeSec = 0) {
    const u = this.grading.uniforms;
    const sf = THREE.MathUtils.clamp((speedKmh - 60) / 95, 0, 1);
    u.uSpeedFrac.value = sf * sf * (3 - 2 * sf);
    u.uImpactPulse.value = THREE.MathUtils.clamp(impactPulse, 0, 1);
    u.uTime.value = timeSec % 60;
  }

  setTimeProfile(mode) {
    this._mode = mode;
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
