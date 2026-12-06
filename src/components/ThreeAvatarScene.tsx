import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { AvatarConfig } from '../types/soul';
import {
  MOODY_ROOM_PALETTES,
  buildStudioRoom,
  buildStylizedBust,
} from '../utils/stylizedBustBuilder';
import {
  applyAvatarConfigToVrm,
  computeLipSyncVisemes,
} from '../utils/vrmAvatarHelpers';
import { VrmProceduralAnimator } from '../utils/vrmAnimationController';

export interface VrmStatusInfo {
  state: 'idle' | 'loading' | 'loaded' | 'error';
  message?: string;
}

export interface ThreeAvatarHandle {
  capturePhoto: (options?: {
    cameraAngle?: 'front' | 'three-quarter' | 'closeup';
    pose?: 'wave' | 'nod' | 'tilt' | 'smile';
    userPhotoUrl?: string;
  }) => Promise<string>;
  captureShortVideo: (options?: {
    durationMs?: number;
    pose?: 'wave' | 'nod' | 'tilt' | 'smile';
  }) => Promise<string>;
  triggerGesture: (pose: 'wave' | 'nod' | 'tilt' | 'smile') => void;
}

interface ThreeAvatarSceneProps {
  config: AvatarConfig;
  speakingLevelRef?: { current: number };
  speakingStatsRef?: { current: { rms: number; syllable: number } };
  userSpeakingRef?: { current: boolean };
  moodCueText?: string;
  arMode?: boolean;
  cameraAngle?: 'front' | 'three-quarter' | 'closeup';
  interactive?: boolean;
  className?: string;
  onVrmStatusChange?: (status: VrmStatusInfo) => void;
}

export const ThreeAvatarScene = forwardRef<ThreeAvatarHandle, ThreeAvatarSceneProps>(
  function ThreeAvatarScene(
    {
      config,
      speakingLevelRef,
      speakingStatsRef,
      userSpeakingRef,
      moodCueText,
      arMode = false,
      cameraAngle = 'front',
      interactive = true,
      className = '',
      onVrmStatusChange,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [arStreamError, setArStreamError] = useState<string | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const statusCallbackRef = useRef(onVrmStatusChange);
    statusCallbackRef.current = onVrmStatusChange;
    const vrmAnimatorRef = useRef<VrmProceduralAnimator | null>(null);

    const stateRef = useRef({
      config,
      moodCueText,
      arMode,
      cameraAngle,
      gesture: null as { type: 'wave' | 'nod' | 'tilt' | 'smile'; startedAt: number } | null,
      pointerX: 0,
      pointerY: 0,
      userOrbiting: false,
      lastPresetAngle: cameraAngle,
      portraitTargetY: 1.36,
    });

    stateRef.current.config = config;
    stateRef.current.moodCueText = moodCueText;
    stateRef.current.arMode = arMode;
    if (stateRef.current.lastPresetAngle !== cameraAngle) {
      stateRef.current.lastPresetAngle = cameraAngle;
      stateRef.current.userOrbiting = false;
    }
    stateRef.current.cameraAngle = cameraAngle;

    const sceneApiRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls | null;
      isSoftwareGl: boolean;
      applyActiveConfig: (cfg: AvatarConfig) => void;
      renderNow: () => void;
    } | null>(null);

    const vrmSlotRef = useRef<{
      vrm: VRM | null;
      loadedUrl: string | undefined;
      bustRoot: THREE.Group | null;
    }>({
      vrm: null,
      loadedUrl: undefined,
      bustRoot: null,
    });

    // AR camera stream handling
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

    useImperativeHandle(ref, () => ({
      triggerGesture: (pose) => {
        stateRef.current.gesture = { type: pose, startedAt: performance.now() };
        vrmAnimatorRef.current?.triggerGesture(pose);
      },
      capturePhoto: async (opts) => {
        if (opts?.pose) {
          stateRef.current.gesture = { type: opts.pose, startedAt: performance.now() };
          vrmAnimatorRef.current?.triggerGesture(opts.pose);
        }
        if (opts?.cameraAngle) {
          stateRef.current.cameraAngle = opts.cameraAngle;
          stateRef.current.userOrbiting = false;
        }
        await new Promise((r) => setTimeout(r, 150));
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

        ctx.fillStyle = '#09090d';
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
        const videoPose = opts?.pose || 'wave';
        stateRef.current.gesture = {
          type: videoPose,
          startedAt: performance.now(),
        };
        vrmAnimatorRef.current?.triggerGesture(videoPose);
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
      if (isSoftwareGl) {
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        renderer.setSize(width, height);
      }
      const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

      const scene = new THREE.Scene();
      const lookAtTarget = new THREE.Object3D();
      lookAtTarget.position.set(0, 1.45, 1.45);
      scene.add(lookAtTarget);

      const vrmAnimator = new VrmProceduralAnimator();
      vrmAnimatorRef.current = vrmAnimator;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTexture;
      scene.environmentIntensity = 0.44;

      const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 25);
      camera.position.set(0, 1.38, 1.16);
      camera.lookAt(0, 1.35, 0);

      // Constrained OrbitControls for portrait studio inspection
      let controls: OrbitControls | null = null;
      if (interactive) {
        controls = new OrbitControls(camera, renderer.domElement);
        controls.target.set(0, 1.35, 0);
        controls.enableDamping = true;
        controls.dampingFactor = 0.07;
        controls.enablePan = false;
        controls.minDistance = 0.64;
        controls.maxDistance = 2.35;
        controls.minPolarAngle = Math.PI * 0.28;
        controls.maxPolarAngle = Math.PI * 0.62;
        controls.minAzimuthAngle = -Math.PI * 0.44;
        controls.maxAzimuthAngle = Math.PI * 0.44;
        controls.addEventListener('start', () => {
          stateRef.current.userOrbiting = true;
        });
        controls.update();
      }

      // Moody 3-Point Studio Lighting Rig
      const hemiFill = new THREE.HemisphereLight('#231f33', '#09090b', 0.68);
      scene.add(hemiFill);

      // Warm key light at 45 degrees front-right casting soft shadows
      const keyLight = new THREE.DirectionalLight('#ffd8b8', 1.55);
      keyLight.position.set(2.0, 2.75, 2.25);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 7.5;
      keyLight.shadow.camera.left = -1.4;
      keyLight.shadow.camera.right = 1.4;
      keyLight.shadow.camera.top = 1.9;
      keyLight.shadow.camera.bottom = -0.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      scene.add(keyLight);

      // Crisp crimson/violet rim light behind character
      const rimLight = new THREE.DirectionalLight('#ff3b5c', 2.3);
      rimLight.position.set(-1.7, 2.3, -2.0);
      scene.add(rimLight);

      // Subtle low-intensity eye-catch fill so facial features remain expressive
      const catchFill = new THREE.DirectionalLight('#fff2e6', 0.24);
      catchFill.position.set(-0.3, 1.55, 2.2);
      scene.add(catchFill);

      // Architectural studio room + sculpted zero-asset portrait bust
      const studioRoom = buildStudioRoom(maxAnisotropy, isSoftwareGl);
      scene.add(studioRoom.group);

      const stylizedBust = buildStylizedBust(maxAnisotropy);
      scene.add(stylizedBust.root);
      vrmSlotRef.current.bustRoot = stylizedBust.root;

      const bgColor = new THREE.Color('#09090d');
      const applyActiveConfig = (cfg: AvatarConfig) => {
        stylizedBust.applyConfig(cfg);
        const pal = MOODY_ROOM_PALETTES[cfg.room];
        studioRoom.applyRoom(cfg.room);
        studioRoom.group.visible = !stateRef.current.arMode;
        rimLight.color.set(pal.rimLight);
        keyLight.color.set(pal.warmLight);

        if (stateRef.current.arMode) {
          scene.background = null;
        } else {
          bgColor.set(pal.bg);
          scene.background = bgColor;
        }
      };

      applyActiveConfig(stateRef.current.config);

      // Pre-allocated scratch vectors for zero-GC animation loop
      const scratchCamPos = new THREE.Vector3();
      const scratchLookTarget = new THREE.Vector3();
      let prevFrameMs = performance.now();

      const renderScene = (nowMs: number) => {
        const deltaSec = Math.min(0.1, Math.max(0.001, (nowMs - prevFrameMs) * 0.001));
        prevFrameMs = nowMs;
        const elapsedSec = nowMs * 0.001;
        const cur = stateRef.current;

        const targetY = cur.portraitTargetY;

        // Smooth camera preset framing when user isn't manually orbiting
        if (!cur.userOrbiting) {
          if (cur.cameraAngle === 'three-quarter') {
            scratchCamPos.set(0.56, targetY + 0.04, 1.04);
            scratchLookTarget.set(0, targetY - 0.02, 0);
          } else if (cur.cameraAngle === 'closeup') {
            scratchCamPos.set(0, targetY + 0.03, 0.78);
            scratchLookTarget.set(0, targetY + 0.01, 0);
          } else {
            scratchCamPos.set(0, targetY + 0.02, 1.15);
            scratchLookTarget.set(0, targetY - 0.02, 0);
          }
          camera.position.lerp(scratchCamPos, 0.12);
          if (controls) {
            controls.target.lerp(scratchLookTarget, 0.14);
          } else {
            camera.lookAt(scratchLookTarget);
          }
        }

        if (controls) {
          controls.update();
        }

        let gesturePayload: {
          type: 'wave' | 'nod' | 'tilt' | 'smile';
          elapsedSec: number;
        } | null = null;
        if (cur.gesture) {
          const gestureElapsed = (nowMs - cur.gesture.startedAt) * 0.001;
          if (gestureElapsed > 2.4) {
            cur.gesture = null;
          } else {
            gesturePayload = { type: cur.gesture.type, elapsedSec: gestureElapsed };
          }
        }

        const speakLevel = speakingLevelRef
          ? Math.min(1, Math.max(0, speakingLevelRef.current))
          : 0;
        const speechRms = speakingStatsRef
          ? Math.min(1, Math.max(0, speakingStatsRef.current.rms))
          : speakLevel;
        const speechSyllable = speakingStatsRef
          ? Math.min(1, Math.max(0, speakingStatsRef.current.syllable))
          : speakLevel * 0.6;
        const userSpeaking = Boolean(userSpeakingRef?.current);

        // Update zero-asset stylized bust when visible
        if (stylizedBust.root.visible) {
          stylizedBust.update({
            elapsedSec,
            speakingLevel: Math.max(speakLevel, speechRms),
            expression: cur.config.expression,
            pointerX: cur.pointerX,
            pointerY: cur.pointerY,
            gesture: gesturePayload,
          });
        }

        // Update loaded VRM character via full normalized bone + expression + gaze + wave controller
        const activeVrm = vrmSlotRef.current.vrm;
        if (activeVrm) {
          if (activeVrm.lookAt && activeVrm.lookAt.target !== lookAtTarget) {
            activeVrm.lookAt.target = lookAtTarget;
          }
          const visemes = computeLipSyncVisemes(Math.max(speakLevel, speechRms), elapsedSec);
          vrmAnimator.applyToVrm(
            activeVrm,
            {
              elapsedSec,
              deltaSec,
              speechRms,
              speechSyllable,
              userSpeaking,
              pointerX: cur.pointerX,
              pointerY: cur.pointerY,
              expression: cur.config.expression,
              moodCueText: cur.moodCueText,
              gesture: gesturePayload,
            },
            visemes,
            lookAtTarget
          );
        }

        renderer.render(scene, camera);
      };

      sceneApiRef.current = {
        renderer,
        scene,
        camera,
        controls,
        isSoftwareGl,
        applyActiveConfig,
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
        controls?.dispose();
        if (vrmSlotRef.current.vrm) {
          scene.remove(vrmSlotRef.current.vrm.scene);
          VRMUtils.deepDispose(vrmSlotRef.current.vrm.scene);
          vrmSlotRef.current.vrm = null;
          vrmSlotRef.current.loadedUrl = undefined;
        }
        vrmSlotRef.current.bustRoot = null;
        vrmAnimatorRef.current = null;
        stylizedBust.dispose();
        studioRoom.dispose();
        pmrem.dispose();
        envTexture.dispose();
        renderer.dispose();
        sceneApiRef.current = null;
      };
    }, [interactive, speakingLevelRef, speakingStatsRef, userSpeakingRef]);

    // Sync live material/outfit/accessory/room config onto active VRM & procedural bust
    useEffect(() => {
      const api = sceneApiRef.current;
      const vrm = vrmSlotRef.current.vrm;
      if (vrm) {
        applyAvatarConfigToVrm(vrm, config);
      }
      if (api) {
        api.applyActiveConfig(config);
      }
    }, [
      config.hairColor,
      config.skinTone,
      config.eyeColor,
      config.outfit,
      config.accessory,
      config.room,
      config.expression,
      arMode,
      interactive,
    ]);

    // Load or unload external/custom .vrm asset whenever config.vrmUrl changes
    useEffect(() => {
      const api = sceneApiRef.current;
      const slot = vrmSlotRef.current;
      if (!api) return;

      const targetUrl = config.vrmUrl?.trim() || '';
      if (!targetUrl) {
        if (slot.vrm) {
          api.scene.remove(slot.vrm.scene);
          VRMUtils.deepDispose(slot.vrm.scene);
          slot.vrm = null;
          slot.loadedUrl = undefined;
        }
        if (slot.bustRoot) slot.bustRoot.visible = true;
        stateRef.current.portraitTargetY = 1.36;
        statusCallbackRef.current?.({ state: 'idle' });
        return;
      }

      if (slot.loadedUrl === targetUrl && slot.vrm) {
        applyAvatarConfigToVrm(slot.vrm, stateRef.current.config);
        return;
      }

      let cancelled = false;
      statusCallbackRef.current?.({ state: 'loading', message: 'Loading .vrm rig...' });

      const loader = new GLTFLoader();
      loader.setCrossOrigin('anonymous');
      loader.register((parser) => new VRMLoaderPlugin(parser));

      loader.load(
        targetUrl,
        (gltf) => {
          if (cancelled) {
            const unused = gltf.userData.vrm as VRM | undefined;
            if (unused) VRMUtils.deepDispose(unused.scene);
            return;
          }
          const loadedVrm = gltf.userData.vrm as VRM | undefined;
          if (!loadedVrm) {
            statusCallbackRef.current?.({
              state: 'error',
              message: 'Invalid .vrm file — using stylized portrait bust.',
            });
            if (slot.bustRoot) slot.bustRoot.visible = true;
            return;
          }

          if (slot.vrm) {
            api.scene.remove(slot.vrm.scene);
            VRMUtils.deepDispose(slot.vrm.scene);
          }

          VRMUtils.rotateVRM0(loadedVrm);
          loadedVrm.scene.traverse((obj) => {
            obj.frustumCulled = false;
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = !api.isSoftwareGl;
              mesh.receiveShadow = true;
            }
          });

          loadedVrm.scene.position.set(0, 0, 0);
          loadedVrm.scene.updateMatrixWorld(true);

          // Align portrait camera target with VRM head height if humanoid bones exist
          const headNode = loadedVrm.humanoid?.getNormalizedBoneNode('head');
          if (headNode) {
            const headPos = new THREE.Vector3();
            headNode.getWorldPosition(headPos);
            if (headPos.y > 0.6 && headPos.y < 2.2) {
              stateRef.current.portraitTargetY = headPos.y - 0.04;
            }
          } else {
            stateRef.current.portraitTargetY = 1.36;
          }

          applyAvatarConfigToVrm(loadedVrm, stateRef.current.config);
          // Immediately override stiff A-pose with relaxed standing rest posture on first paint
          vrmAnimatorRef.current?.applyToVrm(
            loadedVrm,
            {
              elapsedSec: performance.now() * 0.001,
              deltaSec: 0.1,
              speechRms: 0,
              speechSyllable: 0,
              userSpeaking: false,
              pointerX: stateRef.current.pointerX,
              pointerY: stateRef.current.pointerY,
              expression: stateRef.current.config.expression,
              moodCueText: stateRef.current.moodCueText,
              gesture: null,
            },
            { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }
          );
          api.scene.add(loadedVrm.scene);

          slot.vrm = loadedVrm;
          slot.loadedUrl = targetUrl;
          if (slot.bustRoot) slot.bustRoot.visible = false;
          statusCallbackRef.current?.({ state: 'loaded', message: 'Rigged .vrm active' });
        },
        undefined,
        () => {
          if (cancelled) return;
          if (slot.bustRoot) slot.bustRoot.visible = true;
          stateRef.current.portraitTargetY = 1.36;
          statusCallbackRef.current?.({
            state: 'error',
            message: 'Could not load .vrm — showing stylized portrait bust.',
          });
        }
      );

      return () => {
        cancelled = true;
      };
    }, [config.vrmUrl, interactive, speakingLevelRef, speakingStatsRef, userSpeakingRef]);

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
