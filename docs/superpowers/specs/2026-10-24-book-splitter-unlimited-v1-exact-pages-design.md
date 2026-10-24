# Book Splitter Unlimited Upload, V1 Default, and Exact Expected Pages

## Goal

Remove the app's upload-size barrier, make gray separator V1 the default detection mode,
and guarantee that a non-zero expected page count is honored exactly.

## Unlimited Upload

"Unlimited" means Book Splitter no longer rejects files based on byte size. The browser's
available memory and image decoding limits remain physical constraints.

- Keep image MIME-type validation.
- Remove the visible 20 MB limit.
- Change the upload hint to state that file size is not limited by the app but depends on
  available browser memory.
- Preserve bounded image analysis so decoding and detection do not duplicate full-resolution
  pixel buffers.
- If the browser cannot decode or process a very large image, report the existing loading or
  Canvas error instead of applying an arbitrary app-level limit.

## V1 Default

- Move `灰色分隔线检测 V1` to the first position in the detection-mode selector.
- Mark it selected in the initial HTML.
- The expected-page input remains visible by default because V1 supports it.
- V2 and V3 remain available and retain their existing behavior.

## Exact Expected Page Count

When the user enters an expected page count for V1, V2, or V3, the final page count must
equal that value. A value of `0` continues to mean automatic detection.

After detection, normalize split points and compare the detected page count with the expected
count.

### Too many pages

Repeatedly remove the boundary whose removal creates the shortest combined page. This makes
the smallest impact on existing page content while reducing the page count.

### Too few pages

Repeatedly split the current tallest page at its midpoint until the requested count is
reached. The manual boundary editor remains available for refining the inserted boundary.

### Impossible requests

Every edited page must remain at least 20 source pixels tall. If the requested page count
cannot fit within the source height under that rule, stop processing and show a clear error.
Do not return a different page count.

## Processing Flow

1. Validate that the uploaded file is an image. Do not check its byte size.
2. Load the image and run the selected detector.
3. Normalize detected split points.
4. If expected pages are non-zero and supported by the selected mode, enforce the exact count.
5. Re-crop page images only when enforcement changed the boundaries.
6. Store the enforced boundaries as the automatic result for the manual boundary editor.
7. Show the final exact page count in preview and keep manual editing available.

## Components

- `projects/book_splitter/js/imageProcessingUtils.js`: remove the effective byte limit and
  update validation tests.
- `projects/book_splitter/js/manualSplitEditor.js`: add exact page-count enforcement.
- `projects/book_splitter/js/app.js`: apply enforcement to gray detection results and recrop
  when boundaries change.
- `projects/book_splitter/index.html`: default to V1 and update the upload hint.
- `projects/book_splitter/README.md` and `CLAUDE.md`: document unlimited app-level upload,
  V1 default, and exact expected pages.

## Error Handling

- Non-image files are still rejected before decoding.
- Oversized or extreme images may fail at the browser decode/Canvas layer; that failure is
  reported without an app-imposed size cap.
- Impossible expected counts produce an error naming the requested count.
- Existing manual-edit dirty-state and export protection remain unchanged.

## Verification

- Unit-test that files larger than 20 MiB pass image validation.
- Unit-test explicit optional byte limits still work when supplied by callers.
- Unit-test page-count enforcement for increasing and decreasing counts.
- Unit-test the 20-pixel minimum page height and impossible counts.
- Confirm V1 is selected on initial page load.
- Process the reference image with V1 and expected counts of 18, 20, and 25; each run must
  display exactly that many pages.
- Apply one manual boundary edit after enforcement and confirm the manually adjusted result
  remains exact until the user changes boundaries.
- Run all Book Splitter unit tests and `npm run build`.
