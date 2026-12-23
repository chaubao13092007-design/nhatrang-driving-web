import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Procedural volumetric-looking cloud dome + night starfield, always centred on the camera.
export class SkyLayers {
  constructor(scene) {
    this.scene = scene;

    const geo = new THREE.SphereGeometry(2600, 64, 28, 0, Math.PI * 2, 0, Math.PI * 0.56);
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.85, 0.25, 0.3) },
        uSunColor: { value: new THREE.Color(0xffe0b0) },
        uLit: { value: new THREE.Color(0xffffff) },
        uShade: { value: new THREE.Color(0x9aa6b8) },
        uCoverage: { value: 0.46 },
        uOpacity: { value: 0.92 },
        uOver: { value: 0 },
        uOverHor: { value: new THREE.Color() },
        uOverZen: { value: new THREE.Color() },
        uSunMul: { value: 1 },
        uFlash: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          p.z = p.w * 0.99999; // pin to the far plane so all geometry draws in front
          gl_Position = p;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uLit;
        uniform vec3 uShade;
        uniform float uCoverage;
        uniform float uOpacity;
        uniform float uOver;
        uniform vec3 uOverHor;
        uniform vec3 uOverZen;
        uniform float uSunMul;
        uniform float uFlash;
        varying vec3 vDir;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
          for (int i = 0; i < 4; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          // [Trời âm u] lớp mây xám phủ kín, đặc hoàn toàn khi uOver = 1 (che hẳn đĩa mặt trời HDR của Sky)
          float over = smoothstep(0.0, 0.97, uOver);
          vec3 overCol = uOverHor;
          if (over > 0.0 && d.y > 0.0) {
            vec2 q = d.xz / (d.y + 0.22) + vec2(uTime * 0.006, uTime * 0.002);
            float m = fbm(q * 1.1) * 0.7 + fbm(q * 2.9 - vec2(uTime * 0.004)) * 0.3;
            vec3 deck = uOverZen * (0.62 + 0.80 * smoothstep(0.25, 0.70, m));
            overCol = mix(uOverHor, deck, smoothstep(0.01, 0.28, d.y));
          }
          overCol += vec3(0.55, 0.62, 0.85) * uFlash * 0.45 * smoothstep(0.0, 0.3, d.y);
          vec4 overOut = linearToOutputTexel(vec4(overCol, 1.0));
          if (d.y <= 0.0) {
            if (over <= 0.0) discard;
            gl_FragColor = vec4(overOut.rgb, over);
            return;
          }
          vec2 wind = vec2(uTime * 0.0035, uTime * 0.0012);
          vec2 uv = d.xz / (d.y + 0.12) * 1.15 + wind;
          float n = fbm(uv * 1.3);
          float edge = smoothstep(0.30, 0.0, abs(n - (1.0 - uCoverage) - 0.12));
          if (edge > 0.01 && d.y > 0.03) n -= (fbm(uv * 6.1 + 7.0) - 0.42) * 0.20 * edge; // mép mây xù bông, không tròn mờ như khói
          float density = smoothstep(1.0 - uCoverage, 1.0 - uCoverage + 0.24, n);
          if (density <= 0.005 && over <= 0.0) discard; // [TỐI ƯU] bỏ hẳn lượt lấy mẫu fbm thứ 2 trên nền trời quang
          // Self-shadowing: sample again offset towards the sun
          vec2 toSun = normalize(uSunDir.xz + 1e-4) * 0.06;
          float n2 = fbm(uv * 1.3 + toSun);
          float lightAmt = clamp(0.75 + (n - n2) * 4.0, 0.15, 1.25);
          vec3 col = mix(uShade, uLit, lightAmt);
          // Silver lining / forward scattering around the sun
          float sunAmt = pow(max(dot(d, normalize(uSunDir)), 0.0), 6.0);
          col += uSunColor * sunAmt * (1.0 - density * 0.6) * 0.9 * uSunMul * uSunMul;
          float horizon = smoothstep(0.0, 0.16, d.y);
          float a = density * uOpacity * horizon;
          float outA = mix(a, 1.0, over);
          gl_FragColor = vec4(mix(col * a, overOut.rgb, over) / max(outA, 1e-4), outA);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
    });
    this.clouds = new THREE.Mesh(geo, this.cloudMat);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = -10;
    this.clouds.name = 'SkyClouds';
    this.clouds.userData.ignoreGTAO = true;
    scene.add(this.clouds);

    // Night starfield (Points are ignored by the GTAO normal pass)
    const rnd = mulberry32(99);
    const N = 2200;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = rnd();
      const v = rnd() * 0.95 + 0.05;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(v);
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * 2500;
      pos[i * 3 + 1] = Math.cos(phi) * 2500;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * 2500;
      const b = 0.5 + rnd() * 0.9;
      const tint = rnd();
      col[i * 3] = b * (tint < 0.2 ? 1.0 : 0.85);
      col[i * 3 + 1] = b * 0.9;
      col[i * 3 + 2] = b * (tint > 0.8 ? 1.0 : 0.95);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: 1.0 },
        uStarFade: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 color;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          p.z = p.w * 0.99999; // pin to far plane so stars stay visible inside mirrors (far 150-400 m) too!
          gl_Position = p;
          gl_PointSize = 1.45 * uPixelRatio;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uStarFade;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.14, d) * 0.52 * uStarFade;
          if (a <= 0.01) discard;
          gl_FragColor = vec4(vColor, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -11;
    this.stars.visible = false;
    this.stars.userData.ignoreGTAO = true;
    scene.add(this.stars);

    // Vòm trời đêm xanh hải quân sâu thẳm (thay thế bầu trời Preetham nâu tím bùn khi mặt trời lặn dưới chân trời)
    const nightGeo = new THREE.SphereGeometry(2800, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
    this.nightMat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: /* glsl */ `
        varying vec3 vD;
        void main() {
          vD = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          p.z = p.w * 0.999995;
          gl_Position = p;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vD;
        void main() {
          float h = clamp(vD.y, 0.0, 1.0);
          vec3 hor = vec3(0.050, 0.047, 0.050); // chân trời hắt ánh đèn thành phố
          vec3 zen = vec3(0.007, 0.011, 0.022); // đỉnh trời đêm xanh navy sâu
          gl_FragColor = vec4(mix(hor, zen, pow(h, 0.58)), 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.nightDome = new THREE.Mesh(nightGeo, this.nightMat);
    this.nightDome.frustumCulled = false;
    this.nightDome.renderOrder = -12;
    this.nightDome.visible = false;
    this.nightDome.userData.ignoreGTAO = true;
    scene.add(this.nightDome);
  }

  setPixelRatio(pr) {
    this.starMat.uniforms.uPixelRatio.value = pr || 1.0;
  }

  applyPreset(mode, sunDir, sunColor) {
    const u = this.cloudMat.uniforms;
    u.uSunDir.value.copy(sunDir);
    u.uSunColor.value.copy(sunColor);
    // Brightness scaled to match origin/main's calibrated Preetham sky (uSkyGain)
    if (mode === 'noon') {
      u.uLit.value.setRGB(1.30, 1.27, 1.20);
      u.uShade.value.setRGB(0.52, 0.58, 0.68);
      u.uCoverage.value = 0.50;
      u.uOpacity.value = 0.94;
    } else if (mode === 'sunset') {
      u.uLit.value.setRGB(1.55, 0.78, 0.42);
      u.uShade.value.setRGB(0.38, 0.26, 0.34);
      u.uCoverage.value = 0.5;
      u.uOpacity.value = 0.85;
    } else if (mode === 'night') {
      u.uLit.value.setRGB(0.06, 0.09, 0.16);
      u.uShade.value.setRGB(0.015, 0.025, 0.045);
      u.uCoverage.value = 0.38;
      u.uOpacity.value = 0.52;
    } else {
      u.uLit.value.setRGB(1.40, 1.00, 0.70);
      u.uShade.value.setRGB(0.40, 0.38, 0.46);
      u.uCoverage.value = 0.46;
      u.uOpacity.value = 0.82;
    }
    this._mode = mode;
    this._baseLit = u.uLit.value.clone();
    this._baseShade = u.uShade.value.clone();
    this._baseCoverage = u.uCoverage.value;
    this._baseOpacity = u.uOpacity.value;
    this._weatherBoost = this._weatherBoost || 0;
    this._weatherDarken = this._weatherDarken || 0;
    this._weatherRain = this._weatherRain || 0;
    this.setWeather(this._weatherBoost, this._weatherDarken, this._weatherRain);
    if (this.nightDome) this.nightDome.visible = mode === 'night';
  }

  setWeather(cloudBoost = 0, darken = 0, rain = 0) {
    this._weatherBoost = cloudBoost;
    this._weatherDarken = darken;
    this._weatherRain = rain;
    if (!this._baseLit) return;
    const u = this.cloudMat.uniforms;
    u.uCoverage.value = Math.min(0.95, this._baseCoverage + cloudBoost);
    u.uOpacity.value = Math.min(0.98, this._baseOpacity + cloudBoost * 0.3);
    const dk = 1.0 - darken * 0.58;
    u.uLit.value.copy(this._baseLit).multiplyScalar(dk);
    u.uShade.value.copy(this._baseShade).multiplyScalar(1.0 - darken * 0.45);
    // Ẩn dần sao đêm khi trời nhiều mây / mưa bão (hết lỗi trời bão đêm vẫn đầy sao sáng!)
    const starClear = Math.max(0, 1.0 - Math.min(1, (cloudBoost + rain * 0.9 - 0.08) / 0.36));
    if (this.starMat?.uniforms?.uStarFade) this.starMat.uniforms.uStarFade.value = starClear;
    this.stars.visible = (this._mode === 'night') && starClear > 0.02;
  }

  setOvercast(over, horizon, zenith, sunMul, flash) {
    const u = this.cloudMat.uniforms;
    u.uOver.value = over;
    u.uOverHor.value.copy(horizon);
    u.uOverZen.value.copy(zenith);
    u.uSunMul.value = sunMul;
    u.uFlash.value = flash;
  }

  update(timeSec, camPos) {
    this.cloudMat.uniforms.uTime.value = timeSec;
    this.clouds.position.set(camPos.x, 0, camPos.z);
    this.stars.position.set(camPos.x, 0, camPos.z);
    if (this.nightDome) this.nightDome.position.set(camPos.x, 0, camPos.z);
  }
}
