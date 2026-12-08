import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_LOCAL_PORTRAIT_DIM,
  computeScaledDimensions,
  isSupportedPortraitFile,
} from './assetUpload';

test('isSupportedPortraitFile accepts png, jpg, webp and rejects invalid files', () => {
  assert.equal(
    isSupportedPortraitFile({ type: 'image/png', name: 'aria.png', size: 1024 }).valid,
    true
  );
  assert.equal(
    isSupportedPortraitFile({ type: 'image/jpeg', name: 'aria.jpg', size: 2048 }).valid,
    true
  );
  assert.equal(
    isSupportedPortraitFile({ type: 'image/webp', name: 'aria.webp', size: 4096 }).valid,
    true
  );
  assert.equal(
    isSupportedPortraitFile({ type: '', name: 'portrait.JPG', size: 512 }).valid,
    true
  );

  assert.equal(
    isSupportedPortraitFile({ type: 'image/gif', name: 'anim.gif', size: 500 }).valid,
    false
  );
  assert.equal(
    isSupportedPortraitFile({ type: 'text/plain', name: 'notes.txt', size: 100 }).valid,
    false
  );
  assert.equal(
    isSupportedPortraitFile({
      type: 'image/png',
      name: 'huge.png',
      size: 20 * 1024 * 1024,
    }).valid,
    false
  );
});

test('computeScaledDimensions preserves aspect ratio and caps longest edge to 900px', () => {
  assert.deepEqual(computeScaledDimensions(600, 750), { width: 600, height: 750 });
  assert.deepEqual(computeScaledDimensions(1800, 2700), {
    width: 600,
    height: MAX_LOCAL_PORTRAIT_DIM,
  });
  assert.deepEqual(computeScaledDimensions(3600, 1800), {
    width: MAX_LOCAL_PORTRAIT_DIM,
    height: 450,
  });
});
