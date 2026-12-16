import * as THREE from 'three';

// Fast procedural PBR texture & reflective water shader generator (<40ms startup, zero extra downloads)
function makeCanvasTex(size, drawFn, repeatX = 1, repeatY = 1, isColor = true) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPBRTextures() {
  // 1. Lush Tropical / Highland Grass (multi-tone noise + grass blades)
  const grassColor = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#3d6b34';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6500; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = (Math.sin(i * 78.233) * 19341.231) % 1;
      const px = Math.abs(x) * s;
      const py = Math.abs(y) * s;
      const tone = i % 3 === 0 ? '#4e8240' : (i % 3 === 1 ? '#2f5628' : '#5e9248');
      ctx.fillStyle = tone;
      ctx.fillRect(px, py, 2 + (i % 3), 5 + (i % 6));
    }
    // Subtle organic meadow patches
    for (let p = 0; p < 28; p++) {
      const px = ((p * 97) % s);
      const py = ((p * 151) % s);
      const g = ctx.createRadialGradient(px, py, 4, px, py, 42);
      g.addColorStop(0, p % 2 === 0 ? 'rgba(115, 165, 72, 0.22)' : 'rgba(32, 62, 26, 0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(px - 42, py - 42, 84, 84);
    }
  }, 24, 24);

  // 2. Striated Mountain Rock Cliff (Khánh Lê pass granite/basalt)
  const rockColor = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#5c5a55';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 6) {
      const shade = 78 + Math.round(Math.sin(y * 0.08) * 16 + Math.cos(y * 0.23) * 10);
      ctx.fillStyle = `rgb(${shade + 4}, ${shade + 1}, ${shade - 4})`;
      ctx.fillRect(0, y, s, 6);
    }
    for (let i = 0; i < 3200; i++) {
      const px = Math.abs((Math.sin(i * 91.7) * 9182.3) % 1) * s;
      const py = Math.abs((Math.sin(i * 47.3) * 4123.7) % 1) * s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(35,34,32,0.28)' : 'rgba(165,160,150,0.22)';
      ctx.fillRect(px, py, 4 + (i % 12), 2 + (i % 5));
    }
    // Subtle moss streaks
    for (let m = 0; m < 18; m++) {
      const mx = (m * 73) % s;
      const my = (m * 139) % s;
      const g = ctx.createRadialGradient(mx, my, 4, mx, my, 36);
      g.addColorStop(0, 'rgba(58, 92, 46, 0.35)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(mx - 36, my - 36, 72, 72);
    }
  }, 8, 2);

  // 3. Hanoi Red-Terracotta Brick Promenade & Sidewalk
  const brickColor = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#8b4a3a';
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const cols = 4;
    const rh = s / rows;
    const cw = s / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const v = ((r * 7 + c * 13) % 5) * 6;
        ctx.fillStyle = `rgb(${156 + v}, ${82 + Math.floor(v * 0.6)}, ${64 + Math.floor(v * 0.5)})`;
        ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
  }, 42, 42);

  // 4. Granitic Sand Beach (Nha Trang)
  const sandColor = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#e6cb9c';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6000; i++) {
      const px = Math.abs((Math.sin(i * 33.1) * 7312.9) % 1) * s;
      const py = Math.abs((Math.sin(i * 61.9) * 5129.1) % 1) * s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,230,0.35)' : 'rgba(186,152,102,0.28)';
      ctx.fillRect(px, py, 2, 2);
    }
  }, 16, 48);

  // 5. Colonial French Building Facade (Yellow Ochre Plaster + Green Shuttered Windows + Cornices)
  const colonialFacade = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#efd89d';
    ctx.fillRect(0, 0, s, s);
    // Subtle plaster variation
    for (let i = 0; i < 900; i++) {
      const px = (i * 53) % s;
      const py = (i * 89) % s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,235,0.12)' : 'rgba(170,140,80,0.1)';
      ctx.fillRect(px, py, 14, 14);
    }
    // Horizontal cream string courses
    ctx.fillStyle = '#faf3dc';
    ctx.fillRect(0, 0, s, 14);
    ctx.fillRect(0, 175, s, 12);
    ctx.fillRect(0, 345, s, 14);
    // 4 columns x 2 upper stories of French green-shuttered windows
    for (let col = 0; col < 4; col++) {
      const cx = 64 + col * 128;
      for (const wy of [46, 214]) {
        // Green wooden shutters
        ctx.fillStyle = '#255c3a';
        ctx.fillRect(cx - 38, wy, 16, 94);
        ctx.fillRect(cx + 22, wy, 16, 94);
        // Dark reflective window glass + white mullions
        ctx.fillStyle = '#1e3547';
        ctx.fillRect(cx - 22, wy, 44, 94);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.strokeRect(cx - 22, wy, 44, 94);
        ctx.beginPath();
        ctx.moveTo(cx, wy); ctx.lineTo(cx, wy + 94);
        ctx.moveTo(cx - 22, wy + 47); ctx.lineTo(cx + 22, wy + 47);
        ctx.stroke();
      }
      // Ground floor arched arcade / shop door
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(cx - 30, 382, 60, 130);
      ctx.fillStyle = '#243b4e';
      ctx.fillRect(cx - 22, 392, 44, 65);
    }
  }, 1, 1);

  // 6. Chợ Đà Lạt / Modern Market Multi-Tier Facade
  const marketFacade = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#f6ecd8';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#e7d7b9';
    ctx.fillRect(0, 0, s, 20);
    ctx.fillRect(0, 170, s, 14);
    ctx.fillRect(0, 330, s, 14);
    for (let col = 0; col < 6; col++) {
      const cx = 42 + col * 85;
      for (const wy of [45, 205]) {
        ctx.fillStyle = '#28455c';
        ctx.fillRect(cx - 24, wy, 48, 92);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.strokeRect(cx - 24, wy, 48, 92);
      }
      // Ground red-white striped market awning + dark entrance
      ctx.fillStyle = '#263442';
      ctx.fillRect(cx - 28, 375, 56, 137);
      ctx.fillStyle = col % 2 === 0 ? '#dc2626' : '#ea580c';
      ctx.fillRect(cx - 34, 344, 68, 32);
    }
  }, 2, 1);

  return { grassColor, rockColor, brickColor, sandColor, colonialFacade, marketFacade };
}

// Animated Reflective Water Shader for Biển Đông, Sông Cái, Hồ Xuân Hương & Hồ Hoàn Kiếm
export function createWaterShaderMaterial(opts = {}) {
  const shallow = new THREE.Color(opts.shallow || 0x13889e);
  const deep = new THREE.Color(opts.deep || 0x0a3d66);
  const skyTint = new THREE.Color(opts.skyTint || 0xbae6fd);
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: opts.sunDir || new THREE.Vector3(0.85, 0.25, 0.3) },
      uShallow: { value: shallow },
      uDeep: { value: deep },
      uSkyTint: { value: skyTint },
      uShoreX: { value: opts.shoreX !== undefined ? opts.shoreX : -99999 },
      uWaveAmp: { value: opts.waveAmp !== undefined ? opts.waveAmp : 0.14 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWaveAmp;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vec3 p = position;
        float w = sin(p.x * 0.11 + uTime * 1.7) * uWaveAmp + cos(p.y * 0.09 + uTime * 1.3) * (uWaveAmp * 0.75);
        p.z += w;
        vWave = w;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyTint;
      uniform float uTime;
      uniform float uShoreX;
      varying vec3 vWorldPos;
      varying float vWave;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        // Animated micro-ripple normal
        float nx = cos(vWorldPos.x * 0.32 + uTime * 1.9) * 0.06 + sin(vWorldPos.z * 0.27 - uTime * 1.5) * 0.05;
        float nz = sin(vWorldPos.z * 0.35 + uTime * 1.6) * 0.06 + cos(vWorldPos.x * 0.24 + uTime * 1.2) * 0.05;
        vec3 N = normalize(vec3(nx, 1.0, nz));

        float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 3.2);
        float shoreBlend = uShoreX > -90000.0 ? clamp((vWorldPos.x - uShoreX) / 52.0, 0.0, 1.0) : 0.55;
        vec3 baseCol = mix(uShallow, uDeep, shoreBlend);
        vec3 col = mix(baseCol, uSkyTint, clamp(fresnel * 0.68, 0.0, 0.72));

        // Sun specular sparkle on ripples
        vec3 H = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(N, H), 0.0), 96.0);
        col += vec3(1.0, 0.96, 0.85) * spec * 1.25;

        // Shoreline surf foam for Nha Trang sea
        if (uShoreX > -90000.0 && shoreBlend < 0.35) {
          float foamBand = smoothstep(0.28, 0.0, shoreBlend) * (0.55 + 0.45 * sin(vWorldPos.x * 0.48 - uTime * 2.4 + sin(vWorldPos.z * 0.07) * 2.0));
          col = mix(col, vec3(0.95, 0.98, 1.0), clamp(foamBand * 0.75, 0.0, 0.82));
        }
        col += max(0.0, vWave) * 0.14;
        gl_FragColor = vec4(col, 0.94);
      }
    `,
    transparent: true,
  });
}
