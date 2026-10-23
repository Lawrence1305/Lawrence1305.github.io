# Book Splitter V3 Gray Separator Detector

## Goal

Add a new V3 gray-separator detector that retains V1's strengths while reducing false
separators caused by large blank areas inside pages. V1 and V2 remain available and
unchanged in behavior.

The supplied reference image is 1609 x 44387 pixels and should produce 32 pages. V1's
automatic result finds only 20 pages. When expected pages are set to 32, V1 still returns
31 pages because duplicate candidate objects can be selected for different expected slots
and then collapse during source-coordinate mapping. V1's candidate list also contains many
blank regions inside pages, so selection can latch onto internal whitespace when page heights
vary.

## Chosen Approach

V3 reuses V1's row analysis and gray-color validation, then improves candidate refinement
and page-sequence selection.

### Candidate refinement

1. Build V1-style row features and valid gray separator candidates.
2. For each candidate, inspect the surrounding contiguous low-variance band and recenter
   the candidate on that band.
3. Score candidates using gray color consistency, vertical thickness, full-width uniformity,
   and contrast with content immediately above and below.
4. Merge candidates that are close enough to represent the same separator, retaining the
   higher-quality representative.
5. Preserve weak candidates separately. They are used only when the requested page count
   requires more cuts than the high-confidence sequence provides.

### Page-sequence selection

Use dynamic programming to select a sequence of separator candidates instead of independently
choosing the nearest candidate to evenly spaced positions.

- When the user supplies an expected page count, return exactly that many pages while allowing
  page heights to vary within a bounded range.
- In automatic mode, evaluate plausible page counts and prefer the sequence with strong
  separator scores, stable recurring page height, and no overlapping cuts.
- Keep the image top and bottom as fixed boundaries.
- Reject sequences whose page heights are too short or whose separator confidence is too low.

If an expected count cannot be met with reliable candidates, split the largest current page
at the highest-quality weak candidate inside it. If no weak candidate exists, divide that
page evenly and realign the synthetic cut to the nearest low-activity row. This guarantees
the requested page count while keeping the final cut in whitespace whenever possible.

### Fallback

If automatic mode cannot produce a confident page sequence, V3 returns V1's result for the
same image and sensitivity. Expected-page mode never falls back to a result with the wrong
page count; it follows the weak-candidate and maximum-page completion rules above.

## Components

- `projects/book_splitter/js/graySeparatorDetectorV3.js`: new detector class, with the same
  `detect(img, expectedPages, options)` interface as V1 and V2.
- `projects/book_splitter/index.html`: load V3 and add a `grayV3` detection option.
- `projects/book_splitter/js/app.js`: route `grayV3` through the existing gray-detector
  processing flow.
- `projects/book_splitter/CLAUDE.md`: document V3 and its fallback behavior.

## Data Flow

1. The app loads the selected image through the existing low-memory image path.
2. V3 creates the same bounded analysis surface used by V1 and V2.
3. Row analysis and gray validation produce candidate separator bands in analysis coordinates.
4. Candidate refinement recenters and deduplicates bands.
5. Dynamic programming selects a page sequence.
6. V3 maps the selected boundaries back to source-image coordinates and returns them.
7. The existing app flow crops the original image and filters separator pages.

## Error Handling

- Invalid dimensions, empty candidate sets, and failed analysis fall back to V1.
- A confidence failure does not throw unless V1 also fails.
- Existing file-size, image-loading, Canvas, and crop errors remain handled by the app.
- V1 and V2 detection options continue to work as before.

## Verification

- Add unit tests for candidate deduplication and page-sequence selection using deterministic
  synthetic candidates.
- Run the new tests with the existing Book Splitter utility tests.
- On the supplied image, V3 automatic mode should produce 32 pages.
- On the supplied image with expected pages set to 32, V3 must produce exactly 32 pages.
- Check sensitivity values 20, 50, and 80 for stable page counts on the supplied image.
- Verify V1 and V2 still run without errors.
- Run `npm run build`.
