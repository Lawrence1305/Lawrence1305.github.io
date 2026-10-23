# Book Splitter 20MB Image Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Book Splitter reliably load, detect, split, preview, and export images up to 20 MiB while preserving original crop resolution.

**Architecture:** A shared utility module validates uploads, loads image blobs, creates a bounded analysis surface, and maps split coordinates back to source pixels. All detectors analyze that bounded surface, while page crops are drawn directly from the decoded source image; page canvases are released as soon as their PNG data has been produced.

**Tech Stack:** Browser JavaScript, Canvas API, Blob/object URLs, Node built-in test runner, Astro build validation.

---

### Task 1: Add Shared Image Processing Utilities

**Files:**
- Create: `projects/book_splitter/js/imageProcessingUtils.js`
- Create: `tests/book_splitter/imageProcessingUtils.test.js`

- [ ] **Step 1: Write the failing utility tests**

```javascript
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_FILE_SIZE_BYTES,
  getAnalysisDimensions,
  mapSplitPoints,
  validateImageFile
} = require('../../projects/book_splitter/js/imageProcessingUtils.js');

test('accepts an image exactly at the 20 MiB limit', () => {
  const result = validateImageFile({
    type: 'image/png',
    size: MAX_FILE_SIZE_BYTES
  });

  assert.equal(result.valid, true);
});

test('rejects an image over the 20 MiB limit', () => {
  const result = validateImageFile({
    type: 'image/png',
    size: MAX_FILE_SIZE_BYTES + 1
  });

  assert.equal(result.valid, false);
  assert.equal(result.code, 'file-too-large');
});

test('bounds a tall analysis image while preserving aspect ratio', () => {
  const dimensions = getAnalysisDimensions(1600, 48000);

  assert.ok(dimensions.width <= 1600);
  assert.ok(dimensions.height <= 12000);
  assert.ok(dimensions.width * dimensions.height <= 8000000);
  assert.ok(
    Math.abs(dimensions.width / dimensions.height - 1600 / 48000) <
      0.001
  );
});

test('maps analysis split points back to source coordinates', () => {
  assert.deepEqual(
    mapSplitPoints([0, 3000, 9000], 36000, 9000),
    [0, 12000, 36000]
  );
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run:

```powershell
node --test tests/book_splitter/imageProcessingUtils.test.js
```

Expected: `MODULE_NOT_FOUND` for `imageProcessingUtils.js`.

- [ ] **Step 3: Implement the shared utility module**

```javascript
(function (root, factory) {
  const api = factory();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (root && typeof root === 'object') {
    root.BookSplitterUtils = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;
  const MAX_ANALYSIS_WIDTH = 1600;
  const MAX_ANALYSIS_HEIGHT = 12000;
  const MAX_ANALYSIS_PIXELS = 8000000;

  function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function validateImageFile(file, maxBytes = MAX_FILE_SIZE_BYTES) {
    if (!file) {
      return {
        valid: false,
        code: 'missing-file',
        message: '请选择图片文件！'
      };
    }

    if (!file.type || !file.type.startsWith('image/')) {
      return {
        valid: false,
        code: 'not-an-image',
        message: '请选择 PNG、JPG 或 JPEG 图片文件！'
      };
    }

    if (file.size > maxBytes) {
      return {
        valid: false,
        code: 'file-too-large',
        message:
          `图片大小为 ${formatFileSize(file.size)}，` +
          `超过 ${formatFileSize(maxBytes)} 限制。`
      };
    }

    return { valid: true, code: 'ok', message: '' };
  }

  function getAnalysisDimensions(sourceWidth, sourceHeight) {
    if (
      !Number.isFinite(sourceWidth) ||
      !Number.isFinite(sourceHeight) ||
      sourceWidth <= 0 ||
      sourceHeight <= 0
    ) {
      throw new Error('图片尺寸无效');
    }

    const pixelScale = Math.min(
      1,
      Math.sqrt(MAX_ANALYSIS_PIXELS / (sourceWidth * sourceHeight))
    );
    const scale = Math.min(
      pixelScale,
      MAX_ANALYSIS_WIDTH / sourceWidth,
      MAX_ANALYSIS_HEIGHT / sourceHeight
    );
    const width = Math.max(1, Math.min(sourceWidth, Math.round(sourceWidth * scale)));
    const height = Math.max(1, Math.min(sourceHeight, Math.round(sourceHeight * scale)));

    return {
      width,
      height,
      scaleX: width / sourceWidth,
      scaleY: height / sourceHeight
    };
  }

  function mapSplitPoints(points, sourceHeight, analysisHeight) {
    if (analysisHeight <= 0 || sourceHeight <= 0) {
      return [0, Math.max(0, sourceHeight)];
    }

    const ratio = sourceHeight / analysisHeight;
    const mapped = points.map((point, index) => {
      if (index === points.length - 1) return sourceHeight;
      return Math.max(0, Math.min(sourceHeight, Math.round(point * ratio)));
    });

    const unique = [...new Set(mapped)].sort((a, b) => a - b);

    if (unique[0] !== 0) unique.unshift(0);
    if (unique[unique.length - 1] !== sourceHeight) unique.push(sourceHeight);

    return unique;
  }

  async function loadImage(file) {
    const objectUrl = URL.createObjectURL(file);

    try {
      return await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () =>
          reject(new Error('图片解码失败，请换用 PNG 或 JPG 图片'));
        image.src = objectUrl;
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  function createAnalysisSurface(image) {
    const dimensions = getAnalysisDimensions(image.width, image.height);
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;

    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      throw new Error('浏览器无法创建图片分析画布');
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, dimensions.width, dimensions.height);

    let imageData;
    try {
      imageData = context.getImageData(
        0,
        0,
        dimensions.width,
        dimensions.height
      );
    } catch (error) {
      throw new Error(`图片像素读取失败：${error.message}`);
    }

    return {
      canvas,
      context,
      imageData,
      data: imageData.data,
      sourceWidth: image.width,
      sourceHeight: image.height,
      ...dimensions
    };
  }

  return {
    MAX_FILE_SIZE_BYTES,
    MAX_ANALYSIS_WIDTH,
    MAX_ANALYSIS_HEIGHT,
    MAX_ANALYSIS_PIXELS,
    formatFileSize,
    validateImageFile,
    getAnalysisDimensions,
    mapSplitPoints,
    loadImage,
    createAnalysisSurface
  };
});
```

- [ ] **Step 4: Run the utility tests**

Run:

```powershell
node --test tests/book_splitter/imageProcessingUtils.test.js
```

Expected: all four tests pass.

- [ ] **Step 5: Commit**

```powershell
git add -- projects/book_splitter/js/imageProcessingUtils.js tests/book_splitter/imageProcessingUtils.test.js
git commit -m "feat: add low-memory image processing utilities"
```

### Task 2: Bound Gray Detector Analysis

**Files:**
- Modify: `projects/book_splitter/js/graySeparatorDetector.js`
- Modify: `projects/book_splitter/js/graySeparatorDetectorV2.js`

- [ ] **Step 1: Update V2 detection to use a bounded surface**

Replace the full-size canvas block in `detect()` with:

```javascript
const analysis = BookSplitterUtils.createAnalysisSurface(img);
const { width: analysisWidth, height: analysisHeight, data } = analysis;

const config = {
  maxGapActivity: Math.max(0.005, Math.min(0.30, 0.02 + s * 0.12)),
  maxGapVariance: Math.max(1, Math.min(100, 3 + s * 50)),
  minBandThickness: Math.max(1, Math.floor(15 - s * 14)),
  maxBandThickness: Math.floor(analysisHeight * 0.06),
  mergeDistance: Math.max(2, Math.min(40, Math.floor(30 - s * 27))),
  minWidthRatio: Math.max(0.15, 3.5 - s * 2.5),
  minContrastRatio: Math.max(0.15, 4.0 - s * 3.0),
  minPageHeight: Math.floor(analysisHeight * 0.01),
  ...options
};

this._rawData = data;
this._imgWidth = analysisWidth;

const rows = this.analyzeRows(data, analysisWidth, analysisHeight);
const bands = this.findGapBands(rows, config);
const merged = this.mergeNearbyBands(bands, config);
const scored = this.scoreBands(merged, rows, config);
const analysisSplitPoints = this.selectSplitPoints(
  scored,
  expectedPages,
  analysisHeight,
  config
);

return BookSplitterUtils.mapSplitPoints(
  analysisSplitPoints,
  img.height,
  analysisHeight
);
```

Keep the existing debug calls around these phases and include both analysis and source dimensions in the debug output.

- [ ] **Step 2: Update V1 detection to scale spatial options**

Replace the full-size canvas block in `detect()` with:

```javascript
const analysis = BookSplitterUtils.createAnalysisSurface(img);
const { width, height, data, scaleY } = analysis;

const config = {
  windowSize: options.windowSize || 5,
  varianceChangeThreshold:
    isAutoMode ? 0.2 : options.varianceChangeThreshold || 0.3,
  brightnessChangeThreshold:
    isAutoMode ? 8 : options.brightnessChangeThreshold || 10,
  edgeDensityChangeThreshold:
    isAutoMode ? 0.2 : options.edgeDensityChangeThreshold || 0.3,
  grayBrightnessMin:
    options.grayBrightnessMin || (isAutoMode ? 140 : 150),
  grayBrightnessMax:
    options.grayBrightnessMax || (isAutoMode ? 250 : 240),
  grayColorDiffMax: options.grayColorDiffMax || (isAutoMode ? 40 : 30),
  grayVarianceMax: options.grayVarianceMax || 25,
  minGrayRatio: options.minGrayRatio || (isAutoMode ? 0.5 : 0.6),
  minSeparatorHeight: Math.max(
    1,
    Math.round(
      (options.minSeparatorHeight || (isAutoMode ? 2 : 3)) * scaleY
    )
  ),
  maxSeparatorHeight: Math.max(
    1,
    Math.round((options.maxSeparatorHeight || 100) * scaleY)
  ),
  minPageHeight: Math.max(
    1,
    Math.round(
      (options.minPageHeight || Math.floor(img.height * 0.02)) * scaleY
    )
  )
};

const rowFeatures = this.analyzeRows(data, width, height);
const boundaries = this.detectRegionChanges(rowFeatures, config);
const candidates = this.findSeparatorCandidates(
  boundaries,
  rowFeatures,
  data,
  width,
  config
);
const validCandidates = this.validateGraySeparators(
  candidates,
  data,
  width,
  config
);

const analysisSplitPoints =
  expectedPages > 0
    ? this.selectByExpectedPages(
        validCandidates,
        expectedPages,
        height,
        config
      )
    : this.selectAutomatically(validCandidates, height, config);

return BookSplitterUtils.mapSplitPoints(
  analysisSplitPoints,
  img.height,
  height
);
```

- [ ] **Step 3: Verify the detectors no longer allocate full-image pixels**

Run:

```powershell
rg -n "canvas\.width = img\.width|getImageData\(0, 0, img\.width" projects/book_splitter/js/graySeparatorDetector*.js
```

Expected: no matches.

- [ ] **Step 4: Commit**

```powershell
git add -- projects/book_splitter/js/graySeparatorDetector.js projects/book_splitter/js/graySeparatorDetectorV2.js
git commit -m "perf: analyze gray separators at bounded resolution"
```

### Task 3: Use Bounded Analysis in Alternate Modes and Analyzer

**Files:**
- Modify: `projects/book_splitter/js/imageProcessor.js`
- Modify: `projects/book_splitter/js/imageAnalyzer.js`
- Modify: `projects/book_splitter/index.html`

- [ ] **Step 1: Replace `ImageProcessor.process()` with a bounded analysis flow**

```javascript
async process(file, sensitivity, progressCallback, detectionMode = 'auto') {
  progressCallback(10, '加载图片...');
  const image = await BookSplitterUtils.loadImage(file);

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

  progressCallback(60, '裁剪页面...');
  const pages = this.splitImage(image, splitPoints);
  progressCallback(100, '完成');
  return pages;
}
```

- [ ] **Step 2: Replace `ImageAnalyzer.analyze()` image allocation**

```javascript
async analyze(file, debugCallback) {
  const log = (msg, data, type) => {
    if (debugCallback) debugCallback(msg, data, type);
  };

  const img = await BookSplitterUtils.loadImage(file);
  const analysisSurface = BookSplitterUtils.createAnalysisSurface(img);
  const { width, height, data } = analysisSurface;
  const analysis = {
    rows: [],
    stats: {
      minBrightness: 255,
      maxBrightness: 0,
      avgBrightness: 0
    }
  };
  const sampleRate = Math.min(
    10,
    Math.max(1, Math.floor(height / 10000))
  );

  let totalBrightness = 0;
  let sampleCount = 0;

  for (let y = 0; y < height; y += sampleRate) {
    let brightnessSum = 0;

    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      brightnessSum += (data[i] + data[i + 1] + data[i + 2]) / 3;
    }

    const avgBrightness = brightnessSum / width;
    analysis.rows.push({ y, brightness: avgBrightness });
    analysis.stats.minBrightness = Math.min(
      analysis.stats.minBrightness,
      avgBrightness
    );
    analysis.stats.maxBrightness = Math.max(
      analysis.stats.maxBrightness,
      avgBrightness
    );
    totalBrightness += avgBrightness;
    sampleCount++;
  }

  analysis.stats.avgBrightness = totalBrightness / sampleCount;
  log('分析完成', null, 'success');
  return analysis;
}
```

- [ ] **Step 3: Load the utility before all detector scripts**

In `projects/book_splitter/index.html`, insert:

```html
<script src="js/imageProcessingUtils.js"></script>
```

Immediately after the jsPDF script and before `graySeparatorDetector.js`.

- [ ] **Step 4: Verify no full-image allocation remains in alternate modes**

Run:

```powershell
rg -n "new FileReader|readAsDataURL|canvas\.width = img\.width|getImageData\(0, 0, img\.width" projects/book_splitter/js
```

Expected: no matches in image loading, analysis, or detector files. FileReader may remain only in unrelated export code.

- [ ] **Step 5: Commit**

```powershell
git add -- projects/book_splitter/js/imageProcessor.js projects/book_splitter/js/imageAnalyzer.js projects/book_splitter/index.html
git commit -m "perf: bound image analysis memory usage"
```

### Task 4: Validate Uploads and Crop Without a Full-Size Canvas

**Files:**
- Modify: `projects/book_splitter/index.html`
- Modify: `projects/book_splitter/js/app.js`

- [ ] **Step 1: Show the accepted limit in the upload hint**

Replace the format hint with:

```html
<p class="hint">支持 PNG、JPG、JPEG，单张图片不超过 20 MB</p>
```

- [ ] **Step 2: Add preview URL lifecycle and shared validation**

Add `this.previewObjectUrl = null;` in `initElements()`. At the start of `handleFile()`:

```javascript
const validation = BookSplitterUtils.validateImageFile(file);
if (!validation.valid) {
  alert(validation.message);
  return;
}
```

Replace the FileReader preview block with:

```javascript
if (this.previewObjectUrl) {
  URL.revokeObjectURL(this.previewObjectUrl);
}

this.previewObjectUrl = URL.createObjectURL(file);
this.previewImage.src = this.previewObjectUrl;
this.previewImage.style.display = 'block';
```

Replace `loadImage()` with:

```javascript
loadImage(file) {
  return BookSplitterUtils.loadImage(file);
}
```

- [ ] **Step 3: Add a shared gray-detector processing helper**

```javascript
async processWithGrayDetector(detector, options, img, expectedPages) {
  const splitPoints = detector.detect(img, expectedPages, options);

  if (splitPoints.length <= 2) {
    throw new Error('未检测到灰色分隔线，请尝试其他检测模式或调整灵敏度');
  }

  this.updateProgress(
    60,
    `检测到 ${splitPoints.length - 2} 个分割点，开始裁剪...`
  );

  const allPages = [];
  for (let i = 0; i < splitPoints.length - 1; i++) {
    const startY = splitPoints[i];
    const endY = splitPoints[i + 1];
    const height = endY - startY;
    if (height <= 0) continue;

    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = img.width;
    pageCanvas.height = height;
    const pageContext = pageCanvas.getContext('2d', {
      willReadFrequently: true
    });

    if (!pageContext) {
      throw new Error(`无法创建页面 ${i + 1} 的 Canvas`);
    }

    pageContext.drawImage(
      img,
      0,
      startY,
      img.width,
      height,
      0,
      0,
      img.width,
      height
    );

    const analysis = this.analyzePageContent(pageCanvas);
    const dataURL = pageCanvas.toDataURL('image/png');
    pageCanvas.width = 0;
    pageCanvas.height = 0;

    allPages.push({
      dataURL,
      analysis,
      startY,
      endY,
      height,
      index: i
    });

    this.updateProgress(
      60 + (i / (splitPoints.length - 1)) * 20,
      `裁剪页面 ${i + 1}/${splitPoints.length - 1}...`
    );
  }

  if (allPages.length === 0) {
    throw new Error('裁剪失败：没有生成任何有效页面');
  }

  const filteredPages = this.filterSeparatorPages(allPages, img.height);
  const selectedPages =
    filteredPages.length > 0 ? filteredPages : allPages;
  return selectedPages.map((page) => page.dataURL);
}
```

- [ ] **Step 4: Route V1 and V2 through the shared helper**

For V2:

```javascript
const img = await this.loadImage(this.currentFile);
pages = await this.processWithGrayDetector(
  detector,
  { sensitivity },
  img,
  expectedPages
);
```

For V1, keep the sensitivity-derived option object and call:

```javascript
const img = await this.loadImage(this.currentFile);
pages = await this.processWithGrayDetector(
  detector,
  {
    minSeparatorHeight: Math.max(1, Math.floor(5 - s * 0.4)),
    maxSeparatorHeight: 30 + s * 15,
    minGrayRatio: 0.7 - sf * 0.3,
    grayColorDiffMax: 15 + s * 4,
    grayBrightnessMin: 170 - s * 3,
    grayBrightnessMax: 230 + s * 3,
    grayVarianceMax: 10 + s * 3,
    varianceChangeThreshold: 0.5 - sf * 0.35,
    brightnessChangeThreshold: 15 - s * 1.2,
    edgeDensityChangeThreshold: 0.5 - sf * 0.35
  },
  img,
  expectedPages
);
```

- [ ] **Step 5: Make page filtering consume stored analysis**

Replace the `analyzePageContent(page.canvas)` call in `filterSeparatorPages()` with:

```javascript
const analysis = page.analysis;
if (!analysis) continue;
```

- [ ] **Step 6: Verify the full-image Canvas copies are gone from app processing**

Run:

```powershell
rg -n "canvas\.width = img\.width|ctx\.drawImage\(canvas|page\.canvas" projects/book_splitter/js/app.js
```

Expected: no matches in gray processing/filtering. Canvas creation for a single page remains.

- [ ] **Step 7: Commit**

```powershell
git add -- projects/book_splitter/index.html projects/book_splitter/js/app.js
git commit -m "feat: support 20MB images with low-memory cropping"
```

### Task 5: End-to-End Verification and Documentation

**Files:**
- Modify: `projects/book_splitter/README.md`
- Modify: `projects/book_splitter/CLAUDE.md`

- [ ] **Step 1: Document the supported limit and processing behavior**

Add to `README.md`:

```markdown
## 图片大小限制

- 单张图片上限为 20 MB（20 × 1024 × 1024 字节）
- 检测阶段使用缩小后的分析视图，最终裁剪仍保持原图分辨率
- 所有图片仅在浏览器本地处理，不会上传到服务器
```

Add to `CLAUDE.md`:

```markdown
## Large image processing

Image loading uses temporary object URLs. Detectors draw the source into a bounded analysis
Canvas (maximum 1600 × 12000 and 8 megapixels), run detection there, and map split points
back to source coordinates. Crops are drawn directly from the source image; page Canvas
instances are released after their PNG data URL is produced.
```

- [ ] **Step 2: Run automated checks**

Run:

```powershell
node --test tests/book_splitter/imageProcessingUtils.test.js
npm run build
```

Expected: utility tests pass and Astro reports a successful build.

- [ ] **Step 3: Run browser acceptance checks**

Start a local static server for `projects/book_splitter`, then verify:

1. A generated tall JPEG below 20 MiB loads and displays its dimensions.
2. V2 detects at least two pages and previews every crop.
3. A non-gray detection mode completes and produces preview images.
4. PNG export downloads page images.
5. A file above 20 MiB is rejected before preview.
6. Replacing the upload revokes the prior preview URL.
7. Browser console has no uncaught errors.

- [ ] **Step 4: Commit**

```powershell
git add -- projects/book_splitter/README.md projects/book_splitter/CLAUDE.md
git commit -m "docs: document 20MB Book Splitter support"
```

## Self-Review

- Spec coverage: upload validation, bounded analysis, direct source cropping, page Canvas release, object URL lifecycle, actionable errors, and verification all map to Tasks 1-5.
- Placeholder scan: no TODO, TBD, or unspecified implementation steps remain.
- Type consistency: `getAnalysisDimensions`, `mapSplitPoints`, `validateImageFile`, `loadImage`, and `createAnalysisSurface` are defined in Task 1 and used consistently afterward.
