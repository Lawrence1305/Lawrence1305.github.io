/**
 * AI Grader · sheets.js
 * 把每个评分点的判分与解析（含 LaTeX）渲染成白纸解析页：
 * KaTeX 排版 → 按原页宽高比自动分页 → html2canvas 栅格化为 PNG。
 * 全局命名空间：window.AIG.sheets
 */
(function () {
  'use strict';
  window.AIG = window.AIG || {};

  var SHEET_W = 840; // 与 styles.css 中 .grade-sheet 宽度一致

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function richText(s) {
    return escapeHtml(s).replace(/\n/g, '<br>');
  }

  function renderMath(el) {
    if (window.renderMathInElement) {
      renderMathInElement(el, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false
      });
    }
  }

  function fmt(n) { return String(Math.round(n * 100) / 100); }

  function makeSheet(heightPx) {
    var el = document.createElement('div');
    el.className = 'grade-sheet';
    el.style.height = heightPx + 'px';
    return el;
  }

  function headerBlock(pageNo, earned, total, continued) {
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div class="gs-head">' +
        '<h2>第 ' + pageNo + ' 页 · 批改详情' + (continued ? '（续）' : '') + '</h2>' +
        '<span class="gs-score">本页得分 ' + fmt(earned) + ' / ' + fmt(total) + '</span>' +
      '</div>' +
      '<div class="gs-sub">AI 批改解析 · 公式由 LaTeX 渲染 · 结果仅供参考</div>';
    return wrap;
  }

  function pointBlock(p) {
    var status = p.correct ? 'ok' : (p.awarded > 0 ? 'part' : 'bad');
    var badge = p.correct ? '✓ 答对' : (p.awarded > 0 ? '△ 部分分' : '✗ 未得分');
    var el = document.createElement('div');
    el.className = 'gs-point ' + status;
    var html =
      '<div class="gs-point-head">' +
        '<span class="gs-badge">' + badge + '</span>' +
        '<span class="gs-desc">' + richText(p.desc) + '</span>' +
        '<span class="gs-pts">' + fmt(p.awarded) + ' / ' + fmt(p.maxScore) + ' 分</span>' +
      '</div>';
    if (!p.correct) {
      if (p.error) html += '<div class="gs-sec err"><span class="gs-label">错误分析</span><span class="gs-body">' + richText(p.error) + '</span></div>';
      if (p.approach) html += '<div class="gs-sec app"><span class="gs-label">正确思路</span><span class="gs-body">' + richText(p.approach) + '</span></div>';
      if (p.correction) html += '<div class="gs-sec fix"><span class="gs-label">订正建议</span><span class="gs-body">' + richText(p.correction) + '</span></div>';
    }
    el.innerHTML = html;
    renderMath(el);
    return el;
  }

  /** 收集第 pageNo 页的评分点，按题目分组（保持题目顺序） */
  function groupsForPage(grading, pageNo) {
    var groups = [];
    grading.questions.forEach(function (q) {
      var pts = q.points.filter(function (p) { return p.page === pageNo; });
      if (pts.length) groups.push({ title: q.title, points: pts });
    });
    return groups;
  }

  /** 单个块比整页还高时，逐步缩小字号直到放得下 */
  function fitOversized(sheet, block, heightPx) {
    sheet.appendChild(block);
    var size = 15;
    while (sheet.scrollHeight > heightPx && size > 10) {
      size -= 1;
      block.style.fontSize = size + 'px';
    }
  }

  /**
   * 为每一原页生成解析页 PNG 数组。
   * 返回 string[][]：result[i] 对应第 i+1 原页后面要插入的解析页。
   */
  async function buildSheets(grading, pageSizes, onProgress) {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) { /* ignore */ }
    }
    var stage = document.getElementById('sheetStage');
    stage.innerHTML = '';
    var result = [];

    for (var i = 0; i < pageSizes.length; i++) {
      var pageNo = i + 1;
      var heightPx = Math.round(SHEET_W * pageSizes[i].h / pageSizes[i].w);
      var groups = groupsForPage(grading, pageNo);
      var earned = 0, total = 0;
      groups.forEach(function (g) {
        g.points.forEach(function (p) { earned += p.awarded; total += p.maxScore; });
      });

      // 组装内容块
      var blocks = [];
      if (!groups.length) {
        var empty = document.createElement('div');
        empty.className = 'gs-empty';
        empty.textContent = '本页未识别到作答评分点（可能是封面、空白页或纯题目页）。';
        blocks.push(empty);
      } else {
        groups.forEach(function (g) {
          var qh = document.createElement('div');
          qh.className = 'gs-q';
          qh.innerHTML = richText(g.title);
          renderMath(qh);
          blocks.push(qh);
          g.points.forEach(function (p) { blocks.push(pointBlock(p)); });
        });
      }

      // 分页
      var sheets = [];
      var sheet = makeSheet(heightPx);
      sheet.appendChild(headerBlock(pageNo, earned, total, false));
      stage.appendChild(sheet);
      var hasContent = false;

      blocks.forEach(function (block) {
        sheet.appendChild(block);
        if (sheet.scrollHeight <= heightPx) {
          hasContent = true;
          return;
        }
        sheet.removeChild(block);
        if (!hasContent) {
          fitOversized(sheet, block, heightPx);
          hasContent = true;
          return;
        }
        sheets.push(sheet);
        sheet = makeSheet(heightPx);
        sheet.appendChild(headerBlock(pageNo, earned, total, true));
        stage.appendChild(sheet);
        hasContent = false;
        sheet.appendChild(block);
        if (sheet.scrollHeight > heightPx) {
          sheet.removeChild(block);
          fitOversized(sheet, block, heightPx);
        }
        hasContent = true;
      });
      sheets.push(sheet);

      // 栅格化
      var pngs = [];
      for (var s = 0; s < sheets.length; s++) {
        var canvas = await html2canvas(sheets[s], {
          scale: 2,
          backgroundColor: '#ffffff',
          logging: false,
          useCORS: true
        });
        pngs.push(canvas.toDataURL('image/png'));
        canvas.width = 0; canvas.height = 0;
      }
      result.push(pngs);
      if (onProgress) onProgress(pageNo, pageSizes.length, pngs.length);
    }

    stage.innerHTML = '';
    return result;
  }

  window.AIG.sheets = { buildSheets: buildSheets };
})();