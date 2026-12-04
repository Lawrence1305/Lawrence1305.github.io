/**
 * AI Grader · pdfio.js
 * PDF 逐页渲染（pdf.js）、打勾批注与解析页插入合成（pdf-lib）、演示样本生成。
 * 全局命名空间：window.AIG.pdfio
 */
(function () {
  'use strict';
  window.AIG = window.AIG || {};

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  }

  var GREEN = window.PDFLib && PDFLib.rgb(0.09, 0.62, 0.28);
  var RED = window.PDFLib && PDFLib.rgb(0.82, 0.16, 0.16);
  var STEEL = window.PDFLib && PDFLib.rgb(0.33, 0.42, 0.58);

  /**
   * 把 PDF 每一页渲染成 JPEG dataURL。
   * 返回 { images: string[], pageSizes: {w,h}[] }（尺寸单位 pt，与 pdf-lib 一致）。
   */
  async function renderPdfToImages(bytes, targetWidth, onProgress) {
    var copy = new Uint8Array(bytes.slice(0)); // pdf.js 会转移缓冲区，必须给副本
    var doc = await pdfjsLib.getDocument({ data: copy }).promise;
    var images = [];
    var pageSizes = [];
    for (var i = 1; i <= doc.numPages; i++) {
      var page = await doc.getPage(i);
      var base = page.getViewport({ scale: 1 });
      var scale = (targetWidth || 1600) / base.width;
      var viewport = page.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      var ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport: viewport }).promise;
      images.push(canvas.toDataURL('image/jpeg', 0.85));
      pageSizes.push({ w: base.width, h: base.height });
      canvas.width = 0; canvas.height = 0;
      if (onProgress) onProgress(i, doc.numPages);
    }
    await doc.destroy();
    return { images: images, pageSizes: pageSizes };
  }

  function fmtScore(n) {
    return String(Math.round(n * 100) / 100);
  }

  /** 在某页画一个勾（SVG 路径，y 轴向下，(x,y) 为路径左上角） */
  function drawCheck(page, x, y, scale) {
    page.drawSvgPath('M 0 6 L 5 11 L 14 0', {
      x: x, y: y, scale: scale,
      borderColor: GREEN,
      borderWidth: 2.6,
      borderLineCap: PDFLib.LineCapStyle.Round
    });
  }

  function drawCross(page, x, y, scale) {
    page.drawSvgPath('M 0 0 L 10 10 M 10 0 L 0 10', {
      x: x, y: y, scale: scale,
      borderColor: RED,
      borderWidth: 2.4,
      borderLineCap: PDFLib.LineCapStyle.Round
    });
  }

  /** 避免多个勾叠在一起：与已放置标记过近时向下挪 */
  function resolveCollision(nx, ny, W, H, placed) {
    var x = nx * W;
    var yTop = ny * H; // 距页顶
    for (var k = 0; k < 24; k++) {
      var hit = placed.some(function (p) {
        return Math.abs(p.x - x) < 30 && Math.abs(p.yTop - yTop) < 24;
      });
      if (!hit) break;
      yTop += 26;
      if (yTop > H - 30) { yTop = 30; x += 34; }
      if (x > W - 30) x = W - 60;
    }
    placed.push({ x: x, yTop: yTop });
    return { x: x, yPdf: H - yTop };
  }

  /**
   * 阶段一：复制原页并打勾/红叉 + 页得分戳。
   * 返回 { doc, pageCount, markCount }，doc 交给 insertSheetsAndSave。
   */
  async function annotateOriginal(originalBytes, grading, opts, onLog) {
    var log = onLog || function () {};
    var src = await PDFLib.PDFDocument.load(originalBytes);
    var out = await PDFLib.PDFDocument.create();
    var font = await out.embedFont(PDFLib.StandardFonts.HelveticaBold);
    var copied = await out.copyPages(src, src.getPageIndices());
    var markCount = 0;

    for (var i = 0; i < copied.length; i++) {
      var page = out.addPage(copied[i]);
      var size = page.getSize();
      var W = size.width, H = size.height;
      var placed = [];
      var earned = 0, total = 0;

      grading.questions.forEach(function (q) {
        q.points.forEach(function (p) {
          if (p.page !== i + 1) return;
          earned += p.awarded;
          total += p.maxScore;
          var pos = resolveCollision(p.mark.x, p.mark.y, W, H, placed);
          if (p.correct) {
            drawCheck(page, pos.x, pos.yPdf, 1.6);
            markCount++;
            if (opts.scoreLabel) {
              page.drawText('+' + fmtScore(p.awarded), {
                x: pos.x + 26, y: pos.yPdf - 14,
                size: 10, font: font, color: GREEN
              });
            }
          } else if (opts.markWrong) {
            drawCross(page, pos.x, pos.yPdf, 1.5);
            if (opts.scoreLabel && p.awarded > 0) {
              page.drawText('+' + fmtScore(p.awarded), {
                x: pos.x + 22, y: pos.yPdf - 14,
                size: 10, font: font, color: STEEL
              });
            }
          }
        });
      });

      if (total > 0) {
        var stamp = fmtScore(earned) + ' / ' + fmtScore(total);
        var tw = font.widthOfTextAtSize(stamp, 11);
        page.drawText(stamp, {
          x: W - tw - 18, y: H - 24,
          size: 11, font: font, color: STEEL
        });
      }
    }
    log('打勾批注完成：' + markCount + ' 个勾。');
    return { doc: out, pageCount: copied.length, markCount: markCount };
  }

  /**
   * 阶段二：在每个原页后插入解析页并保存。
   * sheetsByPage[i] 为第 i+1 原页对应的解析页 PNG dataURL 数组。
   * 返回 { bytes, layout, pageCount }；layout 描述成品页序（answer/sheet）。
   */
  async function insertSheetsAndSave(doc, sheetsByPage, onLog) {
    var log = onLog || function () {};
    var N = doc.getPageCount();
    for (var i = N - 1; i >= 0; i--) {
      var size = doc.getPage(i).getSize();
      var W = size.width, H = size.height;
      var sheets = sheetsByPage[i] || [];
      for (var s = sheets.length - 1; s >= 0; s--) {
        var img = await doc.embedPng(sheets[s]);
        var sp = doc.insertPage(i + 1, [W, H]);
        var k = Math.min(W / img.width, H / img.height);
        var dw = img.width * k, dh = img.height * k;
        sp.drawImage(img, {
          x: (W - dw) / 2, y: (H - dh) / 2,
          width: dw, height: dh
        });
      }
      log('第 ' + (i + 1) + ' 页后插入解析页 ' + sheets.length + ' 张。');
    }
    var layout = [];
    for (var j = 0; j < N; j++) {
      layout.push({ type: 'answer', page: j + 1 });
      (sheetsByPage[j] || []).forEach(function (_, k) {
        layout.push({ type: 'sheet', page: j + 1, idx: k + 1 });
      });
    }
    doc.setTitle('AI 批改 · 批改后的作答');
    doc.setProducer('AI Grader (pdf-lib)');
    var bytes = await doc.save();
    log('合成完毕：共 ' + doc.getPageCount() + ' 页。');
    return { bytes: bytes, layout: layout, pageCount: doc.getPageCount() };
  }

  /* ---------------- 图片输入：批量图片 → 逐页 PDF ---------------- */

  /** 解码任意浏览器支持的图片（jpg/png/webp/gif/bmp…）为 {canvas,w,h} */
  function decodeImage(bytes, mime) {
    return new Promise(function (resolve, reject) {
      var blob = new Blob([bytes], { type: mime || 'image/png' });
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var w = img.naturalWidth, h = img.naturalHeight;
        if (!w || !h) { reject(new Error('图片尺寸无效')); return; }
        // 长边压到 2400px：保证批改渲染清晰，同时控制体积
        var k = Math.min(1, 2400 / Math.max(w, h));
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(w * k);
        canvas.height = Math.round(h * k);
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height); // 透明底铺白，避免 JPEG 黑底
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('图片解码失败（格式不支持或文件损坏）'));
      };
      img.src = url;
    });
  }

  function dataUrlToBytes(dataUrl) {
    var b64 = dataUrl.split(',')[1];
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /** 文件名自然排序：IMG_2 < IMG_10，页序符合直觉 */
  function naturalCompare(a, b) {
    return String(a).localeCompare(String(b), 'zh-CN', { numeric: true, sensitivity: 'base' });
  }

  /**
   * 把批量图片合成 PDF：一张图一页，页面宽高比跟随图片（A4 宽）。
   * files: File[]（已按自然序排好）。返回 { bytes, name }。
   */
  async function imagesToPdf(files, onProgress) {
    var doc = await PDFLib.PDFDocument.create();
    var PAGE_W = 595.28;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var bytes = await f.arrayBuffer();
      var canvas = await decodeImage(bytes, f.type);
      var jpeg = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.9));
      canvas.width = 0; canvas.height = 0;
      var img = await doc.embedJpg(jpeg);
      var pageH = PAGE_W * img.height / img.width;
      var page = doc.addPage([PAGE_W, pageH]);
      page.drawImage(img, { x: 0, y: 0, width: PAGE_W, height: pageH });
      if (onProgress) onProgress(i + 1, files.length);
    }
    doc.setTitle('图片作答（' + files.length + ' 张）');
    doc.setProducer('AI Grader (pdf-lib)');
    var out = await doc.save();
    var base = String(files[0].name || '图片').replace(/\.[^.]+$/, '');
    return { bytes: out, name: base + (files.length > 1 ? '_等' + files.length + '张图片' : '') + '.pdf' };
  }

  /* ---------------- 演示模式：不调用 API ---------------- */

  /** 生成一份两页的演示作答 PDF（印刷体样本） */
  async function makeDemoPdf() {
    var doc = await PDFLib.PDFDocument.create();
    var font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    var bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    var A4 = [595.28, 841.89];
    var ink = PDFLib.rgb(0.1, 0.12, 0.18);
    var blue = PDFLib.rgb(0.15, 0.25, 0.55);

    function line(page, text, y, opts) {
      page.drawText(text, Object.assign({ x: 56, y: y, size: 12, font: font, color: ink }, opts || {}));
    }

    var p1 = doc.addPage(A4);
    line(p1, 'Mathematics Homework - Student Answer Sheet (Demo)', 780, { font: bold, size: 15, color: blue });
    line(p1, 'Name: Demo Student    Class: 12A', 752, { size: 10, color: PDFLib.rgb(0.4, 0.45, 0.55) });
    line(p1, 'Q1. Solve the equation  2x + 3 = 11.', 690, { font: bold });
    line(p1, 'Student work:   2x = 11 - 3 = 8,   so  x = 4.', 660);
    line(p1, 'Q2. Differentiate f(x) = x^3 and evaluate f\'(2).', 560, { font: bold });
    line(p1, 'Student work:   f\'(x) = 3x^2,', 530);
    line(p1, 'f\'(2) = 3 x 2 = 6.', 505);

    var p2 = doc.addPage(A4);
    line(p2, 'Q3. Evaluate the definite integral of 2x dx from 0 to 3.', 780, { font: bold });
    line(p2, 'Student work:   antiderivative is x^2,', 750);
    line(p2, 'value = 3^2 - 0^2 = 9.', 725);
    line(p2, 'Q4. A right triangle has legs 3 and 4. Find the hypotenuse.', 620, { font: bold });
    line(p2, 'Student work:   c = sqrt(3^2 + 4^2) = sqrt(25) = 5.', 590);

    doc.setTitle('Demo Student Answer Sheet');
    var bytes = await doc.save();
    return { bytes: bytes, name: '演示作答.pdf' };
  }

  /** 演示用的批改结果（含 LaTeX，走与真实批改完全相同的后续管线） */
  function demoGrading() {
    return {
      questions: [
        {
          id: 'Q1', title: '第1题 · 解方程 2x+3=11',
          points: [
            { id: 'Q1-1', desc: '移项得到 $2x = 8$（方法分）', maxScore: 1, awarded: 1, correct: true, page: 1, mark: { x: 0.78, y: 0.21 }, error: '', approach: '', correction: '' },
            { id: 'Q1-2', desc: '解得 $x = 4$（结果分）', maxScore: 1, awarded: 1, correct: true, page: 1, mark: { x: 0.78, y: 0.245 }, error: '', approach: '', correction: '' }
          ]
        },
        {
          id: 'Q2', title: '第2题 · 求导并代入',
          points: [
            { id: 'Q2-1', desc: '正确求导 $f\'(x) = 3x^2$（方法分）', maxScore: 1, awarded: 1, correct: true, page: 1, mark: { x: 0.78, y: 0.375 }, error: '', approach: '', correction: '' },
            {
              id: 'Q2-2', desc: '代入求得 $f\'(2) = 12$（结果分）', maxScore: 1, awarded: 0, correct: false, page: 1, mark: { x: 0.78, y: 0.41 },
              error: '代入时把 $3 \\times 2^2$ 算成了 $3 \\times 2 = 6$，漏掉了平方运算。',
              approach: '先算幂再相乘：$$f\'(2) = 3 \\times 2^2 = 3 \\times 4 = 12$$',
              correction: '把 $x=2$ 代入 $f\'(x)=3x^2$ 时，先单独计算 $2^2=4$，再算 $3\\times 4=12$。建议在草稿上保留中间步骤，避免跳步出错。'
            }
          ]
        },
        {
          id: 'Q3', title: '第3题 · 定积分',
          points: [
            { id: 'Q3-1', desc: '求出原函数 $\\int 2x\\,dx = x^2 + C$（方法分）', maxScore: 1, awarded: 1, correct: true, page: 2, mark: { x: 0.78, y: 0.10 }, error: '', approach: '', correction: '' },
            { id: 'Q3-2', desc: '代入上下限得 $9$（结果分）', maxScore: 1, awarded: 1, correct: true, page: 2, mark: { x: 0.78, y: 0.135 }, error: '', approach: '', correction: '' }
          ]
        },
        {
          id: 'Q4', title: '第4题 · 勾股定理',
          points: [
            { id: 'Q4-1', desc: '由 $c=\\sqrt{3^2+4^2}$ 得 $c=5$', maxScore: 1, awarded: 1, correct: true, page: 2, mark: { x: 0.78, y: 0.30 }, error: '', approach: '', correction: '' }
          ]
        }
      ],
      summary: '本次作业整体完成度较好：解方程、定积分与勾股定理的步骤都规范完整，书写清晰。唯一的问题出在求导后的代入计算，把平方运算漏掉了，属于典型的跳步失误而非概念错误。建议代入数值时先单独算出幂，再做乘法，并保留中间步骤方便自查。继续保持这样的解题规范，注意计算细节即可。'
    };
  }

  window.AIG.pdfio = {
    renderPdfToImages: renderPdfToImages,
    annotateOriginal: annotateOriginal,
    insertSheetsAndSave: insertSheetsAndSave,
    imagesToPdf: imagesToPdf,
    naturalCompare: naturalCompare,
    makeDemoPdf: makeDemoPdf,
    demoGrading: demoGrading
  };
})();