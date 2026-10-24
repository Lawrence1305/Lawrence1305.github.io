(function (root, factory) {
  const api = factory();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (root && typeof root === 'object') {
    root.BookSplitterUtils = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MAX_FILE_SIZE_BYTES = Number.POSITIVE_INFINITY;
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

    if (Number.isFinite(maxBytes) && file.size > maxBytes) {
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
    const width = Math.max(
      1,
      Math.min(sourceWidth, Math.round(sourceWidth * scale))
    );
    const height = Math.max(
      1,
      Math.min(sourceHeight, Math.round(sourceHeight * scale))
    );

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
      return Math.max(
        0,
        Math.min(sourceHeight, Math.round(point * ratio))
      );
    });
    const unique = [...new Set(mapped)].sort((a, b) => a - b);

    if (unique[0] !== 0) unique.unshift(0);
    if (unique[unique.length - 1] !== sourceHeight) {
      unique.push(sourceHeight);
    }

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

    const context = canvas.getContext('2d', {
      willReadFrequently: true
    });

    if (!context) {
      throw new Error('浏览器无法创建图片分析画布');
    }

    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      image,
      0,
      0,
      dimensions.width,
      dimensions.height
    );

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
