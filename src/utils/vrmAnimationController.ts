import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import type { ExpressionState } from '../types/soul';

export interface EulerTuple {
  x: number;
  y: number;
  z: number;
}

export type AnimatedBoneName =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'upperChest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftUpperArm'
  | 'rightUpperArm'
  | 'leftLowerArm'
  | 'rightLowerArm'
  | 'leftHand'
  | 'rightHand';

/**
 * Natural relaxed standing/seated rest posture overriding stiff VRM A-pose/T-pose.
 * Drives normalized humanoid bone space symmetrically for both VRM 0.x (after rotateVRM0) and VRM 1.0.
 */
export const VRM_REST_POSE: Record<AnimatedBoneName, EulerTuple> = {
  hips: { x: 0, y: 0, z: 0 },
  spine: { x: 0.015, y: 0, z: 0 },
  chest: { x: 0.015, y: 0, z: 0 },
  upperChest: { x: 0.01, y: 0, z: 0 },
  neck: { x: -0.02, y: 0, z: 0 },
  head: { x: 0.01, y: 0, z: 0 },
  leftShoulder: { x: 0, y: 0, z: 0.03 },
  rightShoulder: { x: 0, y: 0, z: -0.03 },
  leftUpperArm: { x: 0.08, y: 0.02, z: 1.18 },
  rightUpperArm: { x: 0.08, y: -0.02, z: -1.18 },
  leftLowerArm: { x: 0.04, y: -0.28, z: 0.12 },
  rightLowerArm: { x: 0.04, y: 0.28, z: -0.12 },
  leftHand: { x: 0.06, y: 0.05, z: 0.08 },
  rightHand: { x: 0.06, y: -0.05, z: -0.08 },
};

export interface VrmPoseSolverInput {
  elapsedSec: number;
  deltaSec: number;
  speechRms: number;
  speechSyllable: number;
  userSpeaking: boolean;
  pointerX: number;
  pointerY: number;
  expression: ExpressionState;
  moodCueText?: string;
  gesture?: { type: 'wave' | 'nod' | 'tilt' | 'smile'; elapsedSec: number } | null;
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes normalized RMS energy [0..1] from time-domain audio PCM float samples [-1..1].
 */
export function computeTimeDomainRms(samples: ArrayLike<number>): number {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return clamp01(rms * 3.4);
}

/**
 * Tracks speech loudness RMS and syllabic peak impulses for lifelike hand/head cadence.
 */
export class SpeechCadenceAnalyzer {
  private prevRms = 0;
  private smoothedRms = 0;
  private syllableImpulse = 0;

  update(rawRms: number, deltaSec: number): {
    rms: number;
    syllable: number;
    isSpeaking: boolean;
  } {
    const clamped = clamp01(rawRms);
    const dt = Math.max(0.001, Math.min(0.1, deltaSec));

    this.smoothedRms = THREE.MathUtils.damp(this.smoothedRms, clamped, 14, dt);

    const deltaUp = clamped - this.prevRms;
    this.prevRms = clamped;
    if (deltaUp > 0.06 && clamped > 0.12) {
      this.syllableImpulse = Math.min(1, Math.max(this.syllableImpulse, deltaUp * 3.6 + 0.25));
    } else {
      this.syllableImpulse = THREE.MathUtils.damp(this.syllableImpulse, 0, 7.5, dt);
    }

    return {
      rms: this.smoothedRms,
      syllable: this.syllableImpulse,
      isSpeaking: this.smoothedRms > 0.045,
    };
  }

  reset(): void {
    this.prevRms = 0;
    this.smoothedRms = 0;
    this.syllableImpulse = 0;
  }
}

/**
 * Randomized natural blink controller (2.5s - 6.0s spacing, 0.14s blink curve, occasional double-blink).
 */
export class NaturalBlinkController {
  private nextBlinkAt: number;
  private activeDuration = 0.14;
  private blinkElapsed = -1;
  private doubleBlinkQueued = false;
  private readonly randomFn: () => number;

  constructor(randomFn: () => number = Math.random) {
    this.randomFn = randomFn;
    this.nextBlinkAt = this.pickInterval();
  }

  private pickInterval(): number {
    return 2.5 + this.randomFn() * 3.5;
  }

  update(deltaSec: number): number {
    const dt = Math.max(0, Math.min(0.1, deltaSec));

    if (this.blinkElapsed >= 0) {
      this.blinkElapsed += dt;
      if (this.blinkElapsed >= this.activeDuration) {
        if (this.doubleBlinkQueued) {
          this.doubleBlinkQueued = false;
          this.blinkElapsed = -0.055; // brief 55ms open gap before second blink
        } else {
          this.blinkElapsed = -1;
          this.nextBlinkAt = this.pickInterval();
        }
        return 0;
      }
      const u = clamp01(this.blinkElapsed / this.activeDuration);
      return Math.sin(u * Math.PI);
    }

    if (this.blinkElapsed < -0.001 && this.blinkElapsed > -1) {
      // Waiting inside short double-blink inter-gap
      this.blinkElapsed += dt;
      if (this.blinkElapsed >= 0) {
        this.blinkElapsed = 0;
        this.activeDuration = 0.12;
      }
      return 0;
    }

    this.nextBlinkAt -= dt;
    if (this.nextBlinkAt <= 0) {
      this.blinkElapsed = 0;
      this.activeDuration = 0.14;
      this.doubleBlinkQueued = this.randomFn() < 0.28;
    }
    return 0;
  }
}

/**
 * Generates organic eye saccades every 1.5-4.0s blended with pointer/viewer gaze tracking.
 */
export class SaccadeGazeController {
  private nextShiftIn: number;
  private offsetX = 0;
  private offsetY = 0;
  private currentX = 0;
  private currentY = 0;
  private readonly randomFn: () => number;

  constructor(randomFn: () => number = Math.random) {
    this.randomFn = randomFn;
    this.nextShiftIn = 1.5 + this.randomFn() * 2.5;
  }

  update(params: {
    deltaSec: number;
    pointerX: number;
    pointerY: number;
    baseHeightY: number;
    engaged?: boolean;
  }): { x: number; y: number; z: number } {
    const dt = Math.max(0.001, Math.min(0.1, params.deltaSec));
    this.nextShiftIn -= dt;

    if (this.nextShiftIn <= 0) {
      this.nextShiftIn = 1.5 + this.randomFn() * 2.5;
      // Smaller saccade radius when actively conversing/listening
      const spread = params.engaged ? 0.08 : 0.16;
      // 45% chance to return straight to camera lens
      if (this.randomFn() < 0.45) {
        this.offsetX = 0;
        this.offsetY = 0;
      } else {
        this.offsetX = (this.randomFn() * 2 - 1) * spread;
        this.offsetY = (this.randomFn() * 2 - 1) * (spread * 0.45);
      }
    }

    const targetX = this.offsetX + params.pointerX * 0.22;
    const targetY = params.baseHeightY + this.offsetY - params.pointerY * 0.12;

    this.currentX = THREE.MathUtils.damp(this.currentX, targetX, 11, dt);
    this.currentY = THREE.MathUtils.damp(this.currentY, targetY, 11, dt);

    return { x: this.currentX, y: this.currentY, z: 1.45 };
  }
}

export interface WaveGestureFrame {
  active: boolean;
  blendWeight: number;
  rightShoulder: EulerTuple;
  rightUpperArm: EulerTuple;
  rightLowerArm: EulerTuple;
  rightHand: EulerTuple;
  headTiltZ: number;
  headYawY: number;
  happyWeight: number;
}

/**
 * Multi-joint procedural 2.4s Wave state machine:
 * - Lift (0.0 - 0.45s): shoulder + upperArm + elbow + hand rise cleanly
 * - Oscillation (0.45 - 1.95s): ~2.6 Hz decaying wave arc + warm smile (0.55) + head tilt (0.12)
 * - Settle (1.95 - 2.40s): ease back smoothly to idle rest pose
 */
export class WaveGestureStateMachine {
  static readonly TOTAL_DURATION_SEC = 2.4;
  private active = false;
  private elapsedSec = 0;

  trigger(): void {
    this.active = true;
    this.elapsedSec = 0;
  }

  cancel(): void {
    this.active = false;
    this.elapsedSec = 0;
  }

  isActive(): boolean {
    return this.active;
  }

  getElapsed(): number {
    return this.elapsedSec;
  }

  update(deltaSec: number): WaveGestureFrame {
    if (!this.active) {
      return {
        active: false,
        blendWeight: 0,
        rightShoulder: { ...VRM_REST_POSE.rightShoulder },
        rightUpperArm: { ...VRM_REST_POSE.rightUpperArm },
        rightLowerArm: { ...VRM_REST_POSE.rightLowerArm },
        rightHand: { ...VRM_REST_POSE.rightHand },
        headTiltZ: 0,
        headYawY: 0,
        happyWeight: 0,
      };
    }

    this.elapsedSec += Math.max(0, Math.min(0.1, deltaSec));
    if (this.elapsedSec >= WaveGestureStateMachine.TOTAL_DURATION_SEC) {
      this.active = false;
      this.elapsedSec = 0;
      return {
        active: false,
        blendWeight: 0,
        rightShoulder: { ...VRM_REST_POSE.rightShoulder },
        rightUpperArm: { ...VRM_REST_POSE.rightUpperArm },
        rightLowerArm: { ...VRM_REST_POSE.rightLowerArm },
        rightHand: { ...VRM_REST_POSE.rightHand },
        headTiltZ: 0,
        headYawY: 0,
        happyWeight: 0,
      };
    }

    const t = this.elapsedSec;
    let blendWeight = 1;
    if (t < 0.45) {
      blendWeight = smoothstep(0.0, 0.45, t);
    } else if (t > 1.95) {
      blendWeight = 1 - smoothstep(1.95, 2.4, t);
    }

    // Decaying 2.6 Hz oscillation during [0.45s .. 1.95s]
    let waveOsc = 0;
    if (t >= 0.45 && t <= 1.95) {
      const oscProgress = (t - 0.45) / 1.5;
      const decay = 1 - 0.28 * oscProgress;
      const env = smoothstep(0.45, 0.62, t) * (1 - smoothstep(1.78, 1.95, t));
      waveOsc = Math.sin((t - 0.45) * Math.PI * 2 * 2.6) * decay * env;
    }

    const lerpAxis = (rest: number, target: number) =>
      THREE.MathUtils.lerp(rest, target, blendWeight);

    return {
      active: true,
      blendWeight,
      rightShoulder: {
        x: lerpAxis(VRM_REST_POSE.rightShoulder.x, -0.06),
        y: lerpAxis(VRM_REST_POSE.rightShoulder.y, 0.04),
        z: lerpAxis(VRM_REST_POSE.rightShoulder.z, -0.14),
      },
      rightUpperArm: {
        x: lerpAxis(VRM_REST_POSE.rightUpperArm.x, -0.35),
        y: lerpAxis(VRM_REST_POSE.rightUpperArm.y, 0.14),
        z: lerpAxis(VRM_REST_POSE.rightUpperArm.z, -0.35),
      },
      rightLowerArm: {
        x: lerpAxis(VRM_REST_POSE.rightLowerArm.x, -0.18),
        y: lerpAxis(VRM_REST_POSE.rightLowerArm.y, 1.45 + waveOsc * 0.18),
        z: lerpAxis(VRM_REST_POSE.rightLowerArm.z, -0.45 + waveOsc * 0.34),
      },
      rightHand: {
        x: lerpAxis(VRM_REST_POSE.rightHand.x, -0.14),
        y: lerpAxis(VRM_REST_POSE.rightHand.y, 0.24 + waveOsc * 0.16),
        z: lerpAxis(VRM_REST_POSE.rightHand.z, 0.08 + waveOsc * 0.22),
      },
      headTiltZ: 0.12 * blendWeight,
      headYawY: -0.06 * blendWeight,
      happyWeight: 0.55 * blendWeight,
    };
  }
}

export interface SubtleExpressionTargets {
  neutral: number;
  happy: number;
  relaxed: number;
  surprised: number;
  sad: number;
  angry: number;
}

/**
 * Infers expressive mood from live transcript cues or emotional trajectory text.
 */
export function inferMoodExpressionFromText(
  text: string | undefined,
  fallback: ExpressionState
): ExpressionState | 'sad' | 'angry' {
  const lower = (text || '').toLowerCase();
  if (!lower.trim()) return fallback;

  if (/\b(haha|hehe|lol|love|glad|happy|yay|awesome|excited|smile|laugh)\b/.test(lower)) {
    return 'happy';
  }
  if (/\b(sorry|miss|sad|lonely|hurt|upset|tough day|exhausted|sigh)\b/.test(lower)) {
    return 'sad';
  }
  if (/\b(whoa|wow|really\?|no way|seriously\?|shocked|what\?!)\b/.test(lower)) {
    return 'surprised';
  }
  if (/\b(annoyed|frustrated|mad|ugh|unfair|angry)\b/.test(lower)) {
    return 'angry';
  }
  if (/\b(calm|cozy|chill|warm|peaceful|gentle|here for you|breathe)\b/.test(lower)) {
    return 'caring';
  }
  return fallback;
}

/**
 * Maps expression state into subtle, natural VRM blendshape weights (0.25 - 0.65 max, never 1.0 caricature).
 */
export function computeSubtleExpressionTargets(
  expression: ExpressionState | 'sad' | 'angry',
  waveHappyBoost = 0
): SubtleExpressionTargets {
  let happy = 0.08; // subtle baseline cheek/mouth warmth
  let relaxed = 0.12;
  let surprised = 0;
  let sad = 0;
  let angry = 0;

  if (expression === 'happy') {
    happy = 0.56;
    relaxed = 0.22;
  } else if (expression === 'amused') {
    happy = 0.48;
    relaxed = 0.18;
  } else if (expression === 'caring') {
    happy = 0.34;
    relaxed = 0.45;
  } else if (expression === 'thoughtful') {
    relaxed = 0.38;
    happy = 0.04;
  } else if (expression === 'curious') {
    surprised = 0.28;
    happy = 0.22;
  } else if (expression === 'surprised') {
    surprised = 0.58;
  } else if (expression === 'sad') {
    sad = 0.52;
    happy = 0;
    relaxed = 0.1;
  } else if (expression === 'angry') {
    angry = 0.42;
    happy = 0;
    relaxed = 0;
  }

  happy = Math.min(0.65, Math.max(happy, waveHappyBoost));
  const peak = Math.max(happy, relaxed, surprised, sad, angry);
  const neutral = Math.max(0.15, 0.55 - peak * 0.5);

  return { neutral, happy, relaxed, surprised, sad, angry };
}

/**
 * Pure multi-layered procedural pose & expression solver for VRM avatars.
 * Combines normalized rest pose, breathing, torso sway + head stabilization,
 * listening micro-nods, speech-driven gestures, and the Wave state machine.
 */
export class VrmProceduralAnimator {
  readonly blinkController: NaturalBlinkController;
  readonly gazeController: SaccadeGazeController;
  readonly speechAnalyzer: SpeechCadenceAnalyzer;
  readonly waveMachine: WaveGestureStateMachine;

  private boneAngles: Record<AnimatedBoneName, EulerTuple>;
  private exprWeights: SubtleExpressionTargets;

  constructor(randomFn: () => number = Math.random) {
    this.blinkController = new NaturalBlinkController(randomFn);
    this.gazeController = new SaccadeGazeController(randomFn);
    this.speechAnalyzer = new SpeechCadenceAnalyzer();
    this.waveMachine = new WaveGestureStateMachine();

    this.boneAngles = {
      hips: { ...VRM_REST_POSE.hips },
      spine: { ...VRM_REST_POSE.spine },
      chest: { ...VRM_REST_POSE.chest },
      upperChest: { ...VRM_REST_POSE.upperChest },
      neck: { ...VRM_REST_POSE.neck },
      head: { ...VRM_REST_POSE.head },
      leftShoulder: { ...VRM_REST_POSE.leftShoulder },
      rightShoulder: { ...VRM_REST_POSE.rightShoulder },
      leftUpperArm: { ...VRM_REST_POSE.leftUpperArm },
      rightUpperArm: { ...VRM_REST_POSE.rightUpperArm },
      leftLowerArm: { ...VRM_REST_POSE.leftLowerArm },
      rightLowerArm: { ...VRM_REST_POSE.rightLowerArm },
      leftHand: { ...VRM_REST_POSE.leftHand },
      rightHand: { ...VRM_REST_POSE.rightHand },
    };

    this.exprWeights = {
      neutral: 0.45,
      happy: 0.1,
      relaxed: 0.14,
      surprised: 0,
      sad: 0,
      angry: 0,
    };
  }

  triggerGesture(type: 'wave' | 'nod' | 'tilt' | 'smile'): void {
    if (type === 'wave') {
      this.waveMachine.trigger();
    }
  }

  step(input: VrmPoseSolverInput): {
    bones: Record<AnimatedBoneName, EulerTuple>;
    blink: number;
    expressions: SubtleExpressionTargets;
    lookTarget: { x: number; y: number; z: number };
    hipsOffsetY: number;
  } {
    const t = input.elapsedSec;
    const dt = Math.max(0.001, Math.min(0.1, input.deltaSec));
    const speech = this.speechAnalyzer.update(input.speechRms, dt);
    const wave = this.waveMachine.update(dt);
    const blink = this.blinkController.update(dt);
    const lookTarget = this.gazeController.update({
      deltaSec: dt,
      pointerX: input.pointerX,
      pointerY: input.pointerY,
      baseHeightY: 1.45,
      engaged: speech.isSpeaking || input.userSpeaking,
    });

    // 1. Multi-frequency breathing (~0.25 Hz) & torso weight-shift sway (~0.12 Hz)
    const breathWave = Math.sin(t * Math.PI * 2 * 0.25);
    const swayWave = Math.sin(t * Math.PI * 2 * 0.12);
    const swaySec = Math.sin(t * Math.PI * 2 * 0.08 + 1.1);

    const speechEnergy = Math.max(speech.rms, input.speechSyllable * 0.75);

    const targets: Record<AnimatedBoneName, EulerTuple> = {
      hips: {
        x: VRM_REST_POSE.hips.x,
        y: VRM_REST_POSE.hips.y + swayWave * 0.025,
        z: VRM_REST_POSE.hips.z + swaySec * 0.014,
      },
      spine: {
        x: VRM_REST_POSE.spine.x + breathWave * 0.012 + speechEnergy * 0.018,
        y: VRM_REST_POSE.spine.y + swayWave * 0.022,
        z: VRM_REST_POSE.spine.z - swaySec * 0.012,
      },
      chest: {
        x: VRM_REST_POSE.chest.x + breathWave * 0.022,
        y: VRM_REST_POSE.chest.y + Math.sin(t * 0.55) * 0.014,
        z: VRM_REST_POSE.chest.z + swayWave * 0.01,
      },
      upperChest: {
        x: VRM_REST_POSE.upperChest.x + breathWave * 0.018,
        y: VRM_REST_POSE.upperChest.y,
        z: VRM_REST_POSE.upperChest.z,
      },
      // Counter-balance neck against spine/chest sway for eye-contact stabilization
      neck: {
        x: VRM_REST_POSE.neck.x - breathWave * 0.014,
        y: VRM_REST_POSE.neck.y - swayWave * 0.02 + input.pointerX * 0.07,
        z: VRM_REST_POSE.neck.z - swayWave * 0.008,
      },
      head: {
        x:
          VRM_REST_POSE.head.x +
          input.pointerY * 0.07 +
          Math.sin(t * 0.92) * 0.018 +
          Math.sin(t * 0.41 + 0.8) * 0.01,
        y:
          VRM_REST_POSE.head.y +
          input.pointerX * 0.14 +
          Math.sin(t * 0.52) * 0.042 +
          Math.sin(t * 0.23 + 1.4) * 0.022,
        z:
          VRM_REST_POSE.head.z +
          Math.sin(t * 0.37) * 0.024 +
          Math.sin(t * 0.19 + 2.0) * 0.012,
      },
      leftShoulder: {
        x: VRM_REST_POSE.leftShoulder.x,
        y: VRM_REST_POSE.leftShoulder.y,
        z: VRM_REST_POSE.leftShoulder.z + breathWave * 0.015 + speechEnergy * 0.035,
      },
      rightShoulder: {
        x: VRM_REST_POSE.rightShoulder.x,
        y: VRM_REST_POSE.rightShoulder.y,
        z: VRM_REST_POSE.rightShoulder.z - breathWave * 0.015 - speechEnergy * 0.045,
      },
      leftUpperArm: {
        x: VRM_REST_POSE.leftUpperArm.x - speechEnergy * 0.11,
        y: VRM_REST_POSE.leftUpperArm.y + speech.syllable * 0.06,
        z: VRM_REST_POSE.leftUpperArm.z - speechEnergy * 0.12 - breathWave * 0.014,
      },
      rightUpperArm: {
        x: VRM_REST_POSE.rightUpperArm.x - speechEnergy * 0.15,
        y: VRM_REST_POSE.rightUpperArm.y - speech.syllable * 0.08,
        z: VRM_REST_POSE.rightUpperArm.z + speechEnergy * 0.14 + breathWave * 0.014,
      },
      leftLowerArm: {
        x: VRM_REST_POSE.leftLowerArm.x - speechEnergy * 0.12,
        y: VRM_REST_POSE.leftLowerArm.y - speechEnergy * 0.24 - Math.sin(t * 3.1) * speechEnergy * 0.12,
        z: VRM_REST_POSE.leftLowerArm.z + speechEnergy * 0.08,
      },
      rightLowerArm: {
        x: VRM_REST_POSE.rightLowerArm.x - speechEnergy * 0.16,
        y: VRM_REST_POSE.rightLowerArm.y + speechEnergy * 0.32 + Math.sin(t * 3.6 + 0.7) * speechEnergy * 0.16,
        z: VRM_REST_POSE.rightLowerArm.z - speechEnergy * 0.1,
      },
      leftHand: {
        x: VRM_REST_POSE.leftHand.x + Math.sin(t * 2.4) * speechEnergy * 0.12,
        y: VRM_REST_POSE.leftHand.y - speech.syllable * 0.12,
        z: VRM_REST_POSE.leftHand.z + speechEnergy * 0.09,
      },
      rightHand: {
        x: VRM_REST_POSE.rightHand.x + Math.sin(t * 2.9 + 0.9) * speechEnergy * 0.15,
        y: VRM_REST_POSE.rightHand.y + speech.syllable * 0.16,
        z: VRM_REST_POSE.rightHand.z - speechEnergy * 0.11,
      },
    };

    // 2. Listening micro-nods when user speaks; rhythmic emphasis nods when Soul speaks
    if (input.userSpeaking && !speech.isSpeaking) {
      targets.head.x += Math.sin(t * 5.2) * 0.045 + 0.025;
      targets.head.z += 0.045;
    } else if (speech.isSpeaking) {
      targets.head.x += Math.sin(t * 4.4) * (0.04 * speech.rms) + speech.syllable * 0.055;
      targets.head.y += Math.sin(t * 2.1) * (0.045 * speech.rms);
      targets.head.z += Math.cos(t * 1.9) * (0.035 * speech.rms);
    }

    // 3. Explicit gesture overlays (Wave state machine or quick nod/tilt/smile)
    if (wave.active) {
      const w = wave.blendWeight;
      targets.rightShoulder.x = THREE.MathUtils.lerp(targets.rightShoulder.x, wave.rightShoulder.x, w);
      targets.rightShoulder.y = THREE.MathUtils.lerp(targets.rightShoulder.y, wave.rightShoulder.y, w);
      targets.rightShoulder.z = THREE.MathUtils.lerp(targets.rightShoulder.z, wave.rightShoulder.z, w);

      targets.rightUpperArm.x = THREE.MathUtils.lerp(targets.rightUpperArm.x, wave.rightUpperArm.x, w);
      targets.rightUpperArm.y = THREE.MathUtils.lerp(targets.rightUpperArm.y, wave.rightUpperArm.y, w);
      targets.rightUpperArm.z = THREE.MathUtils.lerp(targets.rightUpperArm.z, wave.rightUpperArm.z, w);

      targets.rightLowerArm.x = THREE.MathUtils.lerp(targets.rightLowerArm.x, wave.rightLowerArm.x, w);
      targets.rightLowerArm.y = THREE.MathUtils.lerp(targets.rightLowerArm.y, wave.rightLowerArm.y, w);
      targets.rightLowerArm.z = THREE.MathUtils.lerp(targets.rightLowerArm.z, wave.rightLowerArm.z, w);

      targets.rightHand.x = THREE.MathUtils.lerp(targets.rightHand.x, wave.rightHand.x, w);
      targets.rightHand.y = THREE.MathUtils.lerp(targets.rightHand.y, wave.rightHand.y, w);
      targets.rightHand.z = THREE.MathUtils.lerp(targets.rightHand.z, wave.rightHand.z, w);

      targets.head.z += wave.headTiltZ;
      targets.head.y += wave.headYawY;
    } else if (input.gesture) {
      if (input.gesture.type === 'nod') {
        const decay = 1 - clamp01(input.gesture.elapsedSec / 1.8);
        targets.head.x += Math.sin(input.gesture.elapsedSec * 6.5) * 0.14 * decay;
      } else if (input.gesture.type === 'tilt') {
        const arc = Math.sin(Math.min(Math.PI, input.gesture.elapsedSec * 2.1));
        targets.head.z += 0.16 * arc;
      }
    }

    // 4. Exponential damping on all normalized joints so motion is smooth and organic
    const boneKeys = Object.keys(targets) as AnimatedBoneName[];
    for (const key of boneKeys) {
      const isArmOrHand =
        key.includes('Arm') || key.includes('Hand') || key.includes('Shoulder');
      const lambda = wave.active && key.startsWith('right') ? 16 : isArmOrHand ? 10 : 8.5;
      const cur = this.boneAngles[key];
      const tgt = targets[key];
      cur.x = THREE.MathUtils.damp(cur.x, tgt.x, lambda, dt);
      cur.y = THREE.MathUtils.damp(cur.y, tgt.y, lambda, dt);
      cur.z = THREE.MathUtils.damp(cur.z, tgt.z, lambda, dt);
    }

    // 5. Cross-fade subtle VRM emotion presets (0.25 - 0.65 ceiling)
    const inferredMood = inferMoodExpressionFromText(input.moodCueText, input.expression);
    const exprTarget = computeSubtleExpressionTargets(
      inferredMood,
      Math.max(
        wave.happyWeight,
        input.gesture?.type === 'smile' ? 0.55 : 0
      )
    );
    (Object.keys(exprTarget) as Array<keyof SubtleExpressionTargets>).forEach((k) => {
      this.exprWeights[k] = THREE.MathUtils.damp(this.exprWeights[k], exprTarget[k], 6.5, dt);
    });

    return {
      bones: this.boneAngles,
      blink,
      expressions: this.exprWeights,
      lookTarget,
      hipsOffsetY: breathWave * 0.004,
    };
  }

  applyToVrm(
    vrm: VRM,
    input: VrmPoseSolverInput,
    visemes: { aa: number; ih: number; ou: number; ee: number; oh: number },
    lookAtObject?: THREE.Object3D | null
  ): void {
    const solved = this.step(input);

    // Apply all normalized humanoid rotations cleanly
    if (vrm.humanoid) {
      for (const boneName of Object.keys(solved.bones) as AnimatedBoneName[]) {
        const node = vrm.humanoid.getNormalizedBoneNode(boneName as VRMHumanBoneName);
        if (node) {
          const rot = solved.bones[boneName];
          node.rotation.set(rot.x, rot.y, rot.z);
        }
      }
    }

    // Apply lookAt target object for natural eye saccades
    if (lookAtObject) {
      lookAtObject.position.set(solved.lookTarget.x, solved.lookTarget.y, solved.lookTarget.z);
    }

    // Apply damped facial expressions, blink, and multi-viseme lip-sync
    const em = vrm.expressionManager;
    if (em) {
      em.setValue('blink', solved.blink);
      em.setValue('neutral', solved.expressions.neutral);
      em.setValue('happy', solved.expressions.happy);
      em.setValue('relaxed', solved.expressions.relaxed);
      em.setValue('surprised', solved.expressions.surprised);
      em.setValue('sad', solved.expressions.sad);
      em.setValue('angry', solved.expressions.angry);

      em.setValue('aa', visemes.aa);
      em.setValue('ih', visemes.ih);
      em.setValue('ou', visemes.ou);
      em.setValue('ee', visemes.ee);
      em.setValue('oh', visemes.oh);
    }

    vrm.scene.position.y = solved.hipsOffsetY;
    vrm.update(Math.max(0.001, Math.min(0.1, input.deltaSec)));
  }
}
