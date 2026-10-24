# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Pure frontend static website (no build step, no package manager, no server) that splits long book page screenshots into individual pages. All processing happens client-side via Canvas API. Open `index.html` directly in a browser to run.

## Script loading order

`index.html` loads scripts in this dependency chain (order matters):
1. `jspdf.umd.min.js` (CDN, external)
2. `js/imageProcessingUtils.js` — shared validation, image loading, analysis sizing
3. `js/manualSplitEditor.js` — manual boundary clamping, normalization, drag conversion
4. `js/graySeparatorDetector.js` — GraySeparatorDetector (V1)
5. `js/grayDetectorV3Core.js` — candidate deduplication and page-sequence selection
6. `js/graySeparatorDetectorV3.js` — GraySeparatorDetectorV3 (improved V1)
7. `js/graySeparatorDetectorV2.js` — GraySeparatorDetectorV2
8. `js/imageAnalyzer.js` — ImageAnalyzer class
9. `js/imageProcessor.js` — ImageProcessor class
10. `js/pdfGenerator.js` — PDFGenerator class
11. `js/app.js` — ImageSplitterApp (main controller, initializes on DOMContentLoaded)

## Large image processing

Image loading uses temporary object URLs. Detectors draw the source into a bounded analysis
Canvas (maximum 1600 × 12000 and 8 megapixels), run detection there, and map split points
back to source coordinates. Crops are drawn directly from the source image; page Canvas
instances are released after their PNG data URL is produced.

Image validation has no default byte limit in `imageProcessingUtils.js`; callers may still
provide an explicit finite limit. Keep the unlimited upload hint in `index.html` in sync.

## Architecture: four processing paths

**Path A — Gray separator V2:**
`app.processImage()` creates a `GraySeparatorDetectorV2`, calls `detector.detect(img, expectedPages, { sensitivity })`. V2 directly scans for contiguous gray bands (rows with low color variance, R≈G≈B, moderate brightness), scores them by gray purity + uniformity + context contrast + thickness, then selects the best set of non-overlapping bands. Returns a `splitPoints` array. The rest (canvas slicing, `filterSeparatorPages`, preview) is identical to V1.

**Path B — Gray separator V1 (default):**
Same flow as V2 but uses `GraySeparatorDetector`. The V1 approach detects region-change boundaries first, then validates candidate regions as light-gray after the fact.

**Path C — Gray separator V3 (improved V1):**
Same app processing flow as V1 but uses `GraySeparatorDetectorV3`. It runs strict,
balanced, and permissive candidate passes, refines candidate bands, deduplicates nearby
results, and selects a page sequence with dynamic programming. Expected page counts are
exact; automatic mode falls back to V1 when no confident sequence is available.

**Path D — All other modes (auto/gradient/edge/projection/color/hybrid):**
`app.processImage()` delegates to `ImageProcessor.process(image, sensitivity, progressCallback, detectionMode)`, which internally dispatches to one of six detection methods and returns page data URLs plus source split points.

## Unlimited uploads and exact page counts

Image validation has no default byte limit; callers may still pass an explicit finite limit.
Gray modes V1/V2/V3 enforce a non-zero expected page count after detection. Counts are
reduced by merging the smallest adjacent page pair, or increased by splitting the tallest
page at its midpoint. Impossible counts below the 20-pixel page-height constraint throw an
error. V1 is the default selector option.

All paths ultimately produce an array of page `dataURL` strings stored in
`this.processedPages`, displayed in the preview grid, then exported by `PDFGenerator` or
downloaded directly as PNGs.

## GraySeparatorDetectorV2 pipeline

V2 detects page gaps by finding low-activity regions (regardless of color — works for white gaps, gray bands, or any uniform separators):

1. `analyzeRows()` — per-row `activity` = edge density × 0.6 + normalized variance × 0.4. Text rows have high activity; gap rows have near-zero activity.
2. `findGapBands()` — scans for contiguous rows where activity ≤ maxGapActivity (0.02 + s×0.10)
3. `mergeNearbyBands()` — merges adjacent gap bands within mergeDistance, since page separators often appear as several close white bands (margins + gap)
4. `scoreBands()` — scores each merged band 0-100 by: width prominence vs global median (40%) + activity contrast with surroundings (30%) + uniformity (20%) + position (10%)
5. Selection — `selectByExpectedPages()` picks best bands near evenly-spaced expected positions; `selectAutomatically()` estimates page count from median gap between top bands

Sensitivity (0-100, default 20) normalized as `s = sensitivity / 100`. At s=0 only the widest, highest-contrast bands qualify; at s=1 even narrow gaps count. V2 receives raw sensitivity and handles all threshold mapping internally.

## GraySeparatorDetector V1 pipeline

1. `analyzeRows()` — samples every row for avg RGB, variance, brightness, edge density
2. `detectRegionChanges()` — sliding window comparison looking for variance/brightness/edge density deltas
3. `findSeparatorCandidates()` — searches near detected boundaries for low-variance regions
4. `validateGraySeparators()` — confirms candidate regions are actually light-gray (within configurable color thresholds)
5. Selection — if `expectedPages > 0`, uses `selectByExpectedPages()`; otherwise `selectAutomatically()` estimates from gap distribution

## GraySeparatorDetector V3 pipeline

1. Reuses V1 row analysis and gray validation.
2. Runs strict, balanced, and permissive candidate configurations, using capped separator
   band heights and progressively wider gray thresholds.
3. Refines each candidate around its surrounding low-activity band.
4. Deduplicates nearby candidates with a fixed-window merge and keeps the strongest result.
5. Uses dynamic programming to select either the exact expected page count or the most
   regular automatic sequence.
6. Falls back to V1 when V3 cannot produce a confident sequence.

## ImageProcessor detection modes

All modes share the same interface: `detectSplitPoints(data, width, height, sensitivity)` returns `[0, ...splitYs, height]`. The `splitImage()` method converts split points to dataURLs. Modes are dispatched by string name in a switch statement (line 57-72 of imageProcessor.js).

## Manual boundary editing

Detection results retain the source image and source-coordinate split points. Preview edit
mode renders page windows over the source image with shared boundaries. Dragging or using
the `±1`/`±10` controls updates split coordinates; "更新预览" re-crops all pages from the
manual split points without running separator-page filtering again. Pending edits block
export until applied.

## Tests

Shared image sizing, upload validation, and V3 candidate selection have Node unit tests:

```bash
node --test tests/book_splitter/imageProcessingUtils.test.js tests/book_splitter/grayDetectorV3Core.test.js tests/book_splitter/manualSplitEditor.test.js
```

The complete Browser/Canvas flow still requires opening `index.html` and testing with sample
book images.
