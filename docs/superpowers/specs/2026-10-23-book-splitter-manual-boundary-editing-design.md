# Book Splitter Manual Boundary Editing

## Goal

After automatic detection, let the user see the chosen page boundaries in the preview and
fine-tune them with page-card controls before exporting. The final preview and exports must
use the manually adjusted boundaries.

## Current Problem

The app currently discards split coordinates after detection and stores only page data URLs.
The preview shows finished page crops with no indication of where the boundaries were chosen,
and there is no way to correct a boundary without running detection again.

## Chosen Interaction

Use page cards with shared boundaries and hybrid controls.

1. Add an "调整分割线" action to the preview section. Entering adjustment mode shows an
   orange top and bottom boundary line on each page card.
2. Each page card exposes the boundary at its bottom edge. This is the same boundary shown
   as the top edge of the next page. Editing it updates both adjacent page displays.
3. A boundary can be dragged vertically for fast positioning.
4. The active boundary also has `-10`, `-1`, `+1`, and `+10` source-pixel buttons plus a
   numeric Y-coordinate input for precise adjustment.
5. Dragging and button input update the line position immediately. Page images are not
   re-cropped until the user clicks "更新预览", avoiding expensive work during pointer
   movement.
6. Add "重置为自动结果" to restore all boundaries produced by detection.

## Data Model

The app retains these values for the active file:

- `currentImage`: the decoded source image.
- `detectedSplitPoints`: normalized boundaries returned by the selected detector.
- `manualSplitPoints`: the editable working copy.
- `processedPages`: preview/export image data URLs derived from `manualSplitPoints`.
- `boundaryEditMode`: whether boundary controls are visible.
- `previewDirty`: whether boundary edits have not yet been applied.

Boundaries are sorted source-image Y coordinates:

```text
[0, boundary1, boundary2, ..., imageHeight]
```

Adjacent pages share the coordinate at their common edge. The first page's top boundary and
the last page's bottom boundary are fixed.

## Initial Result Normalization

The gray detectors return split points directly. `ImageProcessor` is updated to return both
page data URLs and its split points so all detection modes support editing.

If initial separator-page filtering removes a segment, retained page ranges are normalized
into one contiguous editable boundary array:

- The source top remains `0` and the source bottom remains `imageHeight`.
- A removed separator gap between retained pages is divided at its midpoint.
- Normalization never removes retained page content.

## Editing Rules

- A boundary is clamped between its previous boundary plus 20 pixels and its next boundary
  minus 20 pixels.
- All coordinates are integers.
- Moving a boundary updates only that Y coordinate; other boundaries keep their positions.
- "更新预览" re-crops every page from the source image using the current split points and
  replaces the preview.
- Manual re-cropping does not run `filterSeparatorPages`; manual choices must not be silently
  deleted.
- "重置为自动结果" restores the normalized detection boundaries and regenerates the preview.
- Exports must use the most recently applied preview. If edits are pending, the export action
  asks the user to update the preview first.

## Components

- `projects/book_splitter/js/manualSplitEditor.js`: pure boundary clamping and normalization
  helpers with Node unit tests.
- `projects/book_splitter/js/app.js`: retain the source image and split points; render
  editable page cards; handle drag, step buttons, numeric input, reset, and preview refresh.
- `projects/book_splitter/js/imageProcessor.js`: return split points alongside generated
  pages.
- `projects/book_splitter/index.html`: adjustment controls and preview instructions.
- `projects/book_splitter/css/style.css`: boundary lines, drag handles, controls, dirty state,
  and responsive layout.
- `projects/book_splitter/CLAUDE.md`: document the editing workflow and data model.

## Preview Rendering

- Page images remain in the existing preview grid.
- Boundary lines are absolutely positioned over each page image, scaled from source pixels
  to the displayed thumbnail height.
- In edit mode, each page card gets a compact toolbar under its image. The toolbar edits that
  card's bottom boundary.
- The current boundary Y coordinate and page height are shown beside the controls.
- The preview section displays a clear unsaved-change indicator while `previewDirty` is true.
- Touch/pointer dragging uses pointer capture and does not scroll the page while dragging a
  handle.

## Error Handling

- Invalid numeric input is ignored and the previous coordinate remains displayed.
- A boundary cannot cross its neighbors or create a page shorter than 20 pixels.
- Re-cropping failure leaves the previous applied preview intact and reports which page
  failed.
- Replacing the uploaded file clears all detected, manual, and dirty state.
- Export is blocked only while unapplied edits exist.

## Verification

- Unit-test split-point normalization and clamping.
- On the 20-page reference image, V3 auto mode still produces 20 pages.
- Enter adjustment mode: 20 page cards show boundary lines.
- Move a middle boundary; both adjacent card lines update and page heights remain positive.
- Confirm drag, `±1`, `±10`, and numeric input produce identical split coordinates.
- Apply the preview: cropped page images match the edited coordinates.
- Export one PNG and verify it matches the applied preview.
- Reset: the original 20 boundaries and preview are restored.
- Confirm pending edits prevent stale export.
- Verify at least one non-gray detection mode can enter and apply manual editing.
- Run all Book Splitter unit tests and `npm run build`.
