import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import {
  applyAvatarConfigToVrm,
  classifyVrmMaterialSlot,
  computeBlinkValue,
  computeLipSyncVisemes,
  computeVrmExpressionWeights,
} from './vrmAvatarHelpers';

test('classifyVrmMaterialSlot distinguishes hair, skin, eye, outfit, and accessory materials', () => {
  assert.equal(classifyVrmMaterialSlot('MToon_Hair_Front'), 'hair');
  assert.equal(classifyVrmMaterialSlot('F00_000_00_Face_00_SKIN'), 'skin');
  assert.equal(classifyVrmMaterialSlot('EyeIris_01'), 'eye');
  assert.equal(classifyVrmMaterialSlot('EyeWhite_Sclera'), 'other');
  assert.equal(classifyVrmMaterialSlot('Jacket_Tops_CLOTH'), 'outfit');
  assert.equal(classifyVrmMaterialSlot('Mat_01', ['Studio_Headphones_R']), 'accessory');
});

test('applyAvatarConfigToVrm updates material colors, MToon shade factors, and accessory visibility', () => {
  const hairMat = new THREE.MeshStandardMaterial({ name: 'Hair_Strand', color: '#000000' });
  const skinMat = new THREE.MeshStandardMaterial({ name: 'Face_Skin', color: '#ffffff' });
  const outfitMat = new THREE.MeshStandardMaterial({ name: 'Tops_Cloth', color: '#ffffff', roughness: 0.2 });

  // Simulate MToon-like uniform structure
  (hairMat as unknown as { shadeColorFactor: THREE.Color }).shadeColorFactor = new THREE.Color('#000000');

  const root = new THREE.Group();
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(), [hairMat, skinMat, outfitMat]);
  bodyMesh.name = 'CharacterMesh';
  const glassesMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  glassesMesh.name = 'Accessory_Glasses';
  const headphonesMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  headphonesMesh.name = 'Headphones_Mesh';
  root.add(bodyMesh, glassesMesh, headphonesMesh);

  const mockVrm = {
    scene: root,
    materials: [hairMat, skinMat, outfitMat],
  } as unknown as VRM;

  applyAvatarConfigToVrm(mockVrm, {
    hairColor: '#aa3344',
    skinTone: '#e8c4a8',
    eyeColor: '#2255aa',
    outfit: 'blazer',
    accessory: 'headphones',
    room: 'studio',
    expression: 'happy',
  });

  assert.equal(hairMat.color.getHexString(), new THREE.Color('#aa3344').getHexString());
  assert.equal(skinMat.color.getHexString(), new THREE.Color('#e8c4a8').getHexString());
  assert.equal(outfitMat.roughness, 0.46);
  assert.equal(glassesMesh.visible, false);
  assert.equal(headphonesMesh.visible, true);
});

test('computeBlinkValue stays 0 between blinks and peaks smoothly inside blink window', () => {
  assert.equal(computeBlinkValue(1.2), 0);
  const midBlink = computeBlinkValue(3.75);
  assert.ok(midBlink > 0.9 && midBlink <= 1);
});

test('computeVrmExpressionWeights and computeLipSyncVisemes map states cleanly', () => {
  const happyWeights = computeVrmExpressionWeights('happy');
  assert.ok(happyWeights.happy >= 0.4 && happyWeights.happy <= 0.65);
  assert.equal(happyWeights.surprised, 0);

  const silent = computeLipSyncVisemes(0, 1.0);
  assert.deepEqual(silent, { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 });

  const talking = computeLipSyncVisemes(0.8, 1.25);
  const sum = talking.aa + talking.ih + talking.ou + talking.ee + talking.oh;
  assert.ok(sum > 0.5);
});
