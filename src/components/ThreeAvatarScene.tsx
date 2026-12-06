import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { AvatarConfig, ExpressionState } from '../types/doll';

export interface ThreeAvatarHandle {
  capturePhoto: (options?: {
    cameraAngle?: 'front' | 'three-quarter' | 'closeup';
    pose?: 'wave' | 'nod' | 'tilt' | 'smile';
    userPhotoUrl?: string;
  }) => Promise<string>;
  captureShortVideo: (options?: { durationMs?: number; pose?: 'wave' | 'nod' | 'tilt' | 'smile' }) => Promise<string>;
  triggerGesture: (pose: 'wave' | 'nod' | 'tilt' | 'smile') => void;
}

interface ThreeAvatarSceneProps {
  config: AvatarConfig;
  speakingLevelRef?: { current: number };
  arMode?: boolean;
  cameraAngle?: 'front' | 'three-quarter' | 'closeup';
  interactive?: boolean;
  className?: string;
}

const OUTFIT_COLORS: Record<AvatarConfig['outfit'], { primary: string; accent: string }> = {
  knit: { primary: '#E5DDD0', accent: '#D94A56' },
  blazer: { primary: '#2B303A', accent: '#8E9AAF' },
  hoodie: { primary: '#2D312E', accent: '#4C7A67' },
  linen: { primary: '#6B7D65', accent: '#D8CDBF' },
};

const ROOM_PALETTES: Record<
  AvatarConfig['room'],
  { bg: string; floor: string; wall: string; accent: string; warmLight: string }
> = {
  studio: { bg: '#16161B', floor: '#272730', wall: '#1B1B22', accent: '#D94A56', warmLight: '#FFD2A6' },
  cafe: { bg: '#181412', floor: '#3A2A20', wall: '#241C17', accent: '#E09F5A', warmLight: '#FFE0B5' },
  conservatory: { bg: '#131C17', floor: '#2B3A30', wall: '#1B2820', accent: '#79A882', warmLight: '#FFF2D6' },
  loft: { bg: '#14161D', floor: '#272A36', wall: '#1C1E28', accent: '#7D92B5', warmLight: '#FFE6C4' },
};

export const ThreeAvatarScene = forwardRef<ThreeAvatarHandle, ThreeAvatarSceneProps>(
  function ThreeAvatarScene(
    {
      config,
      speakingLevelRef,
      arMode = false,
      cameraAngle = 'front',
      interactive = true,
      className = '',
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [arStreamError, setArStreamError] = useState<string | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);

    const stateRef = useRef({
      config,
      arMode,
      cameraAngle,
      gesture: null as { type: 'wave' | 'nod' | 'tilt' | 'smile'; startedAt: number } | null,
      pointerX: 0,
      pointerY: 0,
    });

    stateRef.current.config = config;
    stateRef.current.arMode = arMode;
    stateRef.current.cameraAngle = cameraAngle;

    const sceneApiRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderNow: () => void;
    } | null>(null);

    const vrmRef = useRef<{ vrm: VRM | null; loadedUrl: string | undefined; avatarRoot: THREE.Group | null }>({
      vrm: null,
      loadedUrl: undefined,
      avatarRoot: null,
    });

    useEffect(() => {
      if (!arMode) {
        setArStreamError(null);
        return;
      }
      let active = true;
      let localStream: MediaStream | null = null;
      navigator.mediaDevices
        ?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        .then((stream) => {
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStream = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
          setArStreamError(null);
        })
        .catch(() => {
          if (active) {
            setArStreamError('Camera unavailable — showing spatial AR stage.');
          }
        });
      return () => {
        active = false;
        localStream?.getTracks().forEach((t) => t.stop());
      };
    }, [arMode]);

    // Sync custom VRM asset whenever config.vrmUrl changes
    useEffect(() => {
      const api = sceneApiRef.current;
      const vrmSlot = vrmRef.current;
      if (!api) return;

      const targetUrl = config.vrmUrl?.trim();
      if (!targetUrl) {
        if (vrmSlot.vrm) {
          api.scene.remove(vrmSlot.vrm.scene);
          VRMUtils.deepDispose(vrmSlot.vrm.scene);
          vrmSlot.vrm = null;
          vrmSlot.loadedUrl = undefined;
        }
        if (vrmSlot.avatarRoot) vrmSlot.avatarRoot.visible = true;
        return;
      }

      if (vrmSlot.loadedUrl === targetUrl) return;

      let cancelled = false;
      const loader = new GLTFLoader();
      loader.register((parser) => new VRMLoaderPlugin(parser));

      loader.load(
        targetUrl,
        (gltf) => {
          if (cancelled) return;
          const loadedVrm = gltf.userData.vrm as VRM | undefined;
          if (!loadedVrm) return;

          if (vrmSlot.vrm) {
            api.scene.remove(vrmSlot.vrm.scene);
            VRMUtils.deepDispose(vrmSlot.vrm.scene);
          }

          VRMUtils.rotateVRM0(loadedVrm);
          loadedVrm.scene.traverse((obj) => {
            obj.frustumCulled = false;
          });
          loadedVrm.scene.position.set(0, 0, 0);
          api.scene.add(loadedVrm.scene);

          vrmSlot.vrm = loadedVrm;
          vrmSlot.loadedUrl = targetUrl;
          if (vrmSlot.avatarRoot) vrmSlot.avatarRoot.visible = false;
        },
        undefined,
        () => {
          // Keep procedural fallback visible if VRM fails to load
          if (!cancelled && vrmSlot.avatarRoot) {
            vrmSlot.avatarRoot.visible = true;
          }
        }
      );

      return () => {
        cancelled = true;
      };
    }, [config.vrmUrl]);

    useImperativeHandle(ref, () => ({
      triggerGesture: (pose) => {
        stateRef.current.gesture = { type: pose, startedAt: performance.now() };
      },
      capturePhoto: async (opts) => {
        if (opts?.pose) {
          stateRef.current.gesture = { type: opts.pose, startedAt: performance.now() };
        }
        if (opts?.cameraAngle) {
          stateRef.current.cameraAngle = opts.cameraAngle;
        }
        await new Promise((r) => setTimeout(r, 140));
        const api = sceneApiRef.current;
        if (!api) return '';
        api.renderNow();
        const avatarDataUrl = api.renderer.domElement.toDataURL('image/png');

        if (!opts?.userPhotoUrl) {
          return avatarDataUrl;
        }

        const outCanvas = document.createElement('canvas');
        outCanvas.width = 960;
        outCanvas.height = 640;
        const ctx = outCanvas.getContext('2d');
        if (!ctx) return avatarDataUrl;

        ctx.fillStyle = '#0E0E11';
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

        const loadImage = (src: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
          });

        try {
          const [dollImg, userImg] = await Promise.all([
            loadImage(avatarDataUrl),
            loadImage(opts.userPhotoUrl),
          ]);
          ctx.drawImage(dollImg, 24, 24, 444, 592);
          ctx.drawImage(userImg, 492, 24, 444, 592);
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 4;
          ctx.strokeRect(24, 24, 444, 592);
          ctx.strokeRect(492, 24, 444, 592);
          return outCanvas.toDataURL('image/png');
        } catch {
          return avatarDataUrl;
        }
      },
      captureShortVideo: async (opts) => {
        const api = sceneApiRef.current;
        if (!api) return '';
        const duration = Math.min(4000, Math.max(1500, opts?.durationMs || 2600));
        if (opts?.pose) {
          stateRef.current.gesture = { type: opts.pose, startedAt: performance.now() };
        } else {
          stateRef.current.gesture = { type: 'wave', startedAt: performance.now() };
        }
        const canvas = api.renderer.domElement;
        if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
          api.renderNow();
          return canvas.toDataURL('image/png');
        }
        const stream = canvas.captureStream(24);
        const chunks: BlobPart[] = [];
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : 'video/webm';
        const recorder = new MediaRecorder(stream, { mimeType: mime });
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        const finished = new Promise<string>((resolve) => {
          recorder.onstop = () => {
            const blob = new Blob(chunks, { type: mime });
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(blob);
          };
        });
        recorder.start(120);
        await new Promise((r) => setTimeout(r, duration));
        recorder.stop();
        return finished;
      },
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const width = container.clientWidth || 360;
      const height = container.clientHeight || 420;

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const glRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      const isSoftwareGl = /swiftshader|llvmpipe|software/i.test(glRenderer);

      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
      camera.position.set(0, 1.38, 2.85);
      camera.lookAt(0, 1.24, 0);

      // Lighting rig
      const hemiLight = new THREE.HemisphereLight('#FFF6EA', '#352B26', 0.85);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight('#FFE7CC', 2.2);
      keyLight.position.set(2.4, 3.6, 2.8);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight('#C7D8FF', 1.1);
      rimLight.position.set(-2.5, 2.4, -2.2);
      scene.add(rimLight);

      // Room environment group (hidden in AR mode)
      const roomGroup = new THREE.Group();
      scene.add(roomGroup);

      const floorMat = new THREE.MeshStandardMaterial({ color: '#3A2E28', roughness: 0.78 });
      const floor = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.12, 32), floorMat);
      floor.position.y = -0.06;
      floor.receiveShadow = true;
      roomGroup.add(floor);

      const wallMat = new THREE.MeshStandardMaterial({ color: '#2B231F', roughness: 0.9 });
      const backWall = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 3.8, 32, 1, true, Math.PI * 0.68, Math.PI * 0.64), wallMat);
      backWall.material.side = THREE.BackSide;
      backWall.position.y = 1.8;
      roomGroup.add(backWall);

      const lampGlowMat = new THREE.MeshStandardMaterial({
        color: '#FFD2A6',
        emissive: '#FFAA66',
        emissiveIntensity: 1.4,
        roughness: 0.3,
      });
      const lampOrb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 20), lampGlowMat);
      lampOrb.position.set(-1.35, 1.9, -1.2);
      roomGroup.add(lampOrb);

      const plantPot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.14, 0.28, 16),
        new THREE.MeshStandardMaterial({ color: '#C65D47', roughness: 0.7 })
      );
      plantPot.position.set(1.25, 0.14, -0.9);
      roomGroup.add(plantPot);

      const plantFoliage = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.28, 1),
        new THREE.MeshStandardMaterial({ color: '#4B7456', roughness: 0.75 })
      );
      plantFoliage.position.set(1.25, 0.44, -0.9);
      roomGroup.add(plantFoliage);

      // Composite 3-12 part Doll character rig
      const avatarRoot = new THREE.Group();
      scene.add(avatarRoot);
      vrmRef.current.avatarRoot = avatarRoot;

      const skinMat = new THREE.MeshStandardMaterial({
        color: config.skinTone,
        roughness: 0.48,
        metalness: 0.04,
      });
      const hairMat = new THREE.MeshStandardMaterial({
        color: config.hairColor,
        roughness: 0.55,
        metalness: 0.08,
      });
      const outfitPrimaryMat = new THREE.MeshStandardMaterial({
        color: OUTFIT_COLORS[config.outfit].primary,
        roughness: 0.78,
      });
      const outfitAccentMat = new THREE.MeshStandardMaterial({
        color: OUTFIT_COLORS[config.outfit].accent,
        roughness: 0.52,
      });
      const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#FAF8F5', roughness: 0.2 });
      const irisMat = new THREE.MeshStandardMaterial({ color: config.eyeColor, roughness: 0.2 });
      const pupilMat = new THREE.MeshStandardMaterial({ color: '#141211', roughness: 0.1 });
      const lipMat = new THREE.MeshStandardMaterial({ color: '#B4645C', roughness: 0.4 });
      const frameMat = new THREE.MeshStandardMaterial({ color: '#262321', metalness: 0.65, roughness: 0.25 });

      // Torso + collar
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 12, 24), outfitPrimaryMat);
      torso.position.y = 0.74;
      torso.scale.set(1.1, 1, 0.78);
      torso.castShadow = true;
      avatarRoot.add(torso);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.042, 12, 28), outfitAccentMat);
      collar.position.set(0, 1.03, 0.02);
      collar.rotation.x = Math.PI / 2 - 0.15;
      avatarRoot.add(collar);

      // Arms (pivot at shoulders)
      const leftArmPivot = new THREE.Group();
      leftArmPivot.position.set(-0.29, 0.96, 0);
      avatarRoot.add(leftArmPivot);
      const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.36, 8, 16), outfitPrimaryMat);
      leftArm.position.y = -0.18;
      leftArmPivot.add(leftArm);
      const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 14), skinMat);
      leftHand.position.y = -0.4;
      leftArmPivot.add(leftHand);

      const rightArmPivot = new THREE.Group();
      rightArmPivot.position.set(0.29, 0.96, 0);
      avatarRoot.add(rightArmPivot);
      const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.36, 8, 16), outfitPrimaryMat);
      rightArm.position.y = -0.18;
      rightArmPivot.add(rightArm);
      const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 14), skinMat);
      rightHand.position.y = -0.4;
      rightArmPivot.add(rightHand);

      // Neck & Head Pivot
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 16), skinMat);
      neck.position.y = 1.09;
      avatarRoot.add(neck);

      const headPivot = new THREE.Group();
      headPivot.position.set(0, 1.32, 0);
      avatarRoot.add(headPivot);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 28, 28), skinMat);
      head.scale.set(0.95, 1.06, 0.92);
      head.castShadow = true;
      headPivot.add(head);

      // Ears
      const leftEar = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), skinMat);
      leftEar.position.set(-0.205, -0.02, -0.01);
      headPivot.add(leftEar);
      const rightEar = leftEar.clone();
      rightEar.position.x = 0.205;
      headPivot.add(rightEar);

      // Hair crown + side swoops
      const hairCrown = new THREE.Mesh(
        new THREE.SphereGeometry(0.236, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.62),
        hairMat
      );
      hairCrown.position.set(0, 0.03, -0.018);
      hairCrown.rotation.x = -0.18;
      headPivot.add(hairCrown);

      const hairBack = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.22, 10, 18), hairMat);
      hairBack.position.set(0, -0.04, -0.12);
      headPivot.add(hairBack);

      const hairBangs = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 14), hairMat);
      hairBangs.position.set(-0.07, 0.15, 0.13);
      hairBangs.scale.set(1.2, 0.52, 0.6);
      headPivot.add(hairBangs);

      // Eyes & Brows
      const buildEye = (x: number) => {
        const g = new THREE.Group();
        g.position.set(x, 0.02, 0.188);
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 14), eyeWhiteMat);
        sclera.scale.set(1, 0.92, 0.5);
        g.add(sclera);
        const iris = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 14), irisMat);
        iris.position.z = 0.013;
        g.add(iris);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.01, 10, 10), pupilMat);
        pupil.position.z = 0.024;
        g.add(pupil);
        return g;
      };
      const leftEye = buildEye(-0.072);
      const rightEye = buildEye(0.072);
      headPivot.add(leftEye, rightEye);

      const leftBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.05, 6, 10), hairMat);
      leftBrow.position.set(-0.074, 0.072, 0.196);
      leftBrow.rotation.z = Math.PI / 2;
      headPivot.add(leftBrow);

      const rightBrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.05, 6, 10), hairMat);
      rightBrow.position.set(0.074, 0.072, 0.196);
      rightBrow.rotation.z = Math.PI / 2;
      headPivot.add(rightBrow);

      // Nose & Mouth
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 12), skinMat);
      nose.position.set(0, -0.02, 0.21);
      nose.scale.set(0.85, 1.15, 0.9);
      headPivot.add(nose);

      const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.056, 8, 14), lipMat);
      mouth.position.set(0, -0.088, 0.192);
      mouth.rotation.z = Math.PI / 2;
      headPivot.add(mouth);

      // Accessories: Glasses + Headphones groups
      const glassesGroup = new THREE.Group();
      const rimL = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0055, 8, 22), frameMat);
      rimL.position.set(-0.074, 0.02, 0.215);
      const rimR = rimL.clone();
      rimR.position.x = 0.074;
      const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 8), frameMat);
      bridge.rotation.z = Math.PI / 2;
      bridge.position.set(0, 0.024, 0.216);
      glassesGroup.add(rimL, rimR, bridge);
      headPivot.add(glassesGroup);

      const headphonesGroup = new THREE.Group();
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.02, 10, 28, Math.PI), frameMat);
      band.position.set(0, 0.02, -0.01);
      const cupL = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 16), outfitAccentMat);
      cupL.rotation.z = Math.PI / 2;
      cupL.position.set(-0.23, -0.01, -0.01);
      const cupR = cupL.clone();
      cupR.position.x = 0.23;
      headphonesGroup.add(band, cupL, cupR);
      headPivot.add(headphonesGroup);

      const applyConfigVisuals = (cfg: AvatarConfig, isAr: boolean) => {
        skinMat.color.set(cfg.skinTone);
        hairMat.color.set(cfg.hairColor);
        irisMat.color.set(cfg.eyeColor);
        const oc = OUTFIT_COLORS[cfg.outfit];
        outfitPrimaryMat.color.set(oc.primary);
        outfitAccentMat.color.set(oc.accent);

        glassesGroup.visible = cfg.accessory === 'glasses';
        headphonesGroup.visible = cfg.accessory === 'headphones';

        roomGroup.visible = !isAr;
        const rp = ROOM_PALETTES[cfg.room];
        scene.background = isAr ? null : new THREE.Color(rp.bg);
        floorMat.color.set(rp.floor);
        wallMat.color.set(rp.wall);
        lampGlowMat.color.set(rp.warmLight);
        lampGlowMat.emissive.set(rp.accent);
      };

      const applyExpression = (expr: ExpressionState, t: number, speaking: number) => {
        const blink = Math.sin(t * 0.85) > 0.985 ? 0.15 : 1;
        leftEye.scale.y = blink;
        rightEye.scale.y = blink;

        // Brow heights/tilts
        let browLift = 0;
        let browTilt = 0;
        let mouthScaleY = 1;
        let mouthScaleX = 1;
        if (expr === 'happy' || expr === 'amused') {
          browLift = 0.008;
          mouthScaleX = 1.25;
        } else if (expr === 'curious') {
          browLift = 0.012;
          browTilt = 0.14;
          mouthScaleX = 0.85;
        } else if (expr === 'surprised') {
          browLift = 0.02;
          mouthScaleY = 2.1;
          mouthScaleX = 0.72;
        } else if (expr === 'thoughtful') {
          browLift = -0.004;
          browTilt = -0.1;
        } else if (expr === 'caring') {
          browLift = 0.005;
          mouthScaleX = 1.12;
        }

        leftBrow.position.y = 0.072 + browLift;
        rightBrow.position.y = 0.072 + browLift + (expr === 'curious' ? 0.008 : 0);
        leftBrow.rotation.z = Math.PI / 2 + browTilt;
        rightBrow.rotation.z = Math.PI / 2 - browTilt;

        // Real-time audio lip sync overrides mouth vertical aperture
        mouth.scale.set(
          Math.max(0.75, mouthScaleY + speaking * 2.2),
          mouthScaleX,
          1
        );
      };

      const renderScene = (nowMs: number) => {
        const t = nowMs * 0.001;
        const cur = stateRef.current;
        applyConfigVisuals(cur.config, cur.arMode);

        // Camera framing presets
        let targetCamPos = new THREE.Vector3(0, 1.38, 2.55);
        let lookY = 1.24;
        if (cur.cameraAngle === 'three-quarter') {
          targetCamPos = new THREE.Vector3(0.85, 1.4, 2.3);
        } else if (cur.cameraAngle === 'closeup') {
          targetCamPos = new THREE.Vector3(0, 1.36, 1.68);
          lookY = 1.31;
        }
        camera.position.lerp(targetCamPos, 0.14);
        camera.lookAt(0, lookY, 0);

        // Subtle alive breathing + mouse parallax
        avatarRoot.position.y = Math.sin(t * 1.8) * 0.012;
        let headRotY = cur.pointerX * 0.22 + Math.sin(t * 0.7) * 0.05;
        let headRotX = cur.pointerY * 0.12 + Math.sin(t * 1.1) * 0.02;
        let headRotZ = 0;

        // Gesture animation
        leftArmPivot.rotation.set(0, 0, 0.14);
        rightArmPivot.rotation.set(0, 0, -0.14);
        if (cur.gesture) {
          const elapsed = (nowMs - cur.gesture.startedAt) / 1000;
          if (elapsed > 2.4) {
            cur.gesture = null;
          } else if (cur.gesture.type === 'wave') {
            rightArmPivot.rotation.z = -2.35 + Math.sin(elapsed * 9) * 0.32;
            rightArmPivot.rotation.x = -0.3;
          } else if (cur.gesture.type === 'nod') {
            headRotX += Math.sin(elapsed * 7) * 0.16;
          } else if (cur.gesture.type === 'tilt') {
            headRotZ = 0.16 * Math.sin(Math.min(Math.PI, elapsed * 2));
          }
        }

        headPivot.rotation.set(headRotX, headRotY, headRotZ);
        const speakLevel = speakingLevelRef ? Math.min(1, Math.max(0, speakingLevelRef.current)) : 0;
        applyExpression(cur.config.expression, t, speakLevel);

        const activeVrm = vrmRef.current.vrm;
        if (activeVrm) {
          const em = activeVrm.expressionManager;
          if (em) {
            const blinkVal = Math.sin(t * 0.85) > 0.985 ? 1 : 0;
            em.setValue('blink', blinkVal);
            em.setValue('aa', Math.min(1, speakLevel * 1.4));
            em.setValue('happy', cur.config.expression === 'happy' || cur.config.expression === 'amused' ? 0.85 : 0);
            em.setValue('surprised', cur.config.expression === 'surprised' ? 0.85 : 0);
            em.setValue('relaxed', cur.config.expression === 'caring' || cur.config.expression === 'thoughtful' ? 0.7 : 0);
          }
          activeVrm.scene.position.y = Math.sin(t * 1.8) * 0.01;
          activeVrm.update(isSoftwareGl ? 0.065 : 0.016);
        }

        renderer.render(scene, camera);
      };

      sceneApiRef.current = {
        renderer,
        scene,
        camera,
        renderNow: () => renderScene(performance.now()),
      };

      let rafId = 0;
      let lastFrame = 0;
      let stopped = false;

      const tick = (nowMs: number) => {
        if (stopped) return;
        const minInterval = isSoftwareGl ? 65 : 16;
        if (nowMs - lastFrame >= minInterval) {
          lastFrame = nowMs;
          renderScene(nowMs);
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);

      const handlePointerMove = (ev: PointerEvent) => {
        if (!interactive) return;
        const rect = container.getBoundingClientRect();
        const nx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ny = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
        stateRef.current.pointerX = Math.max(-1, Math.min(1, nx));
        stateRef.current.pointerY = Math.max(-1, Math.min(1, ny));
      };

      const resizeObs = new ResizeObserver(() => {
        const w = container.clientWidth || 320;
        const h = container.clientHeight || 360;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      });
      resizeObs.observe(container);
      container.addEventListener('pointermove', handlePointerMove);

      return () => {
        stopped = true;
        cancelAnimationFrame(rafId);
        resizeObs.disconnect();
        container.removeEventListener('pointermove', handlePointerMove);
        if (vrmRef.current.vrm) {
          scene.remove(vrmRef.current.vrm.scene);
          VRMUtils.deepDispose(vrmRef.current.vrm.scene);
          vrmRef.current.vrm = null;
          vrmRef.current.loadedUrl = undefined;
        }
        vrmRef.current.avatarRoot = null;
        pmrem.dispose();
        envTexture.dispose();
        renderer.dispose();
        sceneApiRef.current = null;
      };
    }, [interactive, speakingLevelRef]);

    return (
      <div className={`relative overflow-hidden ${className}`}>
        {arMode && (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 h-full w-full object-cover"
            />
            {arStreamError && (
              <div className="pointer-events-none absolute inset-x-4 bottom-3 z-20 rounded-xl bg-black/75 px-3 py-1.5 text-center text-xs text-stone-200">
                {arStreamError}
              </div>
            )}
          </>
        )}
        <div ref={mountRef} className="relative z-10 h-full w-full" />
      </div>
    );
  }
);
