import test from 'node:test';
import assert from 'node:assert/strict';

await import('../../projects/book_splitter/js/imageProcessingUtils.js');

const {
  MAX_FILE_SIZE_BYTES,
  getAnalysisDimensions,
  mapSplitPoints,
  validateImageFile
} = globalThis.BookSplitterUtils;

test('does not reject a large image by default', () => {
  const result = validateImageFile({
    type: 'image/png',
    size: 200 * 1024 * 1024
  });

  assert.equal(result.valid, true);
  assert.equal(result.code, 'ok');
  assert.equal(MAX_FILE_SIZE_BYTES, Number.POSITIVE_INFINITY);
});

test('supports an explicit optional byte limit', () => {
  const result = validateImageFile(
    { type: 'image/png', size: 11 },
    10
  );

  assert.equal(result.valid, false);
  assert.equal(result.code, 'file-too-large');
});

test('continues to reject non-image files', () => {
  const result = validateImageFile({
    type: 'application/pdf',
    size: 100
  });

  assert.equal(result.valid, false);
  assert.equal(result.code, 'not-an-image');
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
