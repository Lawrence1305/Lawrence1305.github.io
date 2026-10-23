# Book Splitter 20MB Image Support

## Goal

Allow the Book Splitter to load, analyze, split, preview, and export book screenshots up to
20 MiB (`20 * 1024 * 1024` bytes) without changing the existing output resolution or requiring
a backend service.

## Current Problem

The app has no explicit 10 MB upload check. Large images currently fail because processing
materializes the decoded image as multiple full-size RGBA buffers:

- every detector copies the full image into a Canvas and calls `getImageData`;
- the default split paths create another full-size Canvas before cropping;
- each page retains both a Canvas and a Base64 PNG string;
- preview and image loading use `FileReader.readAsDataURL`, adding another encoded copy.

Compressed file size therefore only loosely predicts memory use. A large or unusually tall
20 MB screenshot can exceed browser Canvas memory or dimension limits.

## Chosen Approach

Use a bounded-size analysis surface and crop directly from the decoded source image.

1. Validate selected or dropped files against the shared 20 MiB limit and image MIME type.
2. Load images through temporary object URLs and revoke URLs when they are no longer needed.
3. Build a proportional, bounded Canvas only for detection. Map detected Y coordinates back
   to the source image so page crops retain their original resolution.
4. Crop each page directly from the source image instead of first copying the entire image
   into a second Canvas.
5. Analyze a page for separator filtering, then release its Canvas before moving to the next
   page. Keep only the page data needed for preview/export.
6. Report actionable errors for unsupported files, files over 20 MiB, and browser decode or
   Canvas failures.

## Components

- `index.html`: display the 20 MB limit in the upload hint.
- `js/app.js`: shared file validation, object-URL lifecycle, low-memory processing flow, and
  direct source-image cropping.
- `js/graySeparatorDetector.js` and `js/graySeparatorDetectorV2.js`: bounded analysis Canvas
  and internal coordinate mapping, so the public result remains in source-image pixels.
- `js/imageProcessor.js`: the same bounded analysis strategy for non-gray detection modes.
- `js/imageAnalyzer.js`: use the shared low-memory image loading path and avoid retaining
  unnecessary full-resolution buffers.

## Data Flow

1. The user selects or drops a file.
2. The app validates MIME type and byte size, creates an object URL, and decodes the image.
3. The detector draws the image into an analysis Canvas whose dimensions are capped while
   preserving aspect ratio.
4. The detector maps split points from the analysis space back to source-image coordinates
   and returns the same coordinate format as before.
5. The app crops each source range into a page Canvas, analyzes it for separator filtering,
   and then releases the page Canvas.
6. Preview and export consume the resulting page representations as before.

## Error Handling

- Files above 20 MiB are rejected before decoding, with both the actual and permitted sizes
  shown.
- Non-image files continue to be rejected with a clear message.
- Image decode failures and Canvas read failures produce messages that identify the processing
  stage instead of a generic failure.
- Object URLs are revoked after the image has loaded and when a file is replaced.
- Existing processing controls are restored after any error.

## Verification

- Build and open the Book Splitter page in a browser.
- Upload a valid image near but below 20 MiB and confirm detection, preview, PNG export, and
  PDF export.
- Upload the same image above 20 MiB and confirm it is rejected with a clear size message.
- Exercise a tall multi-page screenshot and confirm split coordinates remain aligned with the
  original image after analysis scaling.
- Check V2 gray detection, V1 gray detection, and at least one non-gray detection mode.
- Confirm no uncaught console errors and that replacing a file does not leak old object URLs.
- Run `npm run build` from the repository root.
