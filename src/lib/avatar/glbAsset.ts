/**
 * Binary glTF 2.0 (.glb) validator & metadata inspector for future native Filament avatar import.
 *
 * Strictly validates magic bytes, version, chunk bounds, max file size (25 MB),
 * rigged skin/mesh/animation counts, and viseme/blink morph target names.
 * Rejects malformed or oversized files. Never bundles copyrighted/unlicensed 3D models.
 */
export const MAX_GLB_BYTES = 25 * 1024 * 1024;
const GLB_MAGIC = 0x46546c67; // "glTF" little-endian
const CHUNK_JSON = 0x4e4f534a; // "JSON" little-endian

export type GlbValidationResult =
  | {
      ok: true;
      byteLength: number;
      version: number;
      meshCount: number;
      skinCount: number;
      animationCount: number;
      morphTargets: string[];
      hasLipSyncVisemes: boolean;
      hasBlinkTarget: boolean;
      copyright: string | null;
      generator: string | null;
    }
  | { ok: false; error: string };

export function validateGlbBuffer(buffer: ArrayBuffer | Uint8Array): GlbValidationResult {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength < 20) return { ok: false, error: 'GLB file too small (< 20 bytes).' };
  if (bytes.byteLength > MAX_GLB_BYTES) return { ok: false, error: 'GLB exceeds 25 MB mobile memory budget.' };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) return { ok: false, error: 'Invalid GLB magic header (expected glTF).' };
  const version = view.getUint32(4, true);
  if (version !== 2) return { ok: false, error: `Unsupported glTF version ${version} (expected 2).` };
  const declaredLen = view.getUint32(8, true);
  if (declaredLen !== bytes.byteLength) return { ok: false, error: 'GLB header length does not match actual byte size.' };

  const chunk0Len = view.getUint32(12, true);
  const chunk0Type = view.getUint32(16, true);
  if (chunk0Type !== CHUNK_JSON || 20 + chunk0Len > bytes.byteLength) {
    return { ok: false, error: 'GLB missing valid leading JSON chunk.' };
  }

  let gltf: {
    asset?: { copyright?: string; generator?: string };
    meshes?: { extras?: { targetNames?: string[] }; primitives?: { extras?: { targetNames?: string[] } }[] }[];
    skins?: unknown[];
    animations?: unknown[];
  };
  try {
    const jsonSlice = bytes.subarray(20, 20 + chunk0Len);
    const text = new TextDecoder('utf-8').decode(jsonSlice).replace(/\0+$/, '');
    gltf = JSON.parse(text) as typeof gltf;
  } catch {
    return { ok: false, error: 'GLB JSON chunk failed to parse.' };
  }

  const targetSet = new Set<string>();
  for (const mesh of gltf.meshes ?? []) {
    for (const name of mesh.extras?.targetNames ?? []) {
      if (typeof name === 'string') targetSet.add(name);
    }
    for (const prim of mesh.primitives ?? []) {
      for (const name of prim.extras?.targetNames ?? []) {
        if (typeof name === 'string') targetSet.add(name);
      }
    }
  }
  const morphTargets = Array.from(targetSet);
  const lowerTargets = morphTargets.map((n) => n.toLowerCase());
  const hasLipSyncVisemes = lowerTargets.some((n) => /viseme|mouthopen|jawopen|lipsync/.test(n));
  const hasBlinkTarget = lowerTargets.some((n) => /blink|eyelid/.test(n));

  return {
    ok: true,
    byteLength: bytes.byteLength,
    version,
    meshCount: Array.isArray(gltf.meshes) ? gltf.meshes.length : 0,
    skinCount: Array.isArray(gltf.skins) ? gltf.skins.length : 0,
    animationCount: Array.isArray(gltf.animations) ? gltf.animations.length : 0,
    morphTargets,
    hasLipSyncVisemes,
    hasBlinkTarget,
    copyright: typeof gltf.asset?.copyright === 'string' ? gltf.asset.copyright : null,
    generator: typeof gltf.asset?.generator === 'string' ? gltf.asset.generator : null,
  };
}

export const CUSTOM_GLB_META_KEY = 'vani.avatar.customGlb.v1';

export type CustomGlbMeta = {
  fileName: string;
  byteLength: number;
  meshCount: number;
  skinCount: number;
  animationCount: number;
  hasLipSyncVisemes: boolean;
  hasBlinkTarget: boolean;
  copyright: string | null;
  licenseConfirmed: boolean;
  sha256?: string;
  importedAt: number;
};

export function saveCustomGlbMeta(meta: CustomGlbMeta): void {
  try {
    localStorage.setItem(CUSTOM_GLB_META_KEY, JSON.stringify(meta));
  } catch {
    /* ignore storage quota */
  }
}

export function loadCustomGlbMeta(): CustomGlbMeta | null {
  try {
    const raw = localStorage.getItem(CUSTOM_GLB_META_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<CustomGlbMeta>;
    if (!p || typeof p.fileName !== 'string' || typeof p.byteLength !== 'number') return null;
    return p as CustomGlbMeta;
  } catch {
    return null;
  }
}

export function clearCustomGlbMeta(): void {
  try {
    localStorage.removeItem(CUSTOM_GLB_META_KEY);
  } catch {
    /* ignore */
  }
}
