import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import type { AvatarConfig, ExpressionState, OutfitPreset } from '../types/soul';

export type VrmMaterialSlot = 'hair' | 'skin' | 'eye' | 'outfit' | 'accessory' | 'other';

export interface VrmPresetOption {
  id: string;
  label: string;
  url: string;
  description: string;
}

export const BUILTIN_VRM_PRESETS: VrmPresetOption[] = [
  {
    id: 'stylized-bust',
    label: 'Stylized Studio Bust (Built-in)',
    url: '',
    description: 'High-detail procedural portrait bust with layered hair, catchlight eyes, and tailored outfits.',
  },
  {
    id: 'vrm-avatar-sample',
    label: 'VRM1 Reference Avatar (Sample)',
    url: 'https://pixiv.github.io/three-vrm/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm',
    description: 'Official @pixiv/three-vrm rigged VRM 1.0 character model (requires external network access).',
  },
];

export const OUTFIT_MATERIAL_SPECS: Record<
  OutfitPreset,
  { primary: string; accent: string; inner: string; roughness: number; metalness: number }
> = {
  knit: { primary: '#CFC2B0', accent: '#B8A692', inner: '#B8AA98', roughness: 0.9, metalness: 0.02 },
  blazer: { primary: '#252A34', accent: '#3B4252', inner: '#EAE6E0', roughness: 0.46, metalness: 0.08 },
  hoodie: { primary: '#2D3230', accent: '#4C7A67', inner: '#1C201E', roughness: 0.9, metalness: 0.01 },
  linen: { primary: '#63765D', accent: '#D8CDBF', inner: '#EAE3D6', roughness: 0.78, metalness: 0.02 },
};

export function classifyVrmMaterialSlot(materialName: string, meshNames: string[] = []): VrmMaterialSlot {
  const hay = `${materialName} ${meshNames.join(' ')}`.toLowerCase();
  if (!hay.trim()) return 'other';

  if (/(glass|frame|headphone|earphone|earcup|hat|cap|beanie|visor)/i.test(hay)) {
    return 'accessory';
  }
  if (/(hair|bang|fringe|ponytail|braid|strand|locks|ahoge|brow)/i.test(hay)) {
    return 'hair';
  }
  if (/(iris|pupil|cornea|eyeball|eye_r|eye_l|\beye\b)/i.test(hay) && !/(lash|lid|sclera|white|line|shadow)/i.test(hay)) {
    return 'eye';
  }
  if (/(cloth|shirt|coat|jacket|knit|hoodie|sweater|blazer|dress|top|skirt|pants|outfit|suit|collar|tie|vest|sleeve|shoe|boot)/i.test(hay)) {
    return 'outfit';
  }
  if (/(skin|face|head|body|neck|ear|hand|arm|leg|flesh|cheek|nose)/i.test(hay) && !/(sclera|white|teeth|tongue|mouth|lip)/i.test(hay)) {
    return 'skin';
  }
  return 'other';
}

const _tmpColor = new THREE.Color();
const _tmpShade = new THREE.Color();

interface MToonLikeMaterial extends THREE.Material {
  color?: THREE.Color;
  shadeColorFactor?: THREE.Color;
  roughness?: number;
  metalness?: number;
  uniforms?: {
    litFactor?: { value: THREE.Color };
    shadeColorFactor?: { value: THREE.Color };
  };
}

function setMaterialTint(mat: THREE.Material, hexColor: string, roughness?: number, metalness?: number): void {
  const m = mat as MToonLikeMaterial;
  _tmpColor.set(hexColor);
  _tmpShade.copy(_tmpColor).multiplyScalar(0.62);

  if (m.color && typeof m.color.copy === 'function') {
    m.color.copy(_tmpColor);
  }
  if (m.uniforms?.litFactor?.value) {
    m.uniforms.litFactor.value.copy(_tmpColor);
  }
  if (m.shadeColorFactor && typeof m.shadeColorFactor.copy === 'function') {
    m.shadeColorFactor.copy(_tmpShade);
  }
  if (m.uniforms?.shadeColorFactor?.value) {
    m.uniforms.shadeColorFactor.value.copy(_tmpShade);
  }
  if (typeof roughness === 'number' && typeof m.roughness === 'number') {
    m.roughness = roughness;
  }
  if (typeof metalness === 'number' && typeof m.metalness === 'number') {
    m.metalness = metalness;
  }
  mat.needsUpdate = true;
}

/**
 * Binds Hair, Skin, Eyes, Wardrobe Outfit PBR attributes, and Accessory mesh visibility onto a loaded VRM.
 */
export function applyAvatarConfigToVrm(vrm: VRM, config: AvatarConfig): void {
  const matToMeshNames = new Map<THREE.Material, string[]>();
  const outfitSpec = OUTFIT_MATERIAL_SPECS[config.outfit];

  vrm.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const lowerName = (obj.name || '').toLowerCase();

    // Toggle named accessory / outfit mesh groups if present on the VRM model
    if (/(glass|spectacle|eyewear)/i.test(lowerName)) {
      obj.visible = config.accessory === 'glasses';
    } else if (/(headphone|earphone|headset)/i.test(lowerName)) {
      obj.visible = config.accessory === 'headphones';
    }

    if (mesh.isMesh && mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const list = matToMeshNames.get(mat) || [];
        list.push(obj.name || '');
        matToMeshNames.set(mat, list);
      }
    }
  });

  const materials = vrm.materials && vrm.materials.length > 0 ? vrm.materials : Array.from(matToMeshNames.keys());
  for (const mat of materials) {
    const slot = classifyVrmMaterialSlot(mat.name || '', matToMeshNames.get(mat) || []);
    if (slot === 'hair') {
      setMaterialTint(mat, config.hairColor);
    } else if (slot === 'skin') {
      setMaterialTint(mat, config.skinTone);
    } else if (slot === 'eye') {
      setMaterialTint(mat, config.eyeColor);
    } else if (slot === 'outfit') {
      const isAccent = /(accent|trim|collar|tie|ribbon|button|stripe)/i.test(mat.name || '');
      setMaterialTint(
        mat,
        isAccent ? outfitSpec.accent : outfitSpec.primary,
        outfitSpec.roughness,
        outfitSpec.metalness
      );
    }
  }
}

/**
 * Smooth natural blinking curve (0 = open, 1 = closed) with occasional double-blinks.
 */
export function computeBlinkValue(elapsedSec: number): number {
  const cycle = 4.1;
  const phase = elapsedSec % cycle;
  // Primary blink at 3.65s -> 3.85s
  if (phase >= 3.65 && phase <= 3.85) {
    const u = (phase - 3.65) / 0.2;
    return Math.sin(u * Math.PI);
  }
  // Subtle secondary double-blink every 3rd cycle
  const cycleIndex = Math.floor(elapsedSec / cycle);
  if (cycleIndex % 3 === 1 && phase >= 3.9 && phase <= 4.06) {
    const u = (phase - 3.9) / 0.16;
    return Math.sin(u * Math.PI) * 0.9;
  }
  return 0;
}

/**
 * Maps Dollhouse expression states to VRM expression preset weights.
 */
export function computeVrmExpressionWeights(expression: ExpressionState): Record<string, number> {
  return {
    neutral: expression === 'neutral' ? 0.55 : 0.2,
    happy: expression === 'happy' ? 0.56 : expression === 'amused' ? 0.48 : 0.06,
    relaxed: expression === 'caring' ? 0.45 : expression === 'thoughtful' ? 0.38 : 0.1,
    surprised: expression === 'surprised' ? 0.58 : expression === 'curious' ? 0.28 : 0,
  };
}

/**
 * Produces smooth multi-viseme lip-sync weights (aa, ih, ou, ee, oh) driven by TTS amplitude.
 */
export function computeLipSyncVisemes(
  speakingLevel: number,
  elapsedSec: number
): { aa: number; ih: number; ou: number; ee: number; oh: number } {
  const level = Math.max(0, Math.min(1, speakingLevel));
  if (level <= 0.02) {
    return { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
  }
  const s = elapsedSec * 11.5;
  const wAa = Math.max(0, Math.sin(s) * 0.5 + 0.5);
  const wIh = Math.max(0, Math.sin(s * 1.37 + 1.2) * 0.5 + 0.35);
  const wOu = Math.max(0, Math.sin(s * 0.83 + 2.4) * 0.5 + 0.25);
  const wEe = Math.max(0, Math.sin(s * 1.61 + 3.8) * 0.45 + 0.2);
  const wOh = Math.max(0, Math.sin(s * 1.13 + 5.1) * 0.5 + 0.3);
  const norm = Math.max(1, wAa + wIh + wOu + wEe + wOh);

  return {
    aa: Math.min(1, (wAa / norm) * level * 2.2),
    ih: Math.min(1, (wIh / norm) * level * 1.8),
    ou: Math.min(1, (wOu / norm) * level * 1.6),
    ee: Math.min(1, (wEe / norm) * level * 1.5),
    oh: Math.min(1, (wOh / norm) * level * 1.8),
  };
}
