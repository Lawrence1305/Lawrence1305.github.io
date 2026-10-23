import test from 'node:test';
import assert from 'node:assert/strict';

await import('../../projects/book_splitter/js/grayDetectorV3Core.js');

const {
  dedupeCandidates,
  selectPageSequence
} = globalThis.BookSplitterV3Core;

test('deduplicates nearby candidates and keeps the highest score', () => {
  const result = dedupeCandidates(
    [
      { middle: 100, score: 60 },
      { middle: 116, score: 82 },
      { middle: 132, score: 70 },
      { middle: 900, score: 75 }
    ],
    40
  );

  assert.deepEqual(
    result.map((item) => item.middle),
    [116, 900]
  );
});

test('keeps distinct non-overlapping separator bands', () => {
  const result = dedupeCandidates(
    [
      { start: 100, end: 110, middle: 105, score: 60 },
      { start: 106, end: 116, middle: 111, score: 82 },
      { start: 120, end: 130, middle: 125, score: 70 }
    ],
    10
  );

  assert.deepEqual(
    result.map((item) => item.middle),
    [111, 125]
  );
});

test('selects exactly nineteen separators for a twenty-page request', () => {
  const candidates = Array.from({ length: 19 }, (_, index) => ({
    middle: (index + 1) * 1000,
    score: 88 - (index % 3) * 2
  }));
  const result = selectPageSequence(candidates, 20000, 20, {
    minPageHeight: 500
  });

  assert.equal(result.boundaries.length, 21);
  assert.equal(result.boundaries[0], 0);
  assert.equal(result.boundaries.at(-1), 20000);
});

test('automatic selection ignores weaker separators inside pages', () => {
  const pageCount = 20;
  const pageHeight = 1000;
  const candidates = [];

  for (let index = 1; index < pageCount; index++) {
    candidates.push({
      middle: index * pageHeight,
      score: 90
    });
  }

  for (let index = 0; index < pageCount; index++) {
    candidates.push({
      middle: index * pageHeight + 420,
      score: 50
    });
  }

  const result = selectPageSequence(candidates, 20000, 0, {
    minPageHeight: 500,
    maxPages: 30
  });

  assert.equal(result.pageCount, 20);
});
