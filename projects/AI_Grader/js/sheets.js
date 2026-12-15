/**
 * AI Grader · sheets.js
 * 把每个评分点的判分与解析（含 LaTeX）渲染成白纸解析页：
 * MathJax SVG 排版（自包含矢量路径，栅格化零错位）→ 按原页宽高比自动分页
 * → html2canvas 栅格化为 PNG。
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

  /** 句内换行一律折叠为空格：解析页是连续段落，避免无意义断行 */
  function richText(s) {
    return escapeHtml(s).replace(/\s*\n+\s*/g, ' ');
  }

  /** MathJax 排版（异步）。元素需在文档内（离屏 stage 即可）以保证 ex 度量正确。 */
  async function typeset(el) {
    if (!window.MathJax || !MathJax.typesetPromise) return;
    if (MathJax.startup && MathJax.startup.promise) {
      try { await MathJax.startup.promise; } catch (e) { /* ignore */ }
    }
    await MathJax.typesetPromise([el]);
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

  /**
   * 一个评分点 = 一个方格：判分头 + 错误分析/正确思路/订正建议同框。
   * 仅当整框高于整页时，才把尾部解析段移入续框（分页阶段处理）。
   */
  function pointBlocks(p) {
    var status = p.correct ? 'ok' : (p.awarded > 0 ? 'part' : 'bad');
    var badge = p.correct ? '✓ 答对' : (p.awarded > 0 ? '△ 部分分' : '✗ 未得分');
    var card = document.createElement('div');
    card.className = 'gs-point ' + status;
    card.setAttribute('data-pid', p.id);
    var html =
      '<div class="gs-point-head">' +
        '<span class="gs-badge">' + badge + '</span>' +
        '<span class="gs-desc">' + richText(p.desc) + '</span>' +
        '<span class="gs-pts">' + fmt(p.awarded) + ' / ' + fmt(p.maxScore) + ' 分</span>' +
      '</div>';
    if (!p.correct) {
      [['err', '错误分析', p.error], ['app', '正确思路', p.approach], ['fix', '订正建议', p.correction]]
        .forEach(function (s) {
          if (!s[2]) return;
          html += '<div class="gs-sec ' + s[0] + '"><span class="gs-label">' + s[1] + '</span><span class="gs-body">' + richText(s[2]) + '</span></div>';
        });
    }
    card.innerHTML = html;
    return [card];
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

  /** 单个块比整页还高时，逐步缩小字号直到放得下（SVG 以 ex 计量，随字号缩放） */
  function fitOversized(sheet, block, heightPx) {
    sheet.appendChild(block);
    var size = 15;
    while (sheet.scrollHeight > heightPx && size > 11) {
      size -= 1;
      block.style.fontSize = size + 'px';
    }
  }

  /**
   * 栅格化前把每个公式 SVG 的显示尺寸固化为像素：
   * html2canvas 会把 SVG 单独序列化成图片，ex 单位脱离上下文会失真；
   * 写入布局实测的 width/height（viewBox 保留）后独立渲染尺寸恒正确。
   * 页面内对齐仍由浏览器布局决定，不受影响。
   */
  function freezeMathSvgs(sheet) {
    sheet.querySelectorAll('mjx-container svg').forEach(function (svg) {
      var r = svg.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        var w = r.width.toFixed(2) + 'px';
        var h = r.height.toFixed(2) + 'px';
        svg.setAttribute('width', w);
        svg.setAttribute('height', h);
        // 内联 ex 尺寸会覆盖属性；写成等值像素，布局不变、独立序列化尺寸恒正确
        svg.style.width = w;
        svg.style.height = h;
      }
    });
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

      // 组装内容块（先挂到离屏 stage 完成 MathJax 排版，再参与分页）
      var blocks = [];
      if (!groups.length) {
        var empty = document.createElement('div');
        empty.className = 'gs-empty';
        empty.textContent = '本页未识别到作答评分点（可能是封面、空白页或纯题目页）。';
        blocks.push(empty);
      } else {
        for (var gi = 0; gi < groups.length; gi++) {
          var g = groups[gi];
          var qh = document.createElement('div');
          qh.className = 'gs-q';
          qh.innerHTML = richText(g.title);
          stage.appendChild(qh);
          await typeset(qh);
          stage.removeChild(qh);
          blocks.push(qh);
          for (var pi = 0; pi < g.points.length; pi++) {
            var pbs = pointBlocks(g.points[pi]);
            for (var bi = 0; bi < pbs.length; bi++) {
              var pb = pbs[bi];
              stage.appendChild(pb);
              await typeset(pb);
              stage.removeChild(pb);
              blocks.push(pb);
            }
          }
        }
      }

      // 分页
      var sheets = [];
      var sheet = makeSheet(heightPx);
      sheet.appendChild(headerBlock(pageNo, earned, total, false));
      stage.appendChild(sheet);
      var hasContent = false;

      for (var bi = 0; bi < blocks.length; bi++) {
        var block = blocks[bi];
        sheet.appendChild(block);
        if (sheet.scrollHeight <= heightPx) {
          hasContent = true;
          continue;
        }
        sheet.removeChild(block);
        if (hasContent) {
          sheets.push(sheet);
          sheet = makeSheet(heightPx);
          sheet.appendChild(headerBlock(pageNo, earned, total, true));
          stage.appendChild(sheet);
          hasContent = false;
          sheet.appendChild(block);
        }
        if (sheet.scrollHeight > heightPx) {
          // 单框高于整页：尾部解析段逐段移入续框，尽量保持一点一框
          while (sheet.scrollHeight > heightPx) {
            var secs = block.querySelectorAll(':scope > .gs-sec');
            if (secs.length <= 1) break;
            var last = secs[secs.length - 1];
            block.removeChild(last);
            var cont = document.createElement('div');
            cont.className = block.className + ' gs-point-cont';
            cont.innerHTML = '<div class="gs-cont-tag">' + escapeHtml(block.getAttribute('data-pid') || '') + ' · 续</div>';
            cont.appendChild(last);
            blocks.splice(bi + 1, 0, cont);
          }
          if (sheet.scrollHeight > heightPx) {
            sheet.removeChild(block);
            fitOversized(sheet, block, heightPx);
          }
        }
        hasContent = true;
      }
      sheets.push(sheet);

      // 栅格化
      var pngs = [];
      for (var s = 0; s < sheets.length; s++) {
        freezeMathSvgs(sheets[s]);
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
