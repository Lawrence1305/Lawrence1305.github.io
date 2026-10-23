# Book Splitter V3 Gray Detector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `grayV3` detector that keeps V1's 20-page result on the reference image while choosing better page separators.

**Architecture:** V3 extends V1's row analysis and gray validation. A separate pure module refines and deduplicates candidate bands, then selects an ordered page sequence with dynamic programming. V3 falls back to V1 when its own sequence is not confident.

**Tech Stack:** Browser JavaScript, Canvas API, Node built-in test runner, Playwright browser verification, Astro build.

---

### Task 1: Add Pure Candidate Selection Helpers

**Files:**
- Create: `projects/book_splitter/js/grayDetectorV3Core.js`
- Create: `tests/book_splitter/grayDetectorV3Core.test.js`

- [ ] **Step 1: Write failing tests for deduplication and page selection**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';

await import('../../projects/book_splitter/js/grayDetectorV3Core.js');

const { dedupeCandidates, selectPageSequence } = globalThis.BookSplitterV3Core;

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

  assert.deepEqual(result.map((item) => item.middle), [116, 900]);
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
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run:

```powershell
node --test tests/book_splitter/grayDetectorV3Core.test.js
```

Expected: module-not-found failure.

- [ ] **Step 3: Implement the pure helper module**

```javascript
(function (root, factory) {
  const api = factory();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (root && typeof root === 'object') {
    root.BookSplitterV3Core = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function candidateQuality(candidate) {
    return Math.max(0, Math.min(1.2, (candidate.score || 0) / 100));
  }

  function spacingPenalty(gap, target) {
    return Math.abs(gap - target) / Math.max(target, 1);
  }

  function dedupeCandidates(candidates, minGap) {
    const sorted = [...candidates].sort((a, b) => a.middle - b.middle);
    const clusters = [];
    let current = null;

    for (const candidate of sorted) {
      if (!current || candidate.middle - current.max > minGap) {
        if (current) clusters.push(current);
        current = {
          min: candidate.middle,
          max: candidate.middle,
          best: candidate
        };
      } else {
        current.max = Math.max(current.max, candidate.middle);
        if (candidateQuality(candidate) > candidateQuality(current.best)) {
          current.best = candidate;
        }
      }
    }

    if (current) clusters.push(current);
    return clusters
      .map((cluster) => cluster.best)
      .sort((a, b) => a.middle - b.middle);
  }

  function selectExact(candidates, imageHeight, pageCount, options) {
    const separatorCount = pageCount - 1;
    const count = candidates.length;

    if (separatorCount === 0) {
      return {
        boundaries: [0, imageHeight],
        selected: [],
        score: 100,
        pageCount
      };
    }

    if (count < separatorCount) return null;

    const target = imageHeight / pageCount;
    const minGap = Math.max(options.minPageHeight || 1, target * 0.45);
    const maxGap = target * 1.65;
    const dp = Array.from(
      { length: separatorCount + 1 },
      () => new Array(count).fill(-Infinity)
    );
    const previous = Array.from(
      { length: separatorCount + 1 },
      () => new Array(count).fill(-1)
    );

    for (let index = 0; index < count; index++) {
      const gap = candidates[index].middle;
      if (gap >= minGap && gap <= maxGap) {
        dp[1][index] =
          candidateQuality(candidates[index]) -
          spacingPenalty(gap, target) * 1.5;
      }
    }

    for (let used = 2; used <= separatorCount; used++) {
      for (let end = 0; end < count; end++) {
        for (let start = 0; start < end; start++) {
          if (!Number.isFinite(dp[used - 1][start])) continue;

          const gap =
            candidates[end].middle - candidates[start].middle;
          if (gap < minGap || gap > maxGap) continue;

          const value =
            dp[used - 1][start] +
            candidateQuality(candidates[end]) -
            spacingPenalty(gap, target) * 1.5;

          if (value > dp[used][end]) {
            dp[used][end] = value;
            previous[used][end] = start;
          }
        }
      }
    }

    let bestScore = -Infinity;
    let bestEnd = -1;

    for (let end = 0; end < count; end++) {
      if (!Number.isFinite(dp[separatorCount][end])) continue;

      const finalGap = imageHeight - candidates[end].middle;
      if (finalGap < minGap || finalGap > maxGap) continue;

      const value =
        dp[separatorCount][end] -
        spacingPenalty(finalGap, target) * 1.5;

      if (value > bestScore) {
        bestScore = value;
        bestEnd = end;
      }
    }

    if (bestEnd < 0) return null;

    const selected = [];
    let index = bestEnd;

    for (let used = separatorCount; used >= 1; used--) {
      selected.push(candidates[index]);
      index = previous[used][index];
    }

    selected.reverse();

    return {
      boundaries: [
        0,
        ...selected.map((candidate) => candidate.middle),
        imageHeight
      ],
      selected,
      score: bestScore,
      pageCount
    };
  }

  function scoreSequence(sequence, imageHeight) {
    const gaps = sequence.boundaries
      .slice(1)
      .map((value, index) => value - sequence.boundaries[index]);
    const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    const variance =
      gaps.reduce((sum, gap) => sum + (gap - mean) ** 2, 0) /
      gaps.length;
    const coefficient = Math.sqrt(variance) / Math.max(mean, 1);
    const quality =
      sequence.selected.reduce(
        (sum, candidate) => sum + candidateQuality(candidate),
        0
      ) / Math.max(sequence.selected.length, 1);

    return {
      ...sequence,
      quality,
      coefficient,
      total: quality * 0.7 + Math.max(0, 1 - coefficient) * 0.3
    };
  }

  function selectPageSequence(candidates, imageHeight, expectedPages, options) {
    const sorted = [...candidates].sort((a, b) => a.middle - b.middle);

    if (expectedPages > 0) {
      return selectExact(sorted, imageHeight, expectedPages, options);
    }

    const maxPages = Math.min(
      options.maxPages || 50,
      Math.floor(imageHeight / Math.max(options.minPageHeight || 1, 1))
    );
    let best = null;

    for (let pages = 2; pages <= maxPages; pages++) {
      const sequence = selectExact(sorted, imageHeight, pages, options);
      if (!sequence) continue;

      const scored = scoreSequence(sequence, imageHeight);
      if (!best || scored.total > best.total) best = scored;
    }

    return best;
  }

  return {
    candidateQuality,
    dedupeCandidates,
    selectPageSequence
  };
});
```

- [ ] **Step 4: Run the tests**

Run:

```powershell
node --test tests/book_splitter/grayDetectorV3Core.test.js
```

Expected: three tests pass.

- [ ] **Step 5: Commit**

```powershell
git add -- projects/book_splitter/js/grayDetectorV3Core.js tests/book_splitter/grayDetectorV3Core.test.js
git commit -m "feat: add V3 separator sequence helpers"
```

### Task 2: Implement the V3 Detector

**Files:**
- Create: `projects/book_splitter/js/graySeparatorDetectorV3.js`
- Modify: `projects/book_splitter/index.html`

- [ ] **Step 1: Create V3 as a V1 subclass with candidate refinement**

```javascript
class GraySeparatorDetectorV3 extends GraySeparatorDetector {
    detect(img, expectedPages = 0, options = {}) {
        try {
            const analysis = BookSplitterUtils.createAnalysisSurface(img);
            const config = this.buildConfig(
                img,
                analysis,
                options,
                expectedPages
            );
            const rows = this.analyzeRows(
                analysis.data,
                analysis.width,
                analysis.height
            );
            const boundaries = this.detectRegionChanges(rows, config);
            const rawCandidates = this.findSeparatorCandidates(
                boundaries,
                rows,
                analysis.data,
                analysis.width,
                config
            );
            const validCandidates = this.validateGraySeparators(
                rawCandidates,
                analysis.data,
                analysis.width,
                config
            );
            const refined = validCandidates.map((candidate) =>
                this.refineCandidate(candidate, rows, config)
            );
            const minGap = Math.max(
                6,
                Math.round(analysis.height * 0.003)
            );
            const candidates = BookSplitterV3Core.dedupeCandidates(
                refined,
                minGap
            );
            const sequence = BookSplitterV3Core.selectPageSequence(
                candidates,
                analysis.height,
                expectedPages,
                {
                    minPageHeight: Math.floor(analysis.height * 0.015),
                    maxPages: 50
                }
            );

            analysis.canvas.width = 0;
            analysis.canvas.height = 0;

            if (!sequence || sequence.pageCount < 2) {
                return this.detectWithV1(img, expectedPages, options);
            }

            return BookSplitterUtils.mapSplitPoints(
                sequence.boundaries,
                img.height,
                analysis.height
            );
        } catch (error) {
            return this.detectWithV1(img, expectedPages, options);
        }
    }

    buildConfig(img, analysis, options, expectedPages) {
        const sensitivity =
            options.sensitivity !== undefined ? options.sensitivity : 50;
        const isAutoMode = expectedPages === 0;
        const s = sensitivity / 10;
        const sf = sensitivity / 100;
        const scaleY = analysis.scaleY;

        return {
            windowSize: options.windowSize || 5,
            varianceChangeThreshold:
                options.varianceChangeThreshold || 0.5 - sf * 0.35,
            brightnessChangeThreshold:
                options.brightnessChangeThreshold || 15 - s * 1.2,
            edgeDensityChangeThreshold:
                options.edgeDensityChangeThreshold || 0.5 - sf * 0.35,
            grayBrightnessMin:
                options.grayBrightnessMin || 170 - s * 3,
            grayBrightnessMax:
                options.grayBrightnessMax || 230 + s * 3,
            grayColorDiffMax:
                options.grayColorDiffMax || 15 + s * 4,
            grayVarianceMax:
                options.grayVarianceMax || 10 + s * 3,
            minGrayRatio:
                options.minGrayRatio ||
                (isAutoMode ? 0.5 : 0.7 - sf * 0.3),
            minSeparatorHeight: Math.max(
                1,
                Math.round(
                    (options.minSeparatorHeight || (isAutoMode ? 2 : 3)) *
                    scaleY
                )
            ),
            maxSeparatorHeight: Math.max(
                1,
                Math.round(
                    (options.maxSeparatorHeight || 37.5) * scaleY
                )
            ),
            minPageHeight: Math.floor(
                img.height * (isAutoMode ? 0.02 : 0.015) * scaleY
            )
        };
    }

    refineCandidate(candidate, rows, config) {
        const min = Math.max(
            0,
            candidate.start - Math.round(config.maxSeparatorHeight)
        );
        const max = Math.min(
            rows.length - 1,
            candidate.end + Math.round(config.maxSeparatorHeight)
        );
        let start = candidate.middle;
        let end = candidate.middle;

        while (start > min && this.isSeparatorRow(rows[start - 1], config)) {
            start--;
        }

        while (end < max && this.isSeparatorRow(rows[end + 1], config)) {
            end++;
        }

        const middle = Math.round((start + end) / 2);
        const thickness = end - start + 1;
        const thicknessScore = Math.min(
            10,
            (thickness / Math.max(config.minSeparatorHeight, 1)) * 2
        );

        return {
            ...candidate,
            start,
            end,
            middle,
            height: thickness,
            score: candidate.score + thicknessScore
        };
    }

    isSeparatorRow(row, config) {
        return (
            row.edgeDensity <= 0.03 &&
            row.totalVariance <= config.grayVarianceMax &&
            row.avgBrightness >= config.grayBrightnessMin &&
            row.avgBrightness <= Math.min(255, config.grayBrightnessMax + 15)
        );
    }

    detectWithV1(img, expectedPages, options) {
        return new GraySeparatorDetector().detect(img, expectedPages, options);
    }
}

if (typeof window !== 'undefined') {
    window.GraySeparatorDetectorV3 = GraySeparatorDetectorV3;
}
```

- [ ] **Step 2: Load V3 after V1 and before V2**

```html
<script src="js/graySeparatorDetector.js"></script>
<script src="js/grayDetectorV3Core.js"></script>
<script src="js/graySeparatorDetectorV3.js"></script>
<script src="js/graySeparatorDetectorV2.js"></script>
```

- [ ] **Step 3: Check syntax and fallback availability**

Run:

```powershell
node --check projects/book_splitter/js/grayDetectorV3Core.js
node --check projects/book_splitter/js/graySeparatorDetectorV3.js
rg -n "graySeparatorDetector.js|grayDetectorV3Core.js|graySeparatorDetectorV3.js" projects/book_splitter/index.html
```

Expected: both syntax checks succeed and the three V3 scripts appear in order.

- [ ] **Step 4: Commit**

```powershell
git add -- projects/book_splitter/js/graySeparatorDetectorV3.js projects/book_splitter/index.html
git commit -m "feat: add V3 gray separator detector"
```

### Task 3: Add the V3 UI Option

**Files:**
- Modify: `projects/book_splitter/index.html`
- Modify: `projects/book_splitter/js/app.js`

- [ ] **Step 1: Add the detection option**

```html
<option value="grayV3">灰色分隔线检测 V3 (改进)</option>
```

Place it immediately after the V1 option.

- [ ] **Step 2: Show expected-pages controls for V3**

```javascript
expectedPagesGroup.style.display =
    mode === 'gray' || mode === 'grayV2' || mode === 'grayV3'
        ? 'block'
        : 'none';
```

- [ ] **Step 3: Route V3 through the existing gray processing flow**

```javascript
const detector =
    detectionMode === 'grayV3'
        ? new GraySeparatorDetectorV3()
        : new GraySeparatorDetector();
```

In `processImage()`, change the V1 branch condition to:

```javascript
} else if (detectionMode === 'gray' || detectionMode === 'grayV3') {
```

Use `detectionMode` only for the debug label:

```javascript
this.addDebugLog(
    detectionMode === 'grayV3'
        ? '使用灰色分隔线检测器 V3'
        : '使用灰色分隔线检测器',
    null,
    'info'
);
```

- [ ] **Step 4: Verify the option reaches the detector**

Run:

```powershell
rg -n "grayV3|GraySeparatorDetectorV3" projects/book_splitter/index.html projects/book_splitter/js/app.js
```

Expected: the option, visibility rule, constructor selection, and processing branch all appear.

- [ ] **Step 5: Commit**

```powershell
git add -- projects/book_splitter/index.html projects/book_splitter/js/app.js
git commit -m "feat: expose V3 gray separator detection"
```

### Task 4: Verify on the Reference Image

**Files:**
- Modify: `projects/book_splitter/CLAUDE.md`

- [ ] **Step 1: Document V3**

```markdown
### Gray separator V3

V3 extends V1's row analysis, recenters candidates on complete separator bands,
deduplicates nearby candidates, and uses dynamic programming to select a page
sequence. Expected page counts are exact. Automatic mode falls back to V1 when V3
cannot form a confident sequence.
```

- [ ] **Step 2: Run unit tests**

Run:

```powershell
node --test tests/book_splitter/grayDetectorV3Core.test.js tests/book_splitter/imageProcessingUtils.test.js
```

Expected: all tests pass.

- [ ] **Step 3: Verify the reference image in the browser**

Start a static server and open Book Splitter with
`E:\Browser_Download\2026-10-23_134220.png`.

For sensitivity 50:

1. V3 automatic mode returns 20 pages.
2. V3 with expected pages set to 20 returns 20 pages.
3. Printed V1 and V3 split coordinates are compared.
4. Any V3 coordinate that differs from V1 is closer to the center of a page separator,
   not inside page content.
5. Preview and PNG export complete without alerts.

- [ ] **Step 4: Check sensitivity stability**

Run the reference image through V3 at sensitivities 20, 50, and 80. Each run must return
20 pages; acceptable boundary changes are limited to nearby separator bands.

- [ ] **Step 5: Run the site build**

Run:

```powershell
npm run build
```

Expected: Astro build completes successfully.

- [ ] **Step 6: Commit**

```powershell
git add -- projects/book_splitter/CLAUDE.md
git commit -m "docs: document V3 gray separator detection"
```

## Self-Review

- Spec coverage: V1 reuse, candidate recentering, deduplication, dynamic selection, fallback,
  UI routing, reference-image behavior, and V1/V2 preservation all map to Tasks 1-4.
- Placeholder scan: all implementation steps include concrete code or commands.
- Type consistency: `dedupeCandidates`, `selectPageSequence`, `refineCandidate`,
  `detectWithV1`, `grayV3`, and `GraySeparatorDetectorV3` are defined before later use.
