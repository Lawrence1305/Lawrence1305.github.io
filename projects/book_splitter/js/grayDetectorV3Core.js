(function (root, factory) {
  const api = factory();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (root && typeof root === 'object') {
    root.BookSplitterV3Core = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function candidateQuality(candidate) {
    return Math.max(0, Math.min(1.2, (candidate.score || 0) / 100));
  }

  function spacingPenalty(gap, target) {
    return Math.abs(gap - target) / Math.max(target, 1);
  }

  function dedupeCandidates(candidates, minGap) {
    const sorted = [...candidates].sort((a, b) => a.middle - b.middle);
    const clusters = [];
    let current = null;

    for (const candidate of sorted) {
      if (!current || candidate.middle - current.max > minGap) {
        if (current) clusters.push(current);
        current = {
          min: candidate.middle,
          max: candidate.middle,
          best: candidate
        };
      } else {
        current.max = Math.max(current.max, candidate.middle);
        if (candidateQuality(candidate) > candidateQuality(current.best)) {
          current.best = candidate;
        }
      }
    }

    if (current) clusters.push(current);

    return clusters
      .map((cluster) => cluster.best)
      .sort((a, b) => a.middle - b.middle);
  }

  function selectExact(candidates, imageHeight, pageCount, options) {
    const separatorCount = pageCount - 1;
    const count = candidates.length;

    if (separatorCount === 0) {
      return {
        boundaries: [0, imageHeight],
        selected: [],
        score: 100,
        pageCount
      };
    }

    if (count < separatorCount) return null;

    const target = imageHeight / pageCount;
    const minGap = Math.max(options.minPageHeight || 1, target * 0.45);
    const maxGap = target * 1.65;
    const dp = Array.from(
      { length: separatorCount + 1 },
      () => new Array(count).fill(-Infinity)
    );
    const previous = Array.from(
      { length: separatorCount + 1 },
      () => new Array(count).fill(-1)
    );

    for (let index = 0; index < count; index++) {
      const gap = candidates[index].middle;

      if (gap >= minGap && gap <= maxGap) {
        dp[1][index] =
          candidateQuality(candidates[index]) -
          spacingPenalty(gap, target) * 1.5;
      }
    }

    for (let used = 2; used <= separatorCount; used++) {
      for (let end = 0; end < count; end++) {
        for (let start = 0; start < end; start++) {
          if (!Number.isFinite(dp[used - 1][start])) continue;

          const gap =
            candidates[end].middle - candidates[start].middle;

          if (gap < minGap || gap > maxGap) continue;

          const value =
            dp[used - 1][start] +
            candidateQuality(candidates[end]) -
            spacingPenalty(gap, target) * 1.5;

          if (value > dp[used][end]) {
            dp[used][end] = value;
            previous[used][end] = start;
          }
        }
      }
    }

    let bestScore = -Infinity;
    let bestEnd = -1;

    for (let end = 0; end < count; end++) {
      if (!Number.isFinite(dp[separatorCount][end])) continue;

      const finalGap = imageHeight - candidates[end].middle;
      if (finalGap < minGap || finalGap > maxGap) continue;

      const value =
        dp[separatorCount][end] -
        spacingPenalty(finalGap, target) * 1.5;

      if (value > bestScore) {
        bestScore = value;
        bestEnd = end;
      }
    }

    if (bestEnd < 0) return null;

    const selected = [];
    let index = bestEnd;

    for (let used = separatorCount; used >= 1; used--) {
      selected.push(candidates[index]);
      index = previous[used][index];
    }

    selected.reverse();

    return {
      boundaries: [
        0,
        ...selected.map((candidate) => candidate.middle),
        imageHeight
      ],
      selected,
      score: bestScore,
      pageCount
    };
  }

  function scoreSequence(sequence) {
    const gaps = sequence.boundaries
      .slice(1)
      .map((value, index) => value - sequence.boundaries[index]);
    const mean =
      gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    const variance =
      gaps.reduce((sum, gap) => sum + (gap - mean) ** 2, 0) /
      gaps.length;
    const coefficient = Math.sqrt(variance) / Math.max(mean, 1);
    const quality =
      sequence.selected.reduce(
        (sum, candidate) => sum + candidateQuality(candidate),
        0
      ) / Math.max(sequence.selected.length, 1);
    const strongSupport = sequence.selected.reduce(
      (sum, candidate) =>
        sum + Math.max(0, candidateQuality(candidate) - 0.65),
      0
    );

    return {
      ...sequence,
      quality,
      coefficient,
      total:
        strongSupport +
        quality * 0.25 +
        Math.max(0, 1 - coefficient) * 0.2 -
        sequence.pageCount * 0.001
    };
  }

  function selectPageSequence(
    candidates,
    imageHeight,
    expectedPages,
    options
  ) {
    const sorted = [...candidates].sort((a, b) => a.middle - b.middle);

    if (expectedPages > 0) {
      return selectExact(sorted, imageHeight, expectedPages, options);
    }

    const maxPages = Math.min(
      options.maxPages || 50,
      Math.floor(
        imageHeight / Math.max(options.minPageHeight || 1, 1)
      )
    );
    let best = null;

    for (let pages = 2; pages <= maxPages; pages++) {
      const sequence = selectExact(
        sorted,
        imageHeight,
        pages,
        options
      );
      if (!sequence) continue;

      const scored = scoreSequence(sequence);
      if (!best || scored.total > best.total) best = scored;
    }

    return best;
  }

  return {
    candidateQuality,
    dedupeCandidates,
    selectPageSequence
  };
});
