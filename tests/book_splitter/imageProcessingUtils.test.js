import test from 'node:test';
import assert from 'node:assert/strict';

await import('../../projects/book_splitter/js/imageProcessingUtils.js');

const {
  MAX_FILE_SIZE_BYTES,
  getAnalysisDimensions,
  mapSplitPoints,
  validateImageFile
} = globalThis.BookSplitterUtils;

test('accepts an image exactly at the 20 MiB limit', () => {
  const result = validateImageFile({
    type: 'image/png',
    size: MAX_FILE_SIZE_BYTES
  });

  assert.equal(result.valid, true);
});

test('rejects an image over the 20 MiB limit', () => {
  const result = validateImageFile({
    type: 'image/png',
    size: MAX_FILE_SIZE_BYTES + 1
  });

  assert.equal(result.valid, false);
  assert.equal(result.code, 'file-too-large');
});

test('bounds a tall analysis image while preserving aspect ratio', () => {
  const dimensions = getAnalysisDimensions(1600, 48000);

  assert.ok(dimensions.width <= 1600);
  assert.ok(dimensions.height <= 12000);
  assert.ok(dimensions.width * dimensions.height <= 8000000);
  assert.ok(
    Math.abs(
      dimensions.width / dimensions.height - 1600 / 48000
    ) < 0.001
  );
});

test('maps analysis split points back to source coordinates', () => {
  assert.deepEqual(
    mapSplitPoints([0, 3000, 9000], 36000, 9000),
    [0, 12000, 36000]
  );
});
