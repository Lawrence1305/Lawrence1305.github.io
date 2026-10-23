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
    const interior = [
      ...new Set(
        points
          .map((point) => Math.round(Number(point)))
          .filter(
            (point) =>
              Number.isFinite(point) &&
              point > 0 &&
              point < imageHeight
          )
      )
    ].sort((a, b) => a - b);

    return [0, ...interior, imageHeight];
  }

  function normalizeFromPages(
    pages,
    imageHeight,
    minPageHeight = 20
  ) {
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
