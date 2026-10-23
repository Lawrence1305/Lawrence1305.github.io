# Book Splitter Manual Boundary Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show editable page boundaries after detection and let the user drag or precisely adjust them before export.

**Architecture:** Preserve the decoded source image and detector split points. Page previews become live windows over the source image in edit mode, so boundary movement updates both adjacent cards without repeatedly cropping the full document. Applying edits re-crops every page from the current split points for export.

**Tech Stack:** Browser JavaScript, Canvas API, Pointer Events, Node built-in test runner, Playwright browser verification, Astro build.

---

### Task 1: Add Pure Boundary Editing Helpers

**Files:**
- Create: `projects/book_splitter/js/manualSplitEditor.js`
- Create: `tests/book_splitter/manualSplitEditor.test.js`

- [ ] **Step 1: Write failing tests**

```javascript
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
  const result = clampBoundary([0, 100, 300], 1, 90, 20);
  assert.deepEqual(result.points, [0, 120, 300]);
  assert.equal(result.value, 120);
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
```

- [ ] **Step 2: Run tests and confirm failure**

Run:

```powershell
node --test tests/book_splitter/manualSplitEditor.test.js
```

Expected: module-not-found failure.

- [ ] **Step 3: Implement the helper module**

```javascript
(function (root, factory) {
  const api = factory();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (root && typeof root === 'object') {
    root.BookSplitterManual = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function clampBoundary(points, index, value, minPageHeight = 20) {
    if (index <= 0 || index >= points.length - 1) {
      throw new Error('只能调整内部分割线');
    }

    const lower = points[index - 1] + minPageHeight;
    const upper = points[index + 1] - minPageHeight;
    if (lower > upper) {
      throw new Error('相邻分割线间距不足');
    }

    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return { points: [...points], value: points[index] };
    }

    const applied = Math.max(
      lower,
      Math.min(upper, Math.round(numericValue))
    );
    const next = [...points];
    next[index] = applied;
    return { points: next, value: applied };
  }

  function normalizeSplitPoints(points, imageHeight) {
    const interior = [...new Set(
      points
        .map((point) => Math.round(Number(point)))
        .filter(
          (point) =>
            Number.isFinite(point) &&
            point > 0 &&
            point < imageHeight
        )
    )].sort((a, b) => a - b);

    return [0, ...interior, imageHeight];
  }

  function normalizeFromPages(pages, imageHeight, minPageHeight = 20) {
    if (!pages || pages.length === 0) return [0, imageHeight];

    const sorted = [...pages].sort((a, b) => a.startY - b.startY);
    const points = [0];

    for (let index = 1; index < sorted.length; index++) {
      const previous = sorted[index - 1];
      const current = sorted[index];
      const middle = Math.round(
        (previous.endY + current.startY) / 2
      );
      const clamped = Math.max(
        points[points.length - 1] + minPageHeight,
        Math.min(current.endY - minPageHeight, middle)
      );
      points.push(clamped);
    }

    points.push(imageHeight);
    return normalizeSplitPoints(points, imageHeight);
  }

  function pixelDelta(deltaDisplay, displayWidth, sourceWidth) {
    if (displayWidth <= 0) return 0;
    return Math.round((deltaDisplay * sourceWidth) / displayWidth);
  }

  return {
    clampBoundary,
    normalizeSplitPoints,
    normalizeFromPages,
    pixelDelta
  };
});
```

- [ ] **Step 4: Run tests**

Run:

```powershell
node --test tests/book_splitter/manualSplitEditor.test.js
```

Expected: five tests pass.

- [ ] **Step 5: Load the helper before the app**

In `projects/book_splitter/index.html`, add:

```html
<script src="js/manualSplitEditor.js"></script>
```

Place it after `imageProcessingUtils.js` and before `app.js`.

- [ ] **Step 6: Commit**

```powershell
git add -- projects/book_splitter/js/manualSplitEditor.js projects/book_splitter/index.html tests/book_splitter/manualSplitEditor.test.js
git commit -m "feat: add manual split boundary helpers"
```

### Task 2: Retain Detection Results and Source Image

**Files:**
- Modify: `projects/book_splitter/js/imageProcessor.js`
- Modify: `projects/book_splitter/js/app.js`
- Modify: `projects/book_splitter/index.html`

- [ ] **Step 1: Make ImageProcessor accept a decoded source image**

Replace `process(file, ...)` with:

```javascript
async process(image, sensitivity, progressCallback, detectionMode = 'auto') {
  progressCallback(25, '创建分析视图...');
  const analysis = BookSplitterUtils.createAnalysisSurface(image);
  const splitPointsInAnalysis = this.detectSplitPoints(
    analysis.data,
    analysis.width,
    analysis.height,
    sensitivity,
    detectionMode
  );
  const splitPoints = BookSplitterUtils.mapSplitPoints(
    splitPointsInAnalysis,
    image.height,
    analysis.height
  );

  analysis.canvas.width = 0;
  analysis.canvas.height = 0;

  progressCallback(60, '裁剪页面...');
  const pages = this.splitImage(image, splitPoints);
  progressCallback(100, '完成');
  return { pages, splitPoints };
}
```

- [ ] **Step 2: Add source/preview state to the app constructor**

```javascript
this.currentImage = null;
this.detectedSplitPoints = [];
this.manualSplitPoints = [];
this.boundaryEditMode = false;
this.previewDirty = false;
this.previewResizeObserver = null;
```

- [ ] **Step 3: Clear editing state when a new file is selected**

At the beginning of `handleFile()`, after validation:

```javascript
this.currentImage = null;
this.detectedSplitPoints = [];
this.manualSplitPoints = [];
this.boundaryEditMode = false;
this.previewDirty = false;
```

- [ ] **Step 4: Load the source image once per processing run**

In `processImage()`, before detection branches:

```javascript
this.updateProgress(10, '加载图片...');
const sourceImage = await this.loadImage(this.currentFile);
this.currentImage = sourceImage;
```

Use `sourceImage` for both gray branches. For non-gray modes:

```javascript
const result = await processor.process(
  sourceImage,
  sensitivity,
  (progress, message) => {
    this.updateProgress(progress, message);
  },
  detectionMode
);
pages = result.pages;
const splitPoints = result.splitPoints;
```

- [ ] **Step 5: Add reusable page cropping**

```javascript
buildPageRecords(image, splitPoints, analyze = false) {
  const records = [];

  for (let index = 0; index < splitPoints.length - 1; index++) {
    const startY = splitPoints[index];
    const endY = splitPoints[index + 1];
    const height = endY - startY;
    if (height <= 0) continue;

    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = height;
    const context = canvas.getContext('2d', {
      willReadFrequently: analyze
    });

    if (!context) {
      throw new Error(`无法创建页面 ${index + 1} 的 Canvas`);
    }

    try {
      context.drawImage(
        image,
        0,
        startY,
        image.width,
        height,
        0,
        0,
        image.width,
        height
      );

      records.push({
        dataURL: canvas.toDataURL('image/png'),
        analysis: analyze
          ? this.analyzePageContent(canvas)
          : null,
        startY,
        endY,
        height,
        index
      });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  return records;
}
```

- [ ] **Step 6: Return split points from the gray processing helper**

At the end of `processWithGrayDetector()`, the existing `allPages` and `filteredPages`
values are in scope. Normalize the retained pages and re-crop only when filtering
changed the page count:

```javascript
const retained =
  filteredPages.length > 0 ? filteredPages : allPages;

if (retained.length === allPages.length) {
  return {
    pages: retained.map((page) => page.dataURL),
    splitPoints: BookSplitterManual.normalizeSplitPoints(
      splitPoints,
      img.height
    )
  };
}

const normalizedPoints = BookSplitterManual.normalizeFromPages(
  retained,
  img.height
);
const recropped = this.buildPageRecords(
  img,
  normalizedPoints,
  false
);

return {
  pages: recropped.map((page) => page.dataURL),
  splitPoints: normalizedPoints
};
```

- [ ] **Step 7: Store a completed processing result**

After either branch:

```javascript
this.currentImage = sourceImage;
this.detectedSplitPoints = BookSplitterManual.normalizeSplitPoints(
  resultSplitPoints,
  sourceImage.height
);
this.manualSplitPoints = [...this.detectedSplitPoints];
this.previewDirty = false;
this.displayPreview(resultPages, this.manualSplitPoints);
```

- [ ] **Step 8: Verify both result shapes compile**

Run:

```powershell
node --check projects/book_splitter/js/imageProcessor.js
node --check projects/book_splitter/js/app.js
rg -n "return \{ pages, splitPoints \}|process\(sourceImage" projects/book_splitter/js/imageProcessor.js projects/book_splitter/js/app.js
```

Expected: syntax checks pass and both expressions appear.

- [ ] **Step 9: Commit**

```powershell
git add -- projects/book_splitter/js/imageProcessor.js projects/book_splitter/js/app.js projects/book_splitter/index.html
git commit -m "refactor: retain split points for preview editing"
```

### Task 3: Add Editor UI and Page-Card Geometry

**Files:**
- Modify: `projects/book_splitter/index.html`
- Modify: `projects/book_splitter/css/style.css`
- Modify: `projects/book_splitter/js/app.js`

- [ ] **Step 1: Add preview editor controls**

Replace the preview heading with:

```html
<div class="preview-header">
    <h3>预览结果 (<span id="pageCount">0</span> 个页面)</h3>
    <button class="btn btn-primary" id="editBoundariesBtn">✂️ 调整分割线</button>
</div>

<div class="boundary-editor-toolbar" id="boundaryEditorToolbar" style="display:none;">
    <div>
        <strong>调整模式</strong>
        <p class="hint">拖动每页底部橙色手柄，或使用按钮和坐标输入精确调整。</p>
    </div>
    <div class="boundary-editor-actions">
        <span class="boundary-dirty-indicator" id="boundaryDirtyIndicator">尚未修改</span>
        <button class="btn btn-secondary" id="resetBoundariesBtn">重置为自动结果</button>
        <button class="btn btn-primary" id="applyBoundariesBtn">更新预览</button>
        <button class="btn btn-secondary" id="finishBoundariesBtn">完成调整</button>
    </div>
</div>
```

- [ ] **Step 2: Add editor state styles**

```css
.preview-header,
.boundary-editor-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
}

.boundary-editor-toolbar {
    margin-bottom: 18px;
    padding: 14px 16px;
    border: 1px solid #bfdbfe;
    border-radius: 10px;
    background: #eff6ff;
}

.boundary-dirty-indicator {
    color: #64748b;
    font-size: 0.9rem;
}

.boundary-dirty-indicator.is-dirty {
    color: #c2410c;
    font-weight: 700;
}

.preview-item.is-editable {
    border-color: #f97316;
}

.boundary-window {
    position: relative;
    overflow: hidden;
    background: #e2e8f0;
    touch-action: none;
}

.boundary-source-image {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    max-width: none;
    pointer-events: none;
}

.boundary-line {
    position: absolute;
    left: 0;
    right: 0;
    height: 0;
    border-top: 3px solid #f97316;
    pointer-events: none;
    z-index: 2;
}

.boundary-line.top {
    top: 0;
}

.boundary-line.bottom {
    bottom: 0;
}

.boundary-drag-handle {
    position: absolute;
    left: 50%;
    bottom: -13px;
    transform: translateX(-50%);
    width: 44px;
    height: 24px;
    border-radius: 12px;
    border: 0;
    background: #f97316;
    color: white;
    cursor: ns-resize;
    touch-action: none;
    z-index: 3;
}

.boundary-controls {
    padding: 10px;
    background: #fff7ed;
    border-top: 1px solid #fed7aa;
    font-size: 0.82rem;
}

.boundary-step-row {
    display: flex;
    gap: 4px;
    margin-top: 7px;
}

.boundary-step-row button {
    flex: 1;
    border: 1px solid #fdba74;
    border-radius: 5px;
    background: white;
    color: #9a3412;
    padding: 5px 2px;
    cursor: pointer;
}

.boundary-coordinate-input {
    width: 82px;
    padding: 4px 6px;
    border: 1px solid #fdba74;
    border-radius: 5px;
}
```

- [ ] **Step 3: Register new preview controls**

In `initElements()`:

```javascript
this.editBoundariesBtn = document.getElementById('editBoundariesBtn');
this.boundaryEditorToolbar = document.getElementById('boundaryEditorToolbar');
this.boundaryDirtyIndicator = document.getElementById('boundaryDirtyIndicator');
this.resetBoundariesBtn = document.getElementById('resetBoundariesBtn');
this.applyBoundariesBtn = document.getElementById('applyBoundariesBtn');
this.finishBoundariesBtn = document.getElementById('finishBoundariesBtn');
```

In `bindEvents()`:

```javascript
this.editBoundariesBtn.addEventListener('click', () => this.enterBoundaryEditMode());
this.resetBoundariesBtn.addEventListener('click', () => this.resetBoundaryEdits());
this.applyBoundariesBtn.addEventListener('click', () => this.applyBoundaryEdits());
this.finishBoundariesBtn.addEventListener('click', () => this.finishBoundaryEdits());
window.addEventListener('resize', () => {
  if (this.boundaryEditMode) this.updateBoundaryGeometry();
});
```

- [ ] **Step 4: Store split points in displayPreview**

```javascript
displayPreview(pages, splitPoints = this.manualSplitPoints) {
  this.processedPages = pages;
  this.manualSplitPoints = BookSplitterManual.normalizeSplitPoints(
    splitPoints,
    this.currentImage.height
  );
  this.previewDirty = false;
  this.updateBoundaryDirtyState();
  this.renderNormalPreview();
  this.previewSection.style.display = 'block';
}
```

Move the existing grid-population loop into `renderNormalPreview()`.

```javascript
renderNormalPreview() {
  this.previewGrid.innerHTML = '';
  this.pageCount.textContent = this.processedPages.length;

  this.processedPages.forEach((pageDataURL, index) => {
    const item = document.createElement('div');
    item.className = 'preview-item';

    const image = document.createElement('img');
    image.src = pageDataURL;
    image.alt = `页面 ${index + 1}`;

    const label = document.createElement('p');
    label.textContent = `页面 ${index + 1}`;

    item.appendChild(image);
    item.appendChild(label);
    this.previewGrid.appendChild(item);
  });
}
```

- [ ] **Step 5: Render source-image page windows in edit mode**

```javascript
renderEditablePreview() {
  this.previewGrid.innerHTML = '';
  this.pageCount.textContent = this.manualSplitPoints.length - 1;

  for (
    let index = 0;
    index < this.manualSplitPoints.length - 1;
    index++
  ) {
    const item = document.createElement('div');
    item.className = 'preview-item is-editable';
    item.dataset.pageIndex = String(index);

    const windowElement = document.createElement('div');
    windowElement.className = 'boundary-window';

    const image = document.createElement('img');
    image.className = 'boundary-source-image';
    image.src = this.previewObjectUrl;
    image.alt = `页面 ${index + 1}`;
    windowElement.appendChild(image);

    const topLine = document.createElement('div');
    topLine.className = 'boundary-line top';
    windowElement.appendChild(topLine);

    const bottomLine = document.createElement('div');
    bottomLine.className = 'boundary-line bottom';
    windowElement.appendChild(bottomLine);

    if (index < this.manualSplitPoints.length - 2) {
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'boundary-drag-handle';
      handle.textContent = '↕';
      handle.dataset.boundaryIndex = String(index + 1);
      handle.addEventListener('pointerdown', (event) =>
        this.startBoundaryDrag(event, index + 1)
      );
      windowElement.appendChild(handle);
    }

    item.appendChild(windowElement);

    if (index < this.manualSplitPoints.length - 2) {
      item.appendChild(this.createBoundaryControls(index + 1));
    }

    const label = document.createElement('p');
    label.className = 'boundary-page-label';
    label.textContent = `页面 ${index + 1}`;
    item.appendChild(label);
    this.previewGrid.appendChild(item);
  }

  requestAnimationFrame(() => this.updateBoundaryGeometry());
}
```

- [ ] **Step 6: Create controls and geometry**

```javascript
createBoundaryControls(boundaryIndex) {
  const controls = document.createElement('div');
  controls.className = 'boundary-controls';

  const summary = document.createElement('div');
  summary.dataset.boundarySummary = String(boundaryIndex);
  controls.appendChild(summary);

  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'boundary-coordinate-input';
  input.dataset.boundaryInput = String(boundaryIndex);
  input.addEventListener('change', () => {
    this.setBoundaryValue(boundaryIndex, input.value);
  });
  controls.appendChild(input);

  const row = document.createElement('div');
  row.className = 'boundary-step-row';

  for (const delta of [-10, -1, 1, 10]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = delta > 0 ? `+${delta}` : `${delta}`;
    button.addEventListener('click', () => {
      const current = this.manualSplitPoints[boundaryIndex];
      this.setBoundaryValue(boundaryIndex, current + delta);
    });
    row.appendChild(button);
  }

  controls.appendChild(row);
  return controls;
}

updateBoundaryGeometry() {
  if (!this.boundaryEditMode || !this.currentImage) return;
  const cards = this.previewGrid.querySelectorAll('[data-page-index]');

  cards.forEach((card, index) => {
    const windowElement = card.querySelector('.boundary-window');
    const sourceImage = card.querySelector('.boundary-source-image');
    const scale = windowElement.clientWidth / this.currentImage.width;
    const startY = this.manualSplitPoints[index];
    const endY = this.manualSplitPoints[index + 1];
    const height = endY - startY;

    windowElement.style.height = `${height * scale}px`;
    sourceImage.style.top = `${-startY * scale}px`;

    const summary = card.querySelector(
      `[data-boundary-summary="${index + 1}"]`
    );
    const input = card.querySelector(
      `[data-boundary-input="${index + 1}"]`
    );
    if (summary) {
      summary.textContent =
        `边界 y=${endY}px · 本页 ${height}px`;
    }
    if (input) input.value = String(endY);
  });
}

- [ ] **Step 7: Implement drag, input, dirty state, reset, apply**

```javascript
startBoundaryDrag(event, boundaryIndex) {
  event.preventDefault();
  const windowElement = event.currentTarget.closest('.boundary-window');
  const startClientY = event.clientY;
  const startValue = this.manualSplitPoints[boundaryIndex];
  event.currentTarget.setPointerCapture(event.pointerId);

  const move = (moveEvent) => {
    const delta = BookSplitterManual.pixelDelta(
      moveEvent.clientY - startClientY,
      windowElement.clientWidth,
      this.currentImage.width
    );
    this.setBoundaryValue(boundaryIndex, startValue + delta);
  };

  const finish = () => {
    event.currentTarget.removeEventListener('pointermove', move);
    event.currentTarget.removeEventListener('pointerup', finish);
    event.currentTarget.removeEventListener('pointercancel', finish);
  };

  event.currentTarget.addEventListener('pointermove', move);
  event.currentTarget.addEventListener('pointerup', finish);
  event.currentTarget.addEventListener('pointercancel', finish);
}

setBoundaryValue(boundaryIndex, value) {
  try {
    const result = BookSplitterManual.clampBoundary(
      this.manualSplitPoints,
      boundaryIndex,
      value,
      20
    );
    this.manualSplitPoints = result.points;
    this.previewDirty =
      this.manualSplitPoints.some(
        (point, index) => point !== this.detectedSplitPoints[index]
      );
    this.updateBoundaryDirtyState();
    this.updateBoundaryGeometry();
  } catch (error) {
    this.addDebugLog(error.message, null, 'warning');
  }
}

updateBoundaryDirtyState() {
  this.boundaryDirtyIndicator.textContent = this.previewDirty
    ? '有尚未应用的调整'
    : '当前预览已应用';
  this.boundaryDirtyIndicator.classList.toggle(
    'is-dirty',
    this.previewDirty
  );
  this.exportPdfBtn.disabled = this.previewDirty;
  this.exportImagesBtn.disabled = this.previewDirty;
}

async enterBoundaryEditMode() {
  if (!this.currentImage || this.manualSplitPoints.length < 2) return;
  this.boundaryEditMode = true;
  this.boundaryEditorToolbar.style.display = 'block';
  this.editBoundariesBtn.textContent = '编辑中';
  this.renderEditablePreview();
  this.updateBoundaryDirtyState();
}

async applyBoundaryEdits() {
  try {
    const records = this.buildPageRecords(
      this.currentImage,
      this.manualSplitPoints,
      false
    );
    this.processedPages = records.map((page) => page.dataURL);
    this.previewDirty = false;
    this.updateBoundaryDirtyState();
    this.updateProgress(100, `预览已更新，共 ${records.length} 页`);
  } catch (error) {
    alert(`更新预览失败: ${error.message}`);
    this.addDebugLog(
      `更新预览失败: ${error.message}`,
      null,
      'error'
    );
  }
}

async resetBoundaryEdits() {
  this.manualSplitPoints = [...this.detectedSplitPoints];
  await this.applyBoundaryEdits();
  this.renderEditablePreview();
}

async finishBoundaryEdits() {
  if (this.previewDirty) await this.applyBoundaryEdits();
  this.boundaryEditMode = false;
  this.boundaryEditorToolbar.style.display = 'none';
  this.editBoundariesBtn.textContent = '✂️ 调整分割线';
  this.renderNormalPreview();
}
```

- [ ] **Step 8: Check syntax and inspect references**

Run:

```powershell
node --check projects/book_splitter/js/app.js
rg -n "enterBoundaryEditMode|applyBoundaryEdits|setBoundaryValue|updateBoundaryGeometry" projects/book_splitter/js/app.js
```

Expected: syntax passes and all four methods appear.

- [ ] **Step 9: Commit**

```powershell
git add -- projects/book_splitter/index.html projects/book_splitter/css/style.css projects/book_splitter/js/app.js
git commit -m "feat: add editable page boundary preview"
```

### Task 4: Protect Export and Verify the Workflow

**Files:**
- Modify: `projects/book_splitter/js/app.js`
- Modify: `projects/book_splitter/CLAUDE.md`

- [ ] **Step 1: Guard exports against stale previews**

At the start of `exportPDF()` and `exportImages()`:

```javascript
if (this.previewDirty) {
  alert('请先点击“更新预览”，再导出文件。');
  return;
}
```

- [ ] **Step 2: Document manual editing**

Add to `CLAUDE.md`:

```markdown
## Manual boundary editing

Detection results retain the source image and split points. Preview edit mode renders
page windows over the source image with shared boundaries. Dragging or using the
`±1`/`±10` controls updates split coordinates; "更新预览" re-crops all pages from the
manual split points without running separator-page filtering again. Pending edits
block export until applied.
```

- [ ] **Step 3: Run unit tests**

Run:

```powershell
node --test tests/book_splitter/grayDetectorV3Core.test.js tests/book_splitter/imageProcessingUtils.test.js tests/book_splitter/manualSplitEditor.test.js
```

Expected: all tests pass.

- [ ] **Step 4: Run browser acceptance tests**

Start a local static server and open Book Splitter with
`E:\Browser_Download\2026-10-23_134220.png`.

1. Process with V3 auto mode and confirm 20 pages.
2. Click "调整分割线" and confirm 20 editable cards with orange boundary lines.
3. Edit the boundary after page 10 with `+1` and `-1`; confirm values change by one.
4. Edit the same boundary with `+10` and drag the handle; confirm both adjacent cards
   update and the coordinate stays clamped.
5. Confirm the dirty indicator appears and export buttons are disabled.
6. Click "更新预览"; confirm the indicator clears, export buttons enable, and page heights
   match the edited coordinates.
7. Click "重置为自动结果"; confirm the original 20 boundaries return.
8. Switch to a non-gray detection mode, process, and confirm editing mode still works.

- [ ] **Step 5: Run the site build**

Run:

```powershell
npm run build
```

Expected: Astro build completes successfully.

- [ ] **Step 6: Commit**

```powershell
git add -- projects/book_splitter/js/app.js projects/book_splitter/CLAUDE.md
git commit -m "docs: document manual boundary editing"
```

## Self-Review

- Spec coverage: shared page-card boundaries, hybrid controls, source-image windows,
  reset, dirty-state export protection, all detection modes, and testing are covered.
- Placeholder scan: every code-changing step contains concrete implementation or commands.
- Type consistency: split points remain source Y arrays; `clampBoundary`,
  `normalizeSplitPoints`, `normalizeFromPages`, and `pixelDelta` are defined in Task 1 and
  reused consistently.
