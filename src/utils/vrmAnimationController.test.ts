import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import {
  NaturalBlinkController,
  SaccadeGazeController,
  SpeechCadenceAnalyzer,
  VRM_REST_POSE,
  VrmProceduralAnimator,
  WaveGestureStateMachine,
  computeSubtleExpressionTargets,
  computeTimeDomainRms,
  inferMoodExpressionFromText,
} from './vrmAnimationController';

test('VRM_REST_POSE lowers arms cleanly out of stiff A-pose', () => {
  assert.ok(VRM_REST_POSE.leftUpperArm.z > 1.0);
  assert.ok(VRM_REST_POSE.rightUpperArm.z < -1.0);
  assert.ok(VRM_REST_POSE.leftLowerArm.y < -0.15);
  assert.ok(VRM_REST_POSE.rightLowerArm.y > 0.15);
});

test('NaturalBlinkController spaces blinks between 2.5s-6.0s and executes 0.14s bell curve', () => {
  const fixedRand = () => 0.5; // interval = 2.5 + 1.75 = 4.25s, doubleBlink=false (0.5 >= 0.28)
  const ctrl = new NaturalBlinkController(fixedRand);

  // No blink during wait period
  for (let i = 0; i < 40; i++) {
    assert.equal(ctrl.update(0.1), 0);
  }
  // Advance past 4.25s trigger
  ctrl.update(0.1);
  ctrl.update(0.1);
  ctrl.update(0.06); // blink started!
  const midVal = ctrl.update(0.07); // halfway through 0.14s blink
  assert.ok(midVal > 0.9 && midVal <= 1, `Expected peak blink near 1.0, got ${midVal}`);

  // Finishes smoothly back to 0
  assert.equal(ctrl.update(0.08), 0);
});

test('SaccadeGazeController shifts lookAt target naturally within camera plane', () => {
  let seq = 0;
  const values = [0.2, 0.9, 0.85, 0.2, 0.5];
  const gaze = new SaccadeGazeController(() => values[seq++ % values.length]);
  const initial = gaze.update({ deltaSec: 0.05, pointerX: 0, pointerY: 0, baseHeightY: 1.45 });
  assert.equal(initial.z, 1.45);

  let moved = initial;
  for (let i = 0; i < 45; i++) {
    moved = gaze.update({ deltaSec: 0.08, pointerX: 0.25, pointerY: -0.1, baseHeightY: 1.45 });
  }
  assert.ok(Math.abs(moved.x) > 0.02);
});

test('WaveGestureStateMachine completes Lift (0-0.45s), Oscillation (0.45-1.95s), and Settle (1.95-2.4s)', () => {
  const wave = new WaveGestureStateMachine();
  assert.equal(wave.isActive(), false);

  wave.trigger();
  assert.equal(wave.isActive(), true);

  // Lift phase raises right arm toward camera (0.45s across clamped 0.1s ticks)
  const liftFrame = wave.update(0.1);
  const liftMid = wave.update(0.1);
  wave.update(0.1);
  wave.update(0.1);
  const liftEnd = wave.update(0.05); // t = 0.45s
  assert.equal(liftFrame.active, true);
  assert.ok(liftEnd.rightUpperArm.z > VRM_REST_POSE.rightUpperArm.z + 0.5);
  assert.ok(liftEnd.rightLowerArm.y > 1.2);
  assert.ok(liftEnd.happyWeight > 0.5 && liftEnd.happyWeight <= 0.6);
  assert.ok(Math.abs(liftEnd.headTiltZ - 0.12) < 0.02);
  assert.ok(liftMid.blendWeight < liftEnd.blendWeight);

  // Oscillation phase produces alternating lowerArm/hand wave arc at 2.6 Hz
  const oscAngles: number[] = [];
  for (let i = 0; i < 12; i++) {
    const f = wave.update(0.09);
    oscAngles.push(f.rightLowerArm.z);
  }
  const maxZ = Math.max(...oscAngles);
  const minZ = Math.min(...oscAngles);
  assert.ok(maxZ - minZ > 0.35, `Expected visible wave oscillation arc, got range ${maxZ - minZ}`);

  // Settle phase returns cleanly to inactive rest pose by 2.45s
  for (let i = 0; i < 15; i++) {
    wave.update(0.08);
  }
  assert.equal(wave.isActive(), false);
});

test('WaveGestureStateMachine restarts cleanly on rapid re-tap mid-wave', () => {
  const wave = new WaveGestureStateMachine();
  wave.trigger();
  for (let i = 0; i < 10; i++) wave.update(0.1);
  assert.ok(wave.getElapsed() > 0.9);

  wave.trigger();
  assert.equal(wave.getElapsed(), 0);
  assert.equal(wave.isActive(), true);
});

test('SpeechCadenceAnalyzer & VrmProceduralAnimator lift arms/nods during active TTS and damp back on silence', () => {
  const samples = new Float32Array(128).fill(0.25);
  const rms = computeTimeDomainRms(samples);
  assert.ok(rms > 0.7 && rms <= 1);

  const animator = new VrmProceduralAnimator(() => 0.5);

  // Advance several frames silently -> arms settle close to rest pose
  let silentPose = animator.step({
    elapsedSec: 0,
    deltaSec: 0.05,
    speechRms: 0,
    speechSyllable: 0,
    userSpeaking: false,
    pointerX: 0,
    pointerY: 0,
    expression: 'neutral',
  });
  for (let i = 1; i <= 30; i++) {
    silentPose = animator.step({
      elapsedSec: i * 0.05,
      deltaSec: 0.05,
      speechRms: 0,
      speechSyllable: 0,
      userSpeaking: false,
      pointerX: 0,
      pointerY: 0,
      expression: 'neutral',
    });
  }
  assert.ok(Math.abs(silentPose.bones.rightUpperArm.z - VRM_REST_POSE.rightUpperArm.z) < 0.05);
  const silentRightLowerY = silentPose.bones.rightLowerArm.y;

  // Feed strong speech bursts -> forearms & hands lift expressively
  let speakingPose = silentPose;
  for (let i = 1; i <= 15; i++) {
    speakingPose = animator.step({
      elapsedSec: 1.5 + i * 0.04,
      deltaSec: 0.04,
      speechRms: 0.85,
      speechSyllable: 0.9,
      userSpeaking: false,
      pointerX: 0,
      pointerY: 0,
      expression: 'happy',
    });
  }
  assert.ok(speakingPose.bones.rightLowerArm.y > silentRightLowerY + 0.12);
  assert.ok(speakingPose.expressions.happy > 0.25 && speakingPose.expressions.happy <= 0.65);

  // Test SpeechCadenceAnalyzer directly
  const analyzer = new SpeechCadenceAnalyzer();
  const s1 = analyzer.update(0.6, 0.03);
  assert.equal(s1.isSpeaking, true);
  assert.ok(s1.syllable > 0.2);
});

test('computeSubtleExpressionTargets caps VRM weights softly (0.25-0.65) and inferMoodExpressionFromText detects tone', () => {
  assert.equal(inferMoodExpressionFromText('Haha I love that idea!', 'neutral'), 'happy');
  assert.equal(inferMoodExpressionFromText('Whoa no way, really?!', 'neutral'), 'surprised');
  assert.equal(inferMoodExpressionFromText('Sorry you had a tough day.', 'neutral'), 'sad');

  const happy = computeSubtleExpressionTargets('happy');
  assert.ok(happy.happy >= 0.4 && happy.happy <= 0.65);
  assert.ok(happy.neutral > 0.1);

  const angry = computeSubtleExpressionTargets('angry');
  assert.ok(angry.angry >= 0.3 && angry.angry <= 0.65);
});

test('VrmProceduralAnimator.applyToVrm drives normalized humanoid bones, lookAtTarget, expressions, and vrm.update', () => {
  const rightUpperArm = new THREE.Group();
  const head = new THREE.Group();
  const lookAtTarget = new THREE.Object3D();
  const setVals: Record<string, number> = {};
  let updatedDt = 0;

  const mockVrm = {
    scene: new THREE.Group(),
    humanoid: {
      getNormalizedBoneNode: (name: string) => {
        if (name === 'rightUpperArm') return rightUpperArm;
        if (name === 'head') return head;
        return null;
      },
    },
    expressionManager: {
      setValue: (name: string, val: number) => {
        setVals[name] = val;
      },
    },
    update: (dt: number) => {
      updatedDt = dt;
    },
  } as unknown as VRM;

  const animator = new VrmProceduralAnimator(() => 0.5);
  animator.triggerGesture('wave');

  animator.applyToVrm(
    mockVrm,
    {
      elapsedSec: 0.4,
      deltaSec: 0.05,
      speechRms: 0.4,
      speechSyllable: 0.2,
      userSpeaking: false,
      pointerX: 0.1,
      pointerY: 0,
      expression: 'happy',
      moodCueText: 'Hey! So good to see you!',
    },
    { aa: 0.4, ih: 0.1, ou: 0, ee: 0, oh: 0.2 },
    lookAtTarget
  );

  assert.ok(updatedDt > 0);
  assert.equal(setVals.aa, 0.4);
  assert.ok(lookAtTarget.position.z > 1);
  assert.ok(rightUpperArm.rotation.z < 0);
});
