// =====================================================================================
// [PHASE 0] ASSET MANAGER — KTX2/BasisU + Meshopt GLTF Loader + Cache + VRAM Telemetry
// -------------------------------------------------------------------------------------
// - Quản lý 1 instance GLTFLoader duy nhất gắn KTX2Loader + MeshoptDecoder (KHÔNG Draco).
// - Nạp .ktx2 qua KTX2Loader (transcode trực tiếp sang BC7/BC1/ASTC/ETC2 trên GPU) và
//   nạp .png/.jpg qua TextureLoader cho mask nhỏ.
// - Cache theo URL (deduplicate GPU texture giữa city_nt.js và facades_nt.js), hỗ trợ
//   dispose(url) / disposeAll() khi đổi xe hoặc rời chunk.
// - Ước tính VRAM theo định dạng nén thực tế (BC1/BC7/ASTC/ETC2/RGBA8 × 1.33 mipmap)
//   và hiển thị lên PerfPanel (F3).
// =====================================================================================

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl } from './core/asset_versions.js';

const TRANSCODER_PATH = './vendor/addons/libs/basis/';
const MIPMAP_FACTOR = 4 / 3; // 1.3333x cho chuỗi mipmap đầy đủ

export const VRAM_BUDGET_MB = {
  Thap: 240,
  Vua: 384,
  Cao: 768,
  SieuThuc: 768,
};

// Bytes/pixel theo định dạng WebGL/Three.js (nén khối & không nén)
function bytesPerPixelForTexture(tex) {
  const fmt = tex.format;
  switch (fmt) {
    // 4 bpp (0.5 B/px)
    case THREE.RGB_S3TC_DXT1_Format:
    case THREE.RGBA_S3TC_DXT1_Format:
    case THREE.RGB_ETC1_Format:
    case THREE.RGB_ETC2_Format:
    case THREE.RGB_PVRTC_4BPPV1_Format:
    case THREE.RGBA_PVRTC_4BPPV1_Format:
      return 0.5;
    // 2 bpp (0.25 B/px)
    case THREE.RGB_PVRTC_2BPPV1_Format:
    case THREE.RGBA_PVRTC_2BPPV1_Format:
    case THREE.RGBA_ASTC_8x8_Format:
      return 0.25;
    // ASTC 6x6 (~3.56 bpp = 16 bytes / 36 px)
    case THREE.RGBA_ASTC_6x6_Format:
      return 16 / 36;
    // 8 bpp (1.0 B/px) — BC2, BC3, BC7, BC6H, ETC2 RGBA, ASTC 4x4
    case THREE.RGBA_S3TC_DXT3_Format:
    case THREE.RGBA_S3TC_DXT5_Format:
    case THREE.RGBA_BPTC_Format:
    case THREE.RGB_BPTC_SIGNED_Format:
    case THREE.RGB_BPTC_UNSIGNED_Format:
    case THREE.RGBA_ETC2_EAC_Format:
    case THREE.RGBA_ASTC_4x4_Format:
      return 1.0;
    default:
      break;
  }

  // Uncompressed texture: channels × bytes per component
  let channels = 4;
  if (fmt === THREE.RedFormat || fmt === THREE.AlphaFormat || fmt === THREE.DepthFormat) channels = 1;
  else if (fmt === THREE.RGFormat) channels = 2;
  else if (fmt === THREE.RGBFormat) channels = 3;

  let bpc = 1;
  if (tex.type === THREE.HalfFloatType || tex.type === THREE.UnsignedShortType || tex.type === THREE.ShortType) bpc = 2;
  else if (tex.type === THREE.FloatType || tex.type === THREE.UnsignedIntType || tex.type === THREE.IntType) bpc = 4;

  return channels * bpc;
}

export function formatNameForTexture(tex) {
  switch (tex.format) {
    case THREE.RGB_S3TC_DXT1_Format:
    case THREE.RGBA_S3TC_DXT1_Format: return 'BC1';
    case THREE.RGBA_S3TC_DXT3_Format: return 'BC2';
    case THREE.RGBA_S3TC_DXT5_Format: return 'BC3';
    case THREE.RGBA_BPTC_Format: return 'BC7';
    case THREE.RGB_BPTC_SIGNED_Format:
    case THREE.RGB_BPTC_UNSIGNED_Format: return 'BC6H';
    case THREE.RGB_ETC1_Format:
    case THREE.RGB_ETC2_Format: return 'ETC2_RGB';
    case THREE.RGBA_ETC2_EAC_Format: return 'ETC2_RGBA';
    case THREE.RGBA_ASTC_4x4_Format: return 'ASTC_4x4';
    case THREE.RGBA_ASTC_6x6_Format: return 'ASTC_6x6';
    case THREE.RGBA_ASTC_8x8_Format: return 'ASTC_8x8';
    default:
      if (tex.type === THREE.HalfFloatType) return 'RGBA16F';
      if (tex.type === THREE.FloatType) return 'RGBA32F';
      return 'RGBA8';
  }
}

export function estimateTextureBytes(tex) {
  if (!tex) return 0;

  // Nếu là CompressedTexture có danh sách mipmap thực tế, cộng chính xác byteLength từng mip!
  if (tex.isCompressedTexture && Array.isArray(tex.mipmaps) && tex.mipmaps.length > 0) {
    let sum = 0;
    for (const m of tex.mipmaps) {
      if (m && m.data && m.data.byteLength) sum += m.data.byteLength;
    }
    if (sum > 0) return sum;
  }

  let w = 0, h = 0;
  if (tex.image) {
    if (Array.isArray(tex.image) && tex.image.length) {
      w = tex.image[0]?.width || 0;
      h = tex.image[0]?.height || 0;
      const faces = tex.image.length;
      const bpp = bytesPerPixelForTexture(tex);
      const mipMul = tex.generateMipmaps !== false ? MIPMAP_FACTOR : 1;
      return Math.round(w * h * faces * bpp * mipMul);
    }
    w = tex.image.width || tex.image.videoWidth || 0;
    h = tex.image.height || tex.image.videoHeight || 0;
  } else if (Array.isArray(tex.mipmaps) && tex.mipmaps.length) {
    w = tex.mipmaps[0]?.width || 0;
    h = tex.mipmaps[0]?.height || 0;
  }
  if (!w || !h) return 0;

  const bpp = bytesPerPixelForTexture(tex);
  const hasMips =
    (Array.isArray(tex.mipmaps) && tex.mipmaps.length > 1) ||
    (!tex.isCompressedTexture && tex.generateMipmaps !== false &&
      tex.minFilter !== THREE.LinearFilter && tex.minFilter !== THREE.NearestFilter);
  const depth = tex.image?.depth || 1;
  return Math.round(w * h * depth * bpp * (hasMips ? MIPMAP_FACTOR : 1));
}

function estimateGeometryBytes(geo) {
  if (!geo) return 0;
  let total = 0;
  if (geo.index?.array?.byteLength) total += geo.index.array.byteLength;
  const attrs = geo.attributes;
  if (attrs) {
    for (const k in attrs) {
      const a = attrs[k];
      if (a?.array?.byteLength) total += a.array.byteLength;
    }
  }
  return total;
}

function collectMaterialTextures(mat, outSet) {
  if (!mat) return;
  const keys = [
    'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap',
    'aoMap', 'bumpMap', 'displacementMap', 'alphaMap', 'envMap',
    'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap',
    'specularMap', 'lightMap',
  ];
  for (const k of keys) {
    if (mat[k]?.isTexture) outSet.add(mat[k]);
  }
  if (mat.uniforms) {
    for (const k in mat.uniforms) {
      const v = mat.uniforms[k]?.value;
      if (v?.isTexture) outSet.add(v);
    }
  }
  const ud = mat.userData;
  if (ud) {
    for (const uGroup of [ud.facadeUniforms, ud.roadUniforms]) {
      if (!uGroup) continue;
      for (const k in uGroup) {
        const v = uGroup[k]?.value;
        if (v?.isTexture) outSet.add(v);
      }
    }
  }
}

function stripQuery(url) {
  const q = url.indexOf('?');
  return q >= 0 ? url.slice(0, q) : url;
}

export class AssetManager {
  constructor(renderer = null) {
    this.renderer = renderer;
    this.ktx2Enabled = false;
    this.meshoptEnabled = true;

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath(TRANSCODER_PATH);
    if (renderer) {
      this.ktx2Loader.detectSupport(renderer);
      this.ktx2Enabled = true;
    }

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.texLoader = new THREE.TextureLoader();

    // URL caches & tracked GPU resources
    this._glbCache = new Map();       // url -> Promise<GLTF>
    this._glbResolved = new Map();    // url -> GLTF
    this._texCache = new Map();       // url -> Promise<Texture>
    this._texResolved = new Map();    // url -> Texture
    this._trackedTextures = new Set(); // all loaded KTX2 / PNG / GLB textures
    this._ktx2Urls = new Set();
  }

  /** Gắn renderer sau khi khởi tạo nếu constructor chưa truyền renderer */
  attachRenderer(renderer) {
    if (!renderer || this.renderer === renderer) return;
    this.renderer = renderer;
    this.ktx2Loader.detectSupport(renderer);
    this.ktx2Enabled = true;
  }

  /**
   * Nạp mô hình GLB (có Meshopt + KTX2 embedded) qua 1 GLTFLoader duy nhất.
   * @param {string} url
   * @param {{ cache?: boolean }} opts
   */
  loadGLB(url, { cache = true } = {}) {
    url = assetUrl(url);
    if (cache && this._glbCache.has(url)) {
      return this._glbCache.get(url);
    }
    const p = new Promise((resolve, reject) => {
      this.gltfLoader.load(
        url,
        (gltf) => {
          this._registerGLTFResources(gltf);
          if (cache) this._glbResolved.set(url, gltf);
          resolve(gltf);
        },
        undefined,
        (err) => {
          if (cache) this._glbCache.delete(url);
          reject(err);
        }
      );
    });
    if (cache) this._glbCache.set(url, p);
    return p;
  }

  _registerGLTFResources(gltf) {
    if (!gltf?.scene) return;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) collectMaterialTextures(m, this._trackedTextures);
    });
  }

  /**
   * Nạp texture: tự nhận .ktx2 qua KTX2Loader (KHÔNG fallback WebP âm thầm),
   * và .png/.jpg qua TextureLoader.
   * @param {string} url
   * @param {{
   *   colorSpace?: string,
   *   wrapS?: number,
   *   wrapT?: number,
   *   repeat?: [number, number],
   *   anisotropy?: number,
   *   flipY?: boolean,
   *   minFilter?: number,
   *   magFilter?: number,
   *   cache?: boolean,
   * }} opts
   * @returns {Promise<THREE.Texture>}
   */
  loadTexture(url, opts = {}) {
    url = assetUrl(url);
    const cache = opts.cache !== false;
    const isKtx2 = stripQuery(url).toLowerCase().endsWith('.ktx2');

    if (cache && this._texCache.has(url)) {
      return this._texCache.get(url);
    }

    const applyOpts = (tex) => {
      if (opts.wrapS !== undefined) tex.wrapS = opts.wrapS;
      if (opts.wrapT !== undefined) tex.wrapT = opts.wrapT;
      if (Array.isArray(opts.repeat)) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
      if (opts.anisotropy !== undefined) {
        const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 16;
        tex.anisotropy = Math.min(opts.anisotropy, maxAniso);
      }
      if (!tex.isCompressedTexture) {
        if (opts.flipY !== undefined) tex.flipY = opts.flipY;
        if (opts.colorSpace !== undefined) tex.colorSpace = opts.colorSpace;
        if (opts.minFilter !== undefined) tex.minFilter = opts.minFilter;
        if (opts.magFilter !== undefined) tex.magFilter = opts.magFilter;
      } else {
        // KTX2Loader đã đặt colorSpace theo DFD (SRGBColorSpace / LinearSRGBColorSpace) & flipY=false.
        // Chỉ ghi đè colorSpace khi caller yêu cầu rõ ràng NoColorSpace cho dữ liệu phi-màu.
        if (opts.colorSpace === THREE.NoColorSpace) tex.colorSpace = THREE.NoColorSpace;
        if (opts.minFilter !== undefined && tex.mipmaps?.length > 1) tex.minFilter = opts.minFilter;
        if (opts.magFilter !== undefined) tex.magFilter = opts.magFilter;
      }
      tex.userData = tex.userData || {};
      tex.userData.sourceUrl = url;
      tex.userData.isKtx2 = isKtx2;
      tex.needsUpdate = true;
      this._trackedTextures.add(tex);
      if (isKtx2) this._ktx2Urls.add(url);
      return tex;
    };

    const p = new Promise((resolve, reject) => {
      if (isKtx2) {
        if (!this.ktx2Enabled) {
          reject(new Error(`AssetManager: KTX2Loader chưa được detectSupport(renderer) trước khi nạp ${url}`));
          return;
        }
        this.ktx2Loader.load(
          url,
          (tex) => {
            applyOpts(tex);
            if (cache) this._texResolved.set(url, tex);
            resolve(tex);
          },
          undefined,
          (err) => {
            if (cache) this._texCache.delete(url);
            reject(err);
          }
        );
      } else {
        this.texLoader.load(
          url,
          (tex) => {
            applyOpts(tex);
            if (cache) this._texResolved.set(url, tex);
            resolve(tex);
          },
          undefined,
          (err) => {
            if (cache) this._texCache.delete(url);
            reject(err);
          }
        );
      }
    });

    if (cache) this._texCache.set(url, p);
    return p;
  }

  /** Giải phóng tài nguyên GPU của 1 URL đã cache (GLB hoặc Texture) */
  dispose(url) {
    if (this._texResolved.has(url)) {
      const tex = this._texResolved.get(url);
      this._trackedTextures.delete(tex);
      tex.dispose();
      this._texResolved.delete(url);
      this._texCache.delete(url);
      this._ktx2Urls.delete(url);
      return true;
    }
    if (this._glbResolved.has(url)) {
      const gltf = this._glbResolved.get(url);
      this._disposeObject3D(gltf.scene);
      this._glbResolved.delete(url);
      this._glbCache.delete(url);
      return true;
    }
    return false;
  }

  _disposeObject3D(root) {
    if (!root) return;
    const mats = new Set();
    const texs = new Set();
    root.traverse((o) => {
      if (o.isMesh) {
        if (o.geometry) o.geometry.dispose();
        const list = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of list) {
          if (!m) continue;
          mats.add(m);
          collectMaterialTextures(m, texs);
        }
      }
    });
    for (const t of texs) {
      this._trackedTextures.delete(t);
      t.dispose();
    }
    for (const m of mats) m.dispose();
  }

  /** Giải phóng toàn bộ cache & worker pool */
  disposeAll() {
    for (const url of [...this._texResolved.keys()]) this.dispose(url);
    for (const url of [...this._glbResolved.keys()]) this.dispose(url);
    this._texCache.clear();
    this._glbCache.clear();
    this._trackedTextures.clear();
    this._ktx2Urls.clear();
    this.ktx2Loader.dispose();
  }

  /**
   * Ước tính VRAM thực tế cho texture (theo định dạng nén BC1/BC7/ASTC/ETC2/RGBA8 × mipmap)
   * và geometry đang có trong scene + cache.
   */
  estimateVRAM(scene = null, presetName = 'Vua') {
    const texSet = new Set(this._trackedTextures);
    const geoSet = new Set();

    if (scene) {
      if (scene.environment?.isTexture) texSet.add(scene.environment);
      if (scene.background?.isTexture) texSet.add(scene.background);
      scene.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry) geoSet.add(o.geometry);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) collectMaterialTextures(m, texSet);
      });
    }

    let ktx2Bytes = 0;
    let uncompressedBytes = 0;
    let ktx2Count = 0;
    const formats = {};

    for (const tex of texSet) {
      const bytes = estimateTextureBytes(tex);
      const fname = formatNameForTexture(tex);
      formats[fname] = (formats[fname] || 0) + 1;
      if (tex.isCompressedTexture) {
        ktx2Bytes += bytes;
        ktx2Count++;
      } else {
        uncompressedBytes += bytes;
      }
    }

    let geoBytes = 0;
    for (const g of geoSet) geoBytes += estimateGeometryBytes(g);

    const texBytes = ktx2Bytes + uncompressedBytes;
    const totalBytes = texBytes + geoBytes;
    const infoMem = this.renderer?.info?.memory || { textures: texSet.size, geometries: geoSet.size };
    const budgetMB = VRAM_BUDGET_MB[presetName] || VRAM_BUDGET_MB.Vua;

    return {
      ktx2Enabled: this.ktx2Enabled,
      meshoptEnabled: this.meshoptEnabled,
      ktx2Textures: ktx2Count,
      ktx2Urls: [...this._ktx2Urls],
      trackedTextures: this._trackedTextures.size,
      totalTextures: texSet.size,
      rendererTextures: infoMem.textures,
      rendererGeometries: infoMem.geometries,
      ktx2VramMB: ktx2Bytes / 1048576,
      uncompressedVramMB: uncompressedBytes / 1048576,
      textureVramMB: texBytes / 1048576,
      geometryVramMB: geoBytes / 1048576,
      totalVramMB: totalBytes / 1048576,
      budgetMB,
      overBudget: totalBytes / 1048576 > budgetMB,
      formats,
    };
  }
}
