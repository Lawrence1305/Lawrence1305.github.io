# Book Splitter Unlimited Upload, V1 Default, and Exact Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the app's byte-size upload barrier, default to V1, and make non-zero expected page counts exact.

**Architecture:** Image validation becomes unlimited by default but still supports an optional caller-provided cap. A pure split-point helper adjusts detector output to the requested page count by splitting the tallest page or merging the smallest adjacent pair. The app applies this helper only to modes that expose expected pages, then re-crops when boundaries change.

**Tech Stack:** Browser JavaScript, Canvas API, Node built-in test runner, Playwright browser verification, Astro build.

---

### Task 1: Remove the Default Upload Size Limit

**Files:**
- Modify: `projects/book_splitter/js/imageProcessingUtils.js`
- Modify: `tests/book_splitter/imageProcessingUtils.test.js`
- Modify: `projects/book_splitter/index.html`

- [ ] **Step 1: Rewrite validation tests**

Replace the two existing file-size tests with:

```javascript
test('does not reject a large image by default', () => {
  const result = validateImageFile({
    type: 'image/png',
    size: 200 * 1024 * 1024
  });

  assert.equal(result.valid, true);
  assert.equal(result.code, 'ok');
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
```

- [ ] **Step 2: Run tests and confirm they fail**

Run:

```powershell
node --test tests/book_splitter/imageProcessingUtils.test.js
```

Expected: the large-image test fails because the default limit is still 20 MiB.

- [ ] **Step 3: Change the default limit to unlimited**

```javascript
const MAX_FILE_SIZE_BYTES = Number.POSITIVE_INFINITY;
```

Change the size check to:

```javascript
if (Number.isFinite(maxBytes) && file.size > maxBytes) {
  return {
    valid: false,
    code: 'file-too-large',
    message:
      `图片大小为 ${formatFileSize(file.size)}，` +
      `超过 ${formatFileSize(maxBytes)} 限制。`
  };
}
```

- [ ] **Step 4: Update the upload hint**

```html
<p class="hint">支持 PNG、JPG、JPEG；文件大小不限，能否处理取决于浏览器可用内存</p>
```

- [ ] **Step 5: Run tests**

Run:

```powershell
node --test tests/book_splitter/imageProcessingUtils.test.js
```

Expected: all image utility tests pass.

- [ ] **Step 6: Commit**

```powershell
git add -- projects/book_splitter/js/imageProcessingUtils.js projects/book_splitter/index.html tests/book_splitter/imageProcessingUtils.test.js
git commit -m "feat: remove default image upload size limit"
```

### Task 2: Add Exact Page-Count Enforcement

**Files:**
- Modify: `projects/book_splitter/js/manualSplitEditor.js`
- Modify: `tests/book_splitter/manualSplitEditor.test.js`

- [ ] **Step 1: Add failing enforcement tests**

Add:

```javascript
test('adds boundaries until the expected page count is reached', () => {
  const points = enforcePageCount([0, 1000], 1000, 5, 20);

  assert.equal(points.length, 6);
  assert.ok(
    points.slice(1).every((point, index) => point - points[index] >= 20)
  );
});

test('removes boundaries until the expected page count is reached', () => {
  const points = enforcePageCount(
    [0, 100, 200, 350, 500, 700, 1000],
    1000,
    3,
    20
  );

  assert.equal(points.length, 4);
});

test('rejects a page count that cannot satisfy the minimum height', () => {
  assert.throws(
    () => enforcePageCount([0, 1000], 1000, 51, 20),
    /期望页数 51/
  );
});

test('leaves automatic mode unchanged', () => {
  assert.deepEqual(
    enforcePageCount([0, 200, 500, 1000], 1000, 0, 20),
    [0, 200, 500, 1000]
  );
});
```

Update the import:

```javascript
const {
  clampBoundary,
  enforcePageCount,
  normalizeSplitPoints,
  normalizeFromPages,
  pixelDelta
} = globalThis.BookSplitterManual;
```

- [ ] **Step 2: Run tests and confirm failure**

Run:

```powershell
node --test tests/book_splitter/manualSplitEditor.test.js
```

Expected: `enforcePageCount is not a function`.

- [ ] **Step 3: Implement the helper**

```javascript
function enforcePageCount(
  points,
  imageHeight,
  expectedPages,
  minPageHeight = 20
) {
  const normalized = normalizeSplitPoints(points, imageHeight);
  if (!Number.isInteger(expectedPages) || expectedPages <= 0) {
    return normalized;
  }

  const maximumPages = Math.floor(imageHeight / minPageHeight);
  if (expectedPages > maximumPages) {
    throw new Error(
      `期望页数 ${expectedPages} 无法满足：` +
      `当前图片最多可分割为 ${maximumPages} 页`
    );
  }

  const result = [...normalized];

  while (result.length - 1 > expectedPages) {
    let removeIndex = -1;
    let smallestCombinedHeight = Infinity;

    for (let index = 1; index < result.length - 1; index++) {
      const combinedHeight =
        result[index + 1] - result[index - 1];
      if (combinedHeight < smallestCombinedHeight) {
        smallestCombinedHeight = combinedHeight;
        removeIndex = index;
      }
    }

    if (removeIndex < 0) {
      throw new Error('无法减少到期望页数');
    }
    result.splice(removeIndex, 1);
  }

  while (result.length - 1 < expectedPages) {
    let splitIndex = -1;
    let tallestPage = -1;

    for (let index = 0; index < result.length - 1; index++) {
      const height = result[index + 1] - result[index];
      if (height > tallestPage) {
        tallestPage = height;
        splitIndex = index;
      }
    }

    if (splitIndex < 0 || tallestPage < minPageHeight * 2) {
      throw new Error('无法增加到期望页数');
    }

    const middle = Math.round(
      (result[splitIndex] + result[splitIndex + 1]) / 2
    );
    result.splice(splitIndex + 1, 0, middle);
  }

  return result;
}
```

Export it:

```javascript
return {
  clampBoundary,
  enforcePageCount,
  normalizeSplitPoints,
  normalizeFromPages,
  pixelDelta
};
```

- [ ] **Step 4: Run tests**

Run:

```powershell
node --test tests/book_splitter/manualSplitEditor.test.js
```

Expected: all split-editor tests pass.

- [ ] **Step 5: Commit**

```powershell
git add -- projects/book_splitter/js/manualSplitEditor.js tests/book_splitter/manualSplitEditor.test.js
git commit -m "feat: enforce exact expected page counts"
```

### Task 3: Default to V1 and Apply Enforcement

**Files:**
- Modify: `projects/book_splitter/index.html`
- Modify: `projects/book_splitter/js/app.js`

- [ ] **Step 1: Reorder and select V1**

```html
<select id="detectionMode">
    <option value="gray" selected>灰色分隔线检测 V1 (默认)</option>
    <option value="grayV2">灰色分隔线检测 V2</option>
    <option value="grayV3">灰色分隔线检测 V3 (改进)</option>
    <option value="auto">自动亮度检测</option>
    <option value="gradient">梯度变化检测</option>
    <option value="edge">边缘检测</option>
    <option value="projection">投影检测</option>
    <option value="color">颜色变化检测</option>
    <option value="hybrid">混合检测</option>
</select>
```

Update the expected-pages hint:

```html
<span class="hint">💡 填写后最终页数会严格按此值校准；0 表示自动检测</span>
```

- [ ] **Step 2: Apply exact-count enforcement after detection**

Replace the current final normalization block in `processImage()` with:

```javascript
const supportsExpectedPages =
  detectionMode === 'gray' ||
  detectionMode === 'grayV2' ||
  detectionMode === 'grayV3';
const normalizedSplitPoints =
  BookSplitterManual.normalizeSplitPoints(
    splitPoints,
    sourceImage.height
  );
const enforcedSplitPoints =
  supportsExpectedPages && expectedPages > 0
    ? BookSplitterManual.enforcePageCount(
        normalizedSplitPoints,
        sourceImage.height,
        expectedPages,
        20
      )
    : normalizedSplitPoints;
const boundariesChanged =
  enforcedSplitPoints.length !== normalizedSplitPoints.length ||
  enforcedSplitPoints.some(
    (point, index) => point !== normalizedSplitPoints[index]
  );

if (boundariesChanged) {
  pages = this.buildPageRecords(
    sourceImage,
    enforcedSplitPoints,
    false
  ).map((page) => page.dataURL);
}

this.detectedSplitPoints = enforcedSplitPoints;
this.manualSplitPoints = [...enforcedSplitPoints];
this.previewDirty = false;
this.displayPreview(pages, this.manualSplitPoints);
```

- [ ] **Step 3: Check syntax and references**

Run:

```powershell
node --check projects/book_splitter/js/app.js
rg -n "enforcePageCount|supportsExpectedPages|value=\"gray\" selected" projects/book_splitter/js/app.js projects/book_splitter/index.html
```

Expected: syntax passes and both enforcement and default selection appear.

- [ ] **Step 4: Commit**

```powershell
git add -- projects/book_splitter/index.html projects/book_splitter/js/app.js
git commit -m "feat: default to V1 and enforce expected pages"
```

### Task 4: Document and Verify

**Files:**
- Modify: `projects/book_splitter/README.md`
- Modify: `projects/book_splitter/CLAUDE.md`

- [ ] **Step 1: Update documentation**

In `README.md`, replace the 20 MB limitation with:

```markdown
## 图片大小

- 程序不限制文件大小，实际处理能力取决于浏览器可用内存
- 设置期望页数后，最终输出会严格校准为该页数
- 默认检测模式为灰色分隔线检测 V1
```

In `CLAUDE.md`, add:

```markdown
## Unlimited uploads and exact page counts

Image validation has no default byte limit; callers may still pass an explicit finite limit.
Gray modes V1/V2/V3 enforce a non-zero expected page count after detection. Counts are
reduced by merging the smallest adjacent page pair, or increased by splitting the tallest
page at its midpoint. Impossible counts below the 20-pixel page-height constraint throw an
error. V1 is the default selector option.
```

- [ ] **Step 2: Run unit tests**

Run:

```powershell
node --test tests/book_splitter/grayDetectorV3Core.test.js tests/book_splitter/imageProcessingUtils.test.js tests/book_splitter/manualSplitEditor.test.js
```

Expected: all tests pass.

- [ ] **Step 3: Verify UI defaults and exact counts**

Open Book Splitter with `E:\Browser_Download\2026-10-23_134220.png`.

1. Before selection, confirm the mode is `灰色分隔线检测 V1 (默认)`.
2. Process with expected pages `18`; preview and page count must be 18.
3. Process with expected pages `20`; preview and page count must be 20.
4. Process with expected pages `25`; preview and page count must be 25.
5. Enter manual boundary editing after one exact-count run and confirm page count remains exact.
6. Enter `0` and confirm automatic mode still uses the detector's count.

- [ ] **Step 4: Verify unlimited validation**

Run:

```powershell
node --test tests/book_splitter/imageProcessingUtils.test.js
```

Expected: a synthetic 200 MiB image passes validation; explicit finite caps still reject.

- [ ] **Step 5: Run the site build**

Run:

```powershell
npm run build
```

Expected: Astro build completes successfully.

- [ ] **Step 6: Commit**

```powershell
git add -- projects/book_splitter/README.md projects/book_splitter/CLAUDE.md
git commit -m "docs: document unlimited uploads and exact pages"
```

## Self-Review

- Spec coverage: unlimited upload, optional finite validation, V1 default, exact expected
  counts for V1/V2/V3, manual-editor compatibility, impossible-count errors, and testing are
  all covered.
- Placeholder scan: all code-changing steps contain complete code or commands.
- Type consistency: `enforcePageCount` is defined in Task 2 and used in Task 3; split points
  remain sorted source-image Y coordinate arrays.
