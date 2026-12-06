import * as THREE from 'three';
import type { AvatarConfig, ExpressionState, RoomPreset } from '../types/soul';
import {
  OUTFIT_MATERIAL_SPECS,
  computeBlinkValue,
  computeLipSyncVisemes,
} from './vrmAvatarHelpers';

export interface StudioRoomPalette {
  bg: string;
  floor: string;
  plinth: string;
  wall: string;
  slat: string;
  accent: string;
  warmLight: string;
  rimLight: string;
}

export const MOODY_ROOM_PALETTES: Record<RoomPreset, StudioRoomPalette> = {
  studio: {
    bg: '#07070b',
    floor: '#0e0e14',
    plinth: '#16161f',
    wall: '#0a0a0f',
    slat: '#111119',
    accent: '#ff3b5c',
    warmLight: '#ffd8b8',
    rimLight: '#ff3b5c',
  },
  cafe: {
    bg: '#0d0907',
    floor: '#17110d',
    plinth: '#211813',
    wall: '#120d0a',
    slat: '#1c140f',
    accent: '#f59e0b',
    warmLight: '#ffe1bd',
    rimLight: '#e07a5f',
  },
  conservatory: {
    bg: '#070e0a',
    floor: '#0e1912',
    plinth: '#15241b',
    wall: '#0a140f',
    slat: '#122119',
    accent: '#4ade80',
    warmLight: '#fff0d4',
    rimLight: '#7c5cff',
  },
  loft: {
    bg: '#080a11',
    floor: '#10131e',
    plinth: '#161b29',
    wall: '#0c0f18',
    slat: '#131726',
    accent: '#7c5cff',
    warmLight: '#ffe4c4',
    rimLight: '#7c5cff',
  },
};

export interface StylizedBustHandle {
  root: THREE.Group;
  headPivot: THREE.Group;
  torsoGroup: THREE.Group;
  applyConfig: (config: AvatarConfig) => void;
  update: (params: {
    elapsedSec: number;
    speakingLevel: number;
    expression: ExpressionState;
    pointerX: number;
    pointerY: number;
    gesture: { type: 'wave' | 'nod' | 'tilt' | 'smile'; elapsedSec: number } | null;
  }) => void;
  dispose: () => void;
}

export interface StudioRoomHandle {
  group: THREE.Group;
  lampLight: THREE.PointLight;
  applyRoom: (room: RoomPreset) => void;
  dispose: () => void;
}

function createIrisTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.48;

    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(cx, cy, r * 0.16, cx, cy, r);
    grad.addColorStop(0.0, '#f5f5f7');
    grad.addColorStop(0.32, '#e2e4ea');
    grad.addColorStop(0.76, '#9da4b2');
    grad.addColorStop(0.92, '#343842');
    grad.addColorStop(1.0, '#14161c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 96; i++) {
      const ang = (i / 96) * Math.PI * 2;
      const inner = r * (0.28 + (i % 3) * 0.04);
      const outer = r * (0.82 + (i % 5) * 0.025);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.3)' : 'rgba(18,20,28,0.25)';
      ctx.lineWidth = i % 4 === 0 ? 1.8 : 1.0;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      ctx.lineTo(Math.cos(ang) * outer, Math.sin(ang) * outer);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#07070a';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createFabricBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const shade = (x + y) % 8 === 0 ? 156 : 106;
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(x, y, 2, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createWindowBokehTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#181c30');
    bg.addColorStop(0.55, '#131220');
    bg.addColorStop(1, '#1e131b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const bokeh = [
      { x: 64, y: 92, r: 46, color: 'rgba(255, 208, 165, 0.28)' },
      { x: 178, y: 126, r: 60, color: 'rgba(130, 110, 255, 0.24)' },
      { x: 112, y: 215, r: 54, color: 'rgba(255, 90, 125, 0.22)' },
      { x: 192, y: 280, r: 38, color: 'rgba(255, 224, 185, 0.25)' },
      { x: 56, y: 310, r: 42, color: 'rgba(140, 165, 255, 0.18)' },
    ];
    for (const orb of bokeh) {
      const g = ctx.createRadialGradient(orb.x, orb.y, orb.r * 0.12, orb.x, orb.y, orb.r);
      g.addColorStop(0, orb.color);
      g.addColorStop(0.65, orb.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(8, 8, 12, 0.52)';
    ctx.fillRect(w * 0.49, 0, 6, h);
    ctx.fillRect(0, h * 0.46, w, 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, size * 0.05, cx, cx, size * 0.48);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sculpts a smooth stylized-realism head silhouette with refined cheekbones, jaw taper, and chin
 * without harsh eye socket crevices that cause shadow acne.
 */
function createSculptedHeadGeometry(): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.142, 48, 40);
  const pos = geom.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    y *= 1.15;
    z *= 0.96;

    // Smooth jawline taper & delicate chin
    if (y < -0.008) {
      const jawT = Math.min(1, (-0.008 - y) / 0.155);
      const widthScale = 1 - jawT * 0.43;
      x *= widthScale;
      if (z > 0) {
        z *= 1 - jawT * 0.2;
        if (Math.abs(x) < 0.04 && y < -0.085) {
          z += 0.011 * (1 - Math.abs(x) / 0.04);
        }
      } else {
        z *= 1 - jawT * 0.34;
      }
    }

    // Gentle mid-face cheekbone fullness
    if (z > 0.035 && y > -0.04 && y < 0.02) {
      const absX = Math.abs(x);
      if (absX > 0.042 && absX < 0.11) {
        const bell = Math.sin(((absX - 0.042) / 0.068) * Math.PI);
        z += bell * 0.007;
      }
    }

    // Ultra-gentle orbital plane smoothing so eyes sit flush without self-shadowing
    if (z > 0.095 && y > -0.004 && y < 0.042) {
      const d = Math.min(
        Math.hypot(x + 0.043, y - 0.015),
        Math.hypot(x - 0.043, y - 0.015)
      );
      if (d < 0.028) {
        z -= (1 - d / 0.028) * 0.003;
      }
    }

    pos.setXYZ(i, x, y, z);
  }

  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a smooth tapered curve tube for layered hair locks, brows, and tailored collars.
 */
function createTaperedStrandGeometry(
  points: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  tubularSegments = 24,
  radialSegments = 10,
  flattenRatio = 0.58
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geom = new THREE.TubeGeometry(curve, tubularSegments, baseRadius, radialSegments, false);
  const pos = geom.attributes.position;
  const ringVerts = radialSegments + 1;

  for (let s = 0; s <= tubularSegments; s++) {
    const t = s / tubularSegments;
    const center = curve.getPointAt(t);
    const rootEase = Math.sin(Math.min(1, t * 2.4) * Math.PI * 0.5);
    const tipTaper = 1 - Math.pow(t, 1.35) * (1 - tipRadius / baseRadius);
    const scale = Math.max(0.08, Math.min(1.12, rootEase * tipTaper));

    for (let r = 0; r < ringVerts; r++) {
      const idx = s * ringVerts + r;
      if (idx >= pos.count) continue;
      const dx = (pos.getX(idx) - center.x) * scale;
      const dy = (pos.getY(idx) - center.y) * scale;
      const dz = (pos.getZ(idx) - center.z) * scale * flattenRatio;
      pos.setXYZ(idx, center.x + dx, center.y + dy, center.z + dz);
    }
  }

  geom.computeVertexNormals();
  return geom;
}

export function buildStudioRoom(
  maxAnisotropy: number,
  isSoftwareGl: boolean
): StudioRoomHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0e0e14',
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const floorGeo = track(new THREE.CylinderGeometry(4.2, 4.2, 0.08, 48));
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.04;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  const plinthMat = track(
    new THREE.MeshStandardMaterial({
      color: '#16161f',
      roughness: 0.55,
      metalness: 0.25,
    })
  );
  const plinthGeo = track(new THREE.CylinderGeometry(0.68, 0.74, 0.04, 48));
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.y = 0.02;
  plinthMesh.receiveShadow = true;
  group.add(plinthMesh);

  const contactTex = track(createContactShadowTexture());
  const contactGeo = track(new THREE.PlaneGeometry(1.15, 1.15));
  const contactMat = track(
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
    })
  );
  const contactMesh = new THREE.Mesh(contactGeo, contactMat);
  contactMesh.rotation.x = -Math.PI / 2;
  contactMesh.position.y = 0.042;
  group.add(contactMesh);

  const wallMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0a0a0f',
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.BackSide,
    })
  );
  const wallGeo = track(
    new THREE.CylinderGeometry(3.4, 3.4, 4.4, 48, 1, true, Math.PI * 0.62, Math.PI * 0.76)
  );
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.position.y = 1.95;
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  // Moody architectural fluted slats with subtle satin sheen to catch rim & lamp light
  const slatCount = 19;
  const slatGeo = track(new THREE.BoxGeometry(0.082, 3.4, 0.075));
  const slatMat = track(
    new THREE.MeshStandardMaterial({
      color: '#111119',
      roughness: 0.52,
      metalness: 0.24,
    })
  );
  const slats = new THREE.InstancedMesh(slatGeo, slatMat, slatCount);
  slats.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < slatCount; i++) {
    const t = i / (slatCount - 1) - 0.5;
    const angle = t * 1.15;
    const radius = 2.45;
    dummy.position.set(Math.sin(angle) * radius, 1.7, -Math.cos(angle) * radius + 0.35);
    dummy.rotation.set(0, -angle, 0);
    dummy.updateMatrix();
    slats.setMatrixAt(i, dummy.matrix);
  }
  slats.instanceMatrix.needsUpdate = true;
  group.add(slats);

  // Frosted atmospheric window bokeh backdrop panel framed behind right shoulder
  const bokehTex = track(createWindowBokehTexture(maxAnisotropy));
  const windowFrameMat = track(
    new THREE.MeshStandardMaterial({ color: '#111118', roughness: 0.38, metalness: 0.45 })
  );
  const windowFrameGeo = track(new THREE.BoxGeometry(0.84, 1.28, 0.05));
  const windowFrame = new THREE.Mesh(windowFrameGeo, windowFrameMat);
  windowFrame.position.set(0.82, 1.54, -1.52);
  windowFrame.rotation.y = -0.32;
  group.add(windowFrame);

  const windowPaneMat = track(
    new THREE.MeshBasicMaterial({
      map: bokehTex,
      transparent: true,
      opacity: 0.9,
    })
  );
  const windowPaneGeo = track(new THREE.PlaneGeometry(0.76, 1.2));
  const windowPane = new THREE.Mesh(windowPaneGeo, windowPaneMat);
  windowPane.position.set(0, 0, 0.028);
  windowFrame.add(windowPane);

  // Sculpted warm architectural studio floor lamp on the left edge of frame
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-0.82, 0, -1.16);
  group.add(lampGroup);

  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: '#282324',
      roughness: 0.34,
      metalness: 0.76,
    })
  );
  const lampBaseGeo = track(new THREE.CylinderGeometry(0.15, 0.19, 0.04, 24));
  const lampBase = new THREE.Mesh(lampBaseGeo, brassMat);
  lampBase.position.y = 0.02;
  lampGroup.add(lampBase);

  const lampStemGeo = track(new THREE.CylinderGeometry(0.015, 0.019, 1.44, 14));
  const lampStem = new THREE.Mesh(lampStemGeo, brassMat);
  lampStem.position.y = 0.74;
  lampGroup.add(lampStem);

  const lampShadeGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.045, 0.2),
        new THREE.Vector2(0.12, 0.13),
        new THREE.Vector2(0.175, 0.0),
      ],
      28
    )
  );
  const lampShadeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#17171f',
      roughness: 0.42,
      metalness: 0.45,
      side: THREE.DoubleSide,
    })
  );
  const lampShade = new THREE.Mesh(lampShadeGeo, lampShadeMat);
  lampShade.position.set(0.05, 1.38, 0.05);
  lampShade.rotation.z = -0.24;
  lampGroup.add(lampShade);

  const lampGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffd8b8',
      emissive: '#ff9e5e',
      emissiveIntensity: 1.9,
      roughness: 0.2,
    })
  );
  const lampBulbGeo = track(new THREE.SphereGeometry(0.06, 18, 18));
  const lampBulb = new THREE.Mesh(lampBulbGeo, lampGlowMat);
  lampBulb.position.set(0.05, 1.4, 0.05);
  lampGroup.add(lampBulb);

  const lampLight = new THREE.PointLight('#ffd8b8', isSoftwareGl ? 0.95 : 1.3, 3.8, 1.7);
  lampLight.position.set(-0.72, 1.38, -1.04);
  group.add(lampLight);

  const applyRoom = (room: RoomPreset) => {
    const pal = MOODY_ROOM_PALETTES[room];
    floorMat.color.set(pal.floor);
    plinthMat.color.set(pal.plinth);
    wallMat.color.set(pal.wall);
    slatMat.color.set(pal.slat);
    lampGlowMat.color.set(pal.warmLight);
    lampGlowMat.emissive.set(pal.accent);
    lampLight.color.set(pal.warmLight);
  };

  applyRoom('studio');

  return {
    group,
    lampLight,
    applyRoom,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

/**
 * Builds the zero-asset high-detail stylized 3D portrait bust (aligned with VRM portrait height).
 */
export function buildStylizedBust(maxAnisotropy: number): StylizedBustHandle {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const irisTex = track(createIrisTexture(maxAnisotropy));
  const fabricBumpTex = track(createFabricBumpTexture(maxAnisotropy));

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#f2c8b4',
      roughness: 0.46,
      metalness: 0.01,
      sheen: 0.25,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#ffcab8'),
      clearcoat: 0.04,
      clearcoatRoughness: 0.65,
    })
  );

  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#2c221e',
      roughness: 0.36,
      metalness: 0.06,
      clearcoat: 0.45,
      clearcoatRoughness: 0.34,
      sheen: 0.55,
      sheenRoughness: 0.42,
      sheenColor: new THREE.Color('#6a554c'),
    })
  );

  const outfitPrimaryMat = track(
    new THREE.MeshStandardMaterial({
      color: OUTFIT_MATERIAL_SPECS.knit.primary,
      roughness: OUTFIT_MATERIAL_SPECS.knit.roughness,
      metalness: OUTFIT_MATERIAL_SPECS.knit.metalness,
      bumpMap: fabricBumpTex,
      bumpScale: 0.004,
    })
  );

  const outfitAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: OUTFIT_MATERIAL_SPECS.knit.accent,
      roughness: 0.48,
      metalness: 0.08,
    })
  );

  const outfitInnerMat = track(
    new THREE.MeshStandardMaterial({
      color: OUTFIT_MATERIAL_SPECS.knit.inner,
      roughness: 0.72,
      metalness: 0.02,
    })
  );

  const scleraMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#f8f7f5',
      roughness: 0.16,
      clearcoat: 0.6,
      clearcoatRoughness: 0.1,
    })
  );

  const irisMat = track(
    new THREE.MeshStandardMaterial({
      color: '#8c5a3c',
      map: irisTex,
      roughness: 0.18,
      metalness: 0.04,
    })
  );

  const corneaMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.04,
      metalness: 0.0,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    })
  );

  const catchlightMat = track(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const lashMat = track(new THREE.MeshStandardMaterial({ color: '#141114', roughness: 0.45 }));
  const lipMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#b66462',
      roughness: 0.36,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
    })
  );
  const mouthCavityMat = track(new THREE.MeshBasicMaterial({ color: '#271014' }));
  const frameMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: '#c0c4cf',
      roughness: 0.24,
      metalness: 0.82,
    })
  );
  const lensGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#dce8ff',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      roughness: 0.05,
      clearcoat: 1.0,
    })
  );
  const cushionMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1b1b22',
      roughness: 0.72,
      metalness: 0.08,
    })
  );
  const standMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1f1f27',
      roughness: 0.32,
      metalness: 0.78,
    })
  );

  // Minimalist Atelier Bust Stand
  const standBaseGeo = track(new THREE.CylinderGeometry(0.14, 0.18, 0.05, 32));
  const standBase = new THREE.Mesh(standBaseGeo, standMat);
  standBase.position.y = 0.065;
  root.add(standBase);

  const standRodGeo = track(new THREE.CylinderGeometry(0.024, 0.03, 0.9, 16));
  const standRod = new THREE.Mesh(standRodGeo, standMat);
  standRod.position.y = 0.51;
  root.add(standRod);

  // Sculpted Upper Torso & Tailored Shoulders
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.94, 0);
  root.add(torsoGroup);

  const torsoGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.14, 0.01),
        new THREE.Vector2(0.18, 0.09),
        new THREE.Vector2(0.215, 0.2),
        new THREE.Vector2(0.2, 0.27),
        new THREE.Vector2(0.105, 0.31),
        new THREE.Vector2(0.06, 0.325),
      ],
      36
    )
  );
  const torsoMesh = new THREE.Mesh(torsoGeo, outfitPrimaryMat);
  torsoMesh.scale.set(1.12, 1.0, 0.68);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  const sleeveGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.058, 0.02),
        new THREE.Vector2(0.072, 0.16),
        new THREE.Vector2(0.076, 0.24),
        new THREE.Vector2(0.01, 0.28),
      ],
      24
    )
  );
  const leftSleeve = new THREE.Mesh(sleeveGeo, outfitPrimaryMat);
  leftSleeve.position.set(-0.228, 0.0, 0.0);
  leftSleeve.rotation.z = -0.14;
  leftSleeve.castShadow = true;
  torsoGroup.add(leftSleeve);

  const rightSleeve = new THREE.Mesh(sleeveGeo, outfitPrimaryMat);
  rightSleeve.position.set(0.228, 0.0, 0.0);
  rightSleeve.rotation.z = 0.14;
  rightSleeve.castShadow = true;
  torsoGroup.add(rightSleeve);

  // Smooth neck extending cleanly up into the jaw base
  const neckGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.092, 0.0),
        new THREE.Vector2(0.07, 0.03),
        new THREE.Vector2(0.054, 0.09),
        new THREE.Vector2(0.05, 0.175),
        new THREE.Vector2(0.056, 0.22),
      ],
      28
    )
  );
  const neckMesh = new THREE.Mesh(neckGeo, skinMat);
  neckMesh.position.set(0, 0.27, -0.005);
  neckMesh.scale.set(0.95, 1, 0.92);
  torsoGroup.add(neckMesh);

  // --------------------------------------------------------------------------
  // 4 Tailored Outfit Collar & Lapel Silhouettes (sitting cleanly proud on chest)
  // --------------------------------------------------------------------------
  const knitCollarGroup = new THREE.Group();
  const turtleneckGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.096, 0.0),
        new THREE.Vector2(0.088, 0.042),
        new THREE.Vector2(0.082, 0.08),
        new THREE.Vector2(0.064, 0.086),
        new THREE.Vector2(0.062, 0.045),
      ],
      32
    )
  );
  const turtleneck = new THREE.Mesh(turtleneckGeo, outfitPrimaryMat);
  turtleneck.position.set(0, 0.272, -0.004);
  turtleneck.scale.set(0.98, 1, 0.94);
  const knitRibGeo = track(new THREE.TorusGeometry(0.094, 0.013, 10, 32));
  const knitRib = new THREE.Mesh(knitRibGeo, outfitAccentMat);
  knitRib.rotation.x = Math.PI / 2 - 0.12;
  knitRib.position.set(0, 0.278, 0.01);
  knitCollarGroup.add(turtleneck, knitRib);
  torsoGroup.add(knitCollarGroup);

  const blazerCollarGroup = new THREE.Group();
  // Crisp V-neck inner shirt chest panel sitting cleanly between the lapels
  const vShirtShape = new THREE.Shape();
  vShirtShape.moveTo(0.0, 0.0);
  vShirtShape.lineTo(-0.062, 0.19);
  vShirtShape.lineTo(0.062, 0.19);
  vShirtShape.closePath();
  const vShirtGeo = track(
    new THREE.ExtrudeGeometry(vShirtShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
  );
  const vShirt = new THREE.Mesh(vShirtGeo, outfitInnerMat);
  vShirt.position.set(0, 0.1, 0.151);
  vShirt.rotation.x = -0.08;
  blazerCollarGroup.add(vShirt);

  // Outward-flaring notched blazer lapel (defined in local coordinates for left side, mirrored for right)
  const lapelShape = new THREE.Shape();
  lapelShape.moveTo(0.0, 0.0);
  lapelShape.lineTo(-0.064, 0.19);
  lapelShape.lineTo(-0.094, 0.175);
  lapelShape.lineTo(-0.072, 0.138);
  lapelShape.lineTo(-0.098, 0.125);
  lapelShape.lineTo(-0.02, 0.005);
  lapelShape.closePath();

  const lapelGeo = track(
    new THREE.ExtrudeGeometry(lapelShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    })
  );
  const leftLapel = new THREE.Mesh(lapelGeo, outfitAccentMat);
  leftLapel.position.set(-0.004, 0.1, 0.156);
  leftLapel.rotation.set(-0.08, -0.14, 0);
  const rightLapel = new THREE.Mesh(lapelGeo, outfitAccentMat);
  rightLapel.position.set(0.004, 0.1, 0.156);
  rightLapel.scale.x = -1;
  rightLapel.rotation.set(-0.08, 0.14, 0);
  blazerCollarGroup.add(leftLapel, rightLapel);
  torsoGroup.add(blazerCollarGroup);

  const hoodieCollarGroup = new THREE.Group();
  const hoodRimGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(-0.095, 0.295, 0.05),
        new THREE.Vector3(-0.12, 0.322, -0.05),
        new THREE.Vector3(0.0, 0.332, -0.125),
        new THREE.Vector3(0.12, 0.322, -0.05),
        new THREE.Vector3(0.095, 0.295, 0.05),
        new THREE.Vector3(0.0, 0.245, 0.15),
        new THREE.Vector3(-0.095, 0.295, 0.05),
      ],
      0.036,
      0.036,
      36,
      12,
      0.85
    )
  );
  const hoodRim = new THREE.Mesh(hoodRimGeo, outfitPrimaryMat);
  const drawcordLGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(-0.038, 0.255, 0.148),
        new THREE.Vector3(-0.044, 0.19, 0.165),
        new THREE.Vector3(-0.042, 0.115, 0.158),
      ],
      0.0055,
      0.005,
      12,
      8,
      1.0
    )
  );
  const drawcordRGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(0.038, 0.255, 0.148),
        new THREE.Vector3(0.044, 0.19, 0.165),
        new THREE.Vector3(0.042, 0.115, 0.158),
      ],
      0.0055,
      0.005,
      12,
      8,
      1.0
    )
  );
  hoodieCollarGroup.add(
    hoodRim,
    new THREE.Mesh(drawcordLGeo, outfitAccentMat),
    new THREE.Mesh(drawcordRGeo, outfitAccentMat)
  );
  torsoGroup.add(hoodieCollarGroup);

  const linenCollarGroup = new THREE.Group();
  const campCollarGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(-0.058, 0.225, 0.148),
        new THREE.Vector3(-0.098, 0.29, 0.055),
        new THREE.Vector3(0.0, 0.308, -0.09),
        new THREE.Vector3(0.098, 0.29, 0.055),
        new THREE.Vector3(0.058, 0.225, 0.148),
      ],
      0.022,
      0.018,
      30,
      10,
      0.55
    )
  );
  const linenTeeGeo = track(new THREE.TorusGeometry(0.078, 0.014, 10, 28));
  const linenTee = new THREE.Mesh(linenTeeGeo, outfitInnerMat);
  linenTee.rotation.x = Math.PI / 2 - 0.18;
  linenTee.position.set(0, 0.285, 0.012);
  linenCollarGroup.add(new THREE.Mesh(campCollarGeo, outfitPrimaryMat), linenTee);
  torsoGroup.add(linenCollarGroup);

  // --------------------------------------------------------------------------
  // Sculpted Head Pivot
  // --------------------------------------------------------------------------
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.505, 0.006);
  torsoGroup.add(headPivot);

  const headGeo = track(createSculptedHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = false; // Prevent self-shadow acne across cheekbones/eye sockets
  headPivot.add(headMesh);

  // Sculpted Ears
  const earGeo = track(new THREE.SphereGeometry(0.026, 16, 14));
  const leftEar = new THREE.Mesh(earGeo, skinMat);
  leftEar.position.set(-0.132, -0.012, -0.012);
  leftEar.scale.set(0.42, 1.15, 0.68);
  leftEar.rotation.y = -0.22;
  const rightEar = new THREE.Mesh(earGeo, skinMat);
  rightEar.position.set(0.132, -0.012, -0.012);
  rightEar.scale.set(0.42, 1.15, 0.68);
  rightEar.rotation.y = 0.22;
  headPivot.add(leftEar, rightEar);

  // Delicate Sculpted Nose Bridge + Tip
  const noseBridgeGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(0, 0.026, 0.128),
        new THREE.Vector3(0, 0.0, 0.141),
        new THREE.Vector3(0, -0.024, 0.147),
      ],
      0.009,
      0.011,
      12,
      10,
      0.8
    )
  );
  const noseTipGeo = track(new THREE.SphereGeometry(0.0105, 14, 12));
  const noseBridge = new THREE.Mesh(noseBridgeGeo, skinMat);
  const noseTip = new THREE.Mesh(noseTipGeo, skinMat);
  noseTip.position.set(0, -0.024, 0.145);
  noseTip.scale.set(1.05, 0.78, 0.9);
  headPivot.add(noseBridge, noseTip);

  // --------------------------------------------------------------------------
  // Expressive Glossy Eyes with Iris Texture, Cornea Catchlights & Front Eyelids
  // --------------------------------------------------------------------------
  const buildEyeRig = (side: -1 | 1) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.043, 0.015, 0.121);
    eyeGroup.rotation.y = side * 0.13;

    const scleraGeo = track(new THREE.SphereGeometry(0.022, 24, 18));
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.scale.set(1.12, 0.88, 0.62);
    eyeGroup.add(sclera);

    const irisGeo = track(new THREE.CircleGeometry(0.0128, 28));
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(0, 0, 0.0142);
    eyeGroup.add(iris);

    const corneaGeo = track(
      new THREE.SphereGeometry(0.0145, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.42)
    );
    const cornea = new THREE.Mesh(corneaGeo, corneaMat);
    cornea.rotation.x = Math.PI / 2;
    cornea.position.set(0, 0, 0.0055);
    eyeGroup.add(cornea);

    const catchlightGeo = track(new THREE.SphereGeometry(0.0026, 10, 10));
    const catchlight = new THREE.Mesh(catchlightGeo, catchlightMat);
    catchlight.position.set(0.0044, 0.0042, 0.0172);
    eyeGroup.add(catchlight);

    const catchlightSubGeo = track(new THREE.SphereGeometry(0.0013, 8, 8));
    const catchlightSub = new THREE.Mesh(catchlightSubGeo, catchlightMat);
    catchlightSub.position.set(-0.0038, -0.0038, 0.0165);
    eyeGroup.add(catchlightSub);

    // Front-only upper eyelid dome (theta 0.15 -> PI - 0.15) so it never wraps/clips behind
    const eyelidPivot = new THREE.Group();
    const upperLidGeo = track(
      new THREE.SphereGeometry(0.0242, 20, 12, 0.18, Math.PI - 0.36, 0, Math.PI * 0.45)
    );
    const upperLid = new THREE.Mesh(upperLidGeo, skinMat);
    upperLid.scale.set(1.14, 0.94, 0.72);
    upperLid.rotation.x = -0.34;
    eyelidPivot.add(upperLid);

    const lashGeo = track(
      createTaperedStrandGeometry(
        [
          new THREE.Vector3(-0.022 * side, 0.002, 0.012),
          new THREE.Vector3(0, 0.013, 0.018),
          new THREE.Vector3(0.023 * side, 0.003, 0.011),
        ],
        0.0024,
        0.0016,
        14,
        8,
        0.8
      )
    );
    const lash = new THREE.Mesh(lashGeo, lashMat);
    eyelidPivot.add(lash);

    eyeGroup.add(eyelidPivot);
    headPivot.add(eyeGroup);
    return { eyeGroup, eyelidPivot };
  };

  const leftEyeRig = buildEyeRig(-1);
  const rightEyeRig = buildEyeRig(1);

  const buildBrow = (side: -1 | 1) => {
    const browGeo = track(
      createTaperedStrandGeometry(
        [
          new THREE.Vector3(side * 0.021, 0.0, 0.004),
          new THREE.Vector3(side * 0.044, 0.0055, 0.001),
          new THREE.Vector3(side * 0.068, -0.002, -0.01),
        ],
        0.0038,
        0.0016,
        14,
        8,
        0.55
      )
    );
    const mesh = new THREE.Mesh(browGeo, hairMat);
    mesh.position.set(0, 0.044, 0.128);
    headPivot.add(mesh);
    return mesh;
  };
  const leftBrow = buildBrow(-1);
  const rightBrow = buildBrow(1);

  // Sculpted Closed-at-Rest Lips & Mouth Cavity (Revealed Only During Open Visemes)
  const mouthPivot = new THREE.Group();
  mouthPivot.position.set(0, -0.064, 0.121);
  headPivot.add(mouthPivot);

  const mouthCavityGeo = track(new THREE.SphereGeometry(0.016, 16, 12));
  const mouthCavity = new THREE.Mesh(mouthCavityGeo, mouthCavityMat);
  mouthCavity.scale.set(1.15, 0.05, 0.45);
  mouthCavity.position.set(0, -0.002, -0.002);
  mouthCavity.visible = false;
  mouthPivot.add(mouthCavity);

  const upperLipGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(-0.024, -0.002, -0.005),
        new THREE.Vector3(-0.008, 0.0025, 0.007),
        new THREE.Vector3(0.0, 0.0012, 0.009),
        new THREE.Vector3(0.008, 0.0025, 0.007),
        new THREE.Vector3(0.024, -0.002, -0.005),
      ],
      0.0038,
      0.0018,
      18,
      8,
      0.75
    )
  );
  const upperLip = new THREE.Mesh(upperLipGeo, lipMat);
  mouthPivot.add(upperLip);

  const lowerLipGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(-0.021, -0.002, -0.005),
        new THREE.Vector3(0.0, -0.0055, 0.0085),
        new THREE.Vector3(0.021, -0.002, -0.005),
      ],
      0.0044,
      0.002,
      16,
      8,
      0.75
    )
  );
  const lowerLip = new THREE.Mesh(lowerLipGeo, lipMat);
  mouthPivot.add(lowerLip);

  // --------------------------------------------------------------------------
  // Layered Sculpted Hair System (Fine Tapered Tips & Smooth Back Volume)
  // --------------------------------------------------------------------------
  const hairGroup = new THREE.Group();
  headPivot.add(hairGroup);

  const hairCapGeo = track(
    new THREE.SphereGeometry(0.151, 36, 28, 0, Math.PI * 2, 0, Math.PI * 0.6)
  );
  const hairCap = new THREE.Mesh(hairCapGeo, hairMat);
  hairCap.scale.set(0.98, 1.13, 0.98);
  hairCap.position.set(0, 0.012, -0.014);
  hairCap.rotation.x = -0.22;
  hairGroup.add(hairCap);

  const hairBackGeo = track(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.055, -0.24),
        new THREE.Vector2(0.125, -0.17),
        new THREE.Vector2(0.15, -0.05),
        new THREE.Vector2(0.146, 0.06),
        new THREE.Vector2(0.088, 0.14),
      ],
      32
    )
  );
  const hairBack = new THREE.Mesh(hairBackGeo, hairMat);
  hairBack.position.set(0, 0.0, -0.036);
  hairBack.scale.set(0.98, 1.0, 0.85);
  hairGroup.add(hairBack);

  const strandDefs: Array<{ pts: THREE.Vector3[]; r0: number; r1: number }> = [
    // Left sweeping curtain bang with fine tapered tip
    {
      pts: [
        new THREE.Vector3(0.018, 0.142, 0.048),
        new THREE.Vector3(-0.042, 0.116, 0.112),
        new THREE.Vector3(-0.102, 0.058, 0.112),
        new THREE.Vector3(-0.132, -0.045, 0.066),
        new THREE.Vector3(-0.128, -0.145, 0.038),
      ],
      r0: 0.028,
      r1: 0.004,
    },
    // Right sweeping curtain bang with fine tapered tip
    {
      pts: [
        new THREE.Vector3(0.018, 0.142, 0.048),
        new THREE.Vector3(0.072, 0.112, 0.11),
        new THREE.Vector3(0.118, 0.045, 0.102),
        new THREE.Vector3(0.134, -0.05, 0.056),
        new THREE.Vector3(0.128, -0.145, 0.034),
      ],
      r0: 0.026,
      r1: 0.004,
    },
    // Delicate forehead wisp
    {
      pts: [
        new THREE.Vector3(0.012, 0.14, 0.062),
        new THREE.Vector3(-0.018, 0.1, 0.128),
        new THREE.Vector3(-0.046, 0.056, 0.132),
      ],
      r0: 0.018,
      r1: 0.003,
    },
    // Left cheek-framing lock
    {
      pts: [
        new THREE.Vector3(-0.088, 0.112, 0.038),
        new THREE.Vector3(-0.14, 0.022, 0.04),
        new THREE.Vector3(-0.138, -0.105, 0.046),
        new THREE.Vector3(-0.112, -0.215, 0.052),
      ],
      r0: 0.028,
      r1: 0.005,
    },
    // Right cheek-framing lock
    {
      pts: [
        new THREE.Vector3(0.088, 0.112, 0.038),
        new THREE.Vector3(0.14, 0.022, 0.04),
        new THREE.Vector3(0.138, -0.105, 0.046),
        new THREE.Vector3(0.112, -0.215, 0.052),
      ],
      r0: 0.028,
      r1: 0.005,
    },
    // Left temple volume lock
    {
      pts: [
        new THREE.Vector3(-0.106, 0.09, -0.028),
        new THREE.Vector3(-0.15, -0.02, -0.032),
        new THREE.Vector3(-0.14, -0.185, -0.008),
      ],
      r0: 0.032,
      r1: 0.007,
    },
    // Right temple volume lock
    {
      pts: [
        new THREE.Vector3(0.106, 0.09, -0.028),
        new THREE.Vector3(0.15, -0.02, -0.032),
        new THREE.Vector3(0.14, -0.185, -0.008),
      ],
      r0: 0.032,
      r1: 0.007,
    },
    // Crown volume ridge
    {
      pts: [
        new THREE.Vector3(-0.015, 0.155, 0.028),
        new THREE.Vector3(0.018, 0.165, -0.012),
        new THREE.Vector3(0.035, 0.145, -0.08),
      ],
      r0: 0.024,
      r1: 0.012,
    },
  ];

  for (const s of strandDefs) {
    const g = track(createTaperedStrandGeometry(s.pts, s.r0, s.r1, 24, 10, 0.56));
    const m = new THREE.Mesh(g, hairMat);
    hairGroup.add(m);
  }

  // --------------------------------------------------------------------------
  // Accessories: Wire-Rim Glasses & Studio Headphones
  // --------------------------------------------------------------------------
  const glassesGroup = new THREE.Group();
  const rimGeo = track(new THREE.TorusGeometry(0.029, 0.0022, 10, 28));
  const lensGeo = track(new THREE.CircleGeometry(0.027, 24));
  const rimL = new THREE.Mesh(rimGeo, frameMetalMat);
  rimL.position.set(-0.043, 0.015, 0.146);
  rimL.rotation.y = -0.1;
  rimL.add(new THREE.Mesh(lensGeo, lensGlassMat));

  const rimR = new THREE.Mesh(rimGeo, frameMetalMat);
  rimR.position.set(0.043, 0.015, 0.146);
  rimR.rotation.y = 0.1;
  rimR.add(new THREE.Mesh(lensGeo, lensGlassMat));

  const bridgeGeo = track(
    createTaperedStrandGeometry(
      [
        new THREE.Vector3(-0.015, 0.019, 0.147),
        new THREE.Vector3(0, 0.022, 0.151),
        new THREE.Vector3(0.015, 0.019, 0.147),
      ],
      0.002,
      0.002,
      8,
      6,
      1.0
    )
  );
  const armGeo = track(new THREE.CylinderGeometry(0.0018, 0.0018, 0.14, 8));
  const armL = new THREE.Mesh(armGeo, frameMetalMat);
  armL.rotation.x = Math.PI / 2;
  armL.position.set(-0.075, 0.017, 0.074);
  const armR = new THREE.Mesh(armGeo, frameMetalMat);
  armR.rotation.x = Math.PI / 2;
  armR.position.set(0.075, 0.017, 0.074);
  glassesGroup.add(rimL, rimR, new THREE.Mesh(bridgeGeo, frameMetalMat), armL, armR);
  headPivot.add(glassesGroup);

  const headphonesGroup = new THREE.Group();
  const headbandGeo = track(new THREE.TorusGeometry(0.164, 0.013, 12, 36, Math.PI));
  const headband = new THREE.Mesh(headbandGeo, cushionMat);
  headband.position.set(0, 0.018, -0.014);

  const earcupCushionGeo = track(new THREE.TorusGeometry(0.042, 0.015, 12, 24));
  const earcupShellGeo = track(new THREE.CylinderGeometry(0.046, 0.04, 0.026, 24));
  const earcupAccentGeo = track(new THREE.TorusGeometry(0.03, 0.003, 8, 24));

  const buildEarcup = (side: -1 | 1) => {
    const cup = new THREE.Group();
    cup.position.set(side * 0.154, -0.008, -0.014);
    cup.rotation.y = side * (Math.PI / 2);

    const cushion = new THREE.Mesh(earcupCushionGeo, cushionMat);
    cushion.position.z = -0.01;
    const shell = new THREE.Mesh(earcupShellGeo, frameMetalMat);
    shell.rotation.x = Math.PI / 2;
    shell.position.z = 0.006;
    const accent = new THREE.Mesh(earcupAccentGeo, outfitAccentMat);
    accent.position.z = 0.02;

    cup.add(cushion, shell, accent);
    return cup;
  };
  headphonesGroup.add(headband, buildEarcup(-1), buildEarcup(1));
  headPivot.add(headphonesGroup);

  const applyConfig = (cfg: AvatarConfig) => {
    skinMat.color.set(cfg.skinTone);
    hairMat.color.set(cfg.hairColor);
    const sheenColor = new THREE.Color(cfg.hairColor).lerp(new THREE.Color('#ffffff'), 0.32);
    hairMat.sheenColor.copy(sheenColor);

    irisMat.color.set(cfg.eyeColor);

    const spec = OUTFIT_MATERIAL_SPECS[cfg.outfit];
    outfitPrimaryMat.color.set(spec.primary);
    outfitPrimaryMat.roughness = spec.roughness;
    outfitPrimaryMat.metalness = spec.metalness;
    outfitAccentMat.color.set(spec.accent);
    outfitInnerMat.color.set(spec.inner);

    knitCollarGroup.visible = cfg.outfit === 'knit';
    blazerCollarGroup.visible = cfg.outfit === 'blazer';
    hoodieCollarGroup.visible = cfg.outfit === 'hoodie';
    linenCollarGroup.visible = cfg.outfit === 'linen';

    glassesGroup.visible = cfg.accessory === 'glasses';
    headphonesGroup.visible = cfg.accessory === 'headphones';
  };

  const update: StylizedBustHandle['update'] = ({
    elapsedSec,
    speakingLevel,
    expression,
    pointerX,
    pointerY,
    gesture,
  }) => {
    const breath = Math.sin(elapsedSec * 1.65);
    torsoGroup.position.y = 0.94 + breath * 0.006;
    torsoGroup.rotation.x = breath * 0.012;

    let headRotY = pointerX * 0.24 + Math.sin(elapsedSec * 0.55) * 0.045;
    let headRotX = pointerY * 0.12 + Math.sin(elapsedSec * 0.9) * 0.018;
    let headRotZ = Math.sin(elapsedSec * 0.42) * 0.022;

    if (gesture) {
      if (gesture.type === 'nod') {
        headRotX += Math.sin(gesture.elapsedSec * 6.5) * 0.14;
      } else if (gesture.type === 'tilt') {
        headRotZ += 0.16 * Math.sin(Math.min(Math.PI, gesture.elapsedSec * 2.1));
      } else if (gesture.type === 'wave') {
        headRotZ += 0.07 * Math.sin(gesture.elapsedSec * 4.5);
        headRotY -= 0.08;
      }
    }
    headPivot.rotation.set(headRotX, headRotY, headRotZ);

    const blink = computeBlinkValue(elapsedSec);
    const openPitch = -0.36 + blink * 0.9;
    leftEyeRig.eyelidPivot.rotation.x = openPitch;
    rightEyeRig.eyelidPivot.rotation.x = openPitch;

    let browLift = 0;
    let browTilt = 0;
    let smileCurve = 0;
    let mouthBaseOpen = 0;

    if (expression === 'happy' || expression === 'amused') {
      browLift = 0.004;
      smileCurve = expression === 'happy' ? 1.0 : 0.75;
    } else if (expression === 'curious') {
      browLift = 0.006;
      browTilt = 0.16;
    } else if (expression === 'surprised') {
      browLift = 0.01;
      mouthBaseOpen = 0.45;
      leftEyeRig.eyelidPivot.rotation.x = -0.48 + blink * 1.02;
      rightEyeRig.eyelidPivot.rotation.x = -0.48 + blink * 1.02;
    } else if (expression === 'thoughtful') {
      browLift = -0.003;
      browTilt = -0.12;
    } else if (expression === 'caring') {
      browLift = 0.003;
      browTilt = 0.08;
      smileCurve = 0.55;
    }

    leftBrow.position.y = 0.044 + browLift;
    rightBrow.position.y = 0.044 + browLift + (expression === 'curious' ? 0.005 : 0);
    leftBrow.rotation.z = browTilt;
    rightBrow.rotation.z = -browTilt;

    const visemes = computeLipSyncVisemes(speakingLevel, elapsedSec);
    const jawOpen = Math.min(
      1,
      mouthBaseOpen + visemes.aa * 0.85 + visemes.oh * 0.65 + visemes.ih * 0.45
    );
    const mouthWidth =
      1 + smileCurve * 0.16 + visemes.ee * 0.14 - visemes.ou * 0.22 - visemes.oh * 0.12;

    mouthPivot.scale.set(mouthWidth, 1 + smileCurve * 0.08, 1);
    lowerLip.position.y = -jawOpen * 0.015;
    upperLip.position.y = jawOpen * 0.003 + smileCurve * 0.0025;
    mouthCavity.visible = jawOpen > 0.05;
    if (mouthCavity.visible) {
      mouthCavity.scale.set(1.12 * (1 - visemes.ou * 0.25), Math.max(0.15, jawOpen * 0.82), 0.45);
    }
  };

  return {
    root,
    headPivot,
    torsoGroup,
    applyConfig,
    update,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
