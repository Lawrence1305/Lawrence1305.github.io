import test from 'node:test';
import assert from 'node:assert/strict';

await import('../../projects/book_splitter/js/manualSplitEditor.js');

const {
  clampBoundary,
  normalizeSplitPoints,
  normalizeFromPages,
  pixelDelta
} = globalThis.BookSplitterManual;

test('clamps a boundary between neighboring minimum page heights', () => {
  const result = clampBoundary([0, 100, 300], 1, 10, 20);

  assert.deepEqual(result.points, [0, 20, 300]);
  assert.equal(result.value, 20);
});

test('ignores an invalid boundary value', () => {
  const result = clampBoundary([0, 100, 300], 1, 'invalid', 20);

  assert.deepEqual(result.points, [0, 100, 300]);
  assert.equal(result.value, 100);
});

test('normalizes unsorted interior boundaries', () => {
  assert.deepEqual(
    normalizeSplitPoints([0, 500, 200, 500, 900], 900),
    [0, 200, 500, 900]
  );
});

test('normalizes retained page ranges across a removed separator gap', () => {
  const pages = [
    { startY: 0, endY: 1000 },
    { startY: 1040, endY: 2000 }
  ];

  assert.deepEqual(normalizeFromPages(pages, 2000), [0, 1020, 2000]);
});

test('converts thumbnail drag distance to source pixels', () => {
  assert.equal(pixelDelta(12, 400, 1600), 48);
});
