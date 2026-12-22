import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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

    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = renderer.getPixelRatio();

    // Tối ưu GPU: tắt MSAA 4× trên HalfFloat HDR render target (rất nặng băng thông trên laptop/iGPU)
    const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)), {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Ground-Truth Ambient Occlusion (ray-traced-style contact shadows under cars, curbs, walls, towers)
    this.gtao = new GTAOPass(scene, camera, w, h);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.65;
    // CRITICAL: nt_city_*.glb omits vertex NORMAL attributes (uses flatShading on MeshStandardMaterial);
    // without flatShading on GTAOPass's override normalMaterial, OSM roads/ground/buildings write zero normals -> black AO!
    this.gtao.normalMaterial.flatShading = true;
    this.gtao.normalMaterial.needsUpdate = true;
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

    // Cache danh sách vật cần ẩn khỏi lượt GTAO (không gọi scene.traverse mỗi khung hình!)
    let gtaoHidden = null;
    let gtaoLastCount = -1;
    const origOverride = this.gtao.overrideVisibility.bind(this.gtao);
    this.gtao.overrideVisibility = () => {
      origOverride();
      const curCount = this.scene.children.length;
      if (!gtaoHidden || curCount !== gtaoLastCount) {
        gtaoHidden = [];
        this.scene.traverse((obj) => {
          if (obj.isSky || obj.userData?.ignoreGTAO || obj.isSprite) gtaoHidden.push(obj);
        });
        gtaoLastCount = curCount;
      }
      for (let i = 0; i < gtaoHidden.length; i++) gtaoHidden[i].visible = false;
    };

    // Run AO at scaled resolution for smooth high FPS (0.45 on 'high', 0.60 on 'ultra')
    const gtaoSetSize = this.gtao.setSize.bind(this.gtao);
    this._gtaoScale = 0.60;
    this.gtao.setSize = (sw, sh) =>
      gtaoSetSize(Math.max(1, Math.floor(sw * this._gtaoScale)), Math.max(1, Math.floor(sh * this._gtaoScale)));
    this.composer.addPass(this.gtao);

    // Bloom nửa độ phân giải: ánh sáng mềm tương đương nhưng nhẹ ~4× chi phí fill-rate
    this.bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))), 0.30, 0.58, 0.94);
    const bloomSetSize = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (sw, sh) =>
      bloomSetSize(Math.max(1, Math.floor(sw * 0.5)), Math.max(1, Math.floor(sh * 0.5)));
    this.composer.addPass(this.bloom);

    this.grading = new ShaderPass(GradingShader);
    this.grading.uniforms.uAspect.value = w / Math.max(1, h);
    this.composer.addPass(this.grading);

    this.smaa = new SMAAPass(Math.max(1, Math.floor(w * pr)), Math.max(1, Math.floor(h * pr)));
    this.composer.addPass(this.smaa);

    this.output = new OutputPass();
    this.composer.addPass(this.output);

    // Track which post-processing stage is rendering so PerfPanel (F3) breaks down Main vs GTAO vs Bloom/FX cleanly
    this.activeStage = null;
    this.gpu = null; // GpuTimer (main.js gắn)
    const tagPass = (pass, stage) => {
      const orig = pass.render.bind(pass);
      pass.render = (...args) => {
        const prev = this.activeStage;
        this.activeStage = stage;
        const t = this.gpu?.begin(stage);
        try { return orig(...args); } finally { this.gpu?.end(t); this.activeStage = prev; }
      };
    };
    tagPass(this.renderPass, 'chính');
    tagPass(this.gtao, 'GTAO');
    tagPass(this.bloom, 'hậu kỳ');
    tagPass(this.grading, 'hậu kỳ');
    tagPass(this.smaa, 'hậu kỳ');
    tagPass(this.output, 'hậu kỳ');

    this.composer.setSize(w, h);
    this.setTimeProfile('dawn');
    this.setQuality(this.quality);
  }

  setSize(w, h) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.grading.uniforms.uAspect.value = w / Math.max(1, h);
    this.grading.uniforms.uTexelSize.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
  }

  setQuality(q) {
    this.quality = q;
    this.smaa.enabled = q !== 'low';
    this.gtao.enabled = q === 'ultra'; // [HIỆU NĂNG] GTAO vẽ lại cả cảnh thêm một lượt → chỉ bật ở chế độ Cao
    if (q === 'ultra') {
      this._gtaoScale = 0.60;
      this.gtao.blendIntensity = 0.65;
      this.gtao.updateGtaoMaterial({ radius: 1.25, distanceExponent: 1.6, thickness: 1.9, scale: 1.0, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false });
    } else if (q === 'high') {
      this._gtaoScale = 0.45;
      this.gtao.blendIntensity = 0.52;
      this.gtao.updateGtaoMaterial({ radius: 1.20, distanceExponent: 1.6, thickness: 1.8, scale: 1.0, samples: 8, distanceFallOff: 1.0, screenSpaceRadius: false });
    }
    this.grading.uniforms.uSharpen.value = q === 'low' ? 0.0 : 0.18;
    this.grading.uniforms.uGrain.value = q === 'low' ? 0.0 : 0.013;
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
      const prev = this.activeStage;
      this.activeStage = 'chính';
      const t = this.gpu?.begin('chính');
      try {
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.scene, this.camera);
      } finally {
        this.gpu?.end(t);
        this.activeStage = prev;
      }
      return;
    }
    this.composer.render(dt);
  }
}
