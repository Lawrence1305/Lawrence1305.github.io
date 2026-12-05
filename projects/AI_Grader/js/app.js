/**
 * AI Grader · app.js
 * 主流程编排：上传 → 渲染 → AI 批改 → 解析页 → 打勾 → 合成 → 结果展示。
 * 配置三态：私密托管（服务器持钥）/ 托管下自定义接口 / 本地 BYOK。
 * 依赖：AIG.ai / AIG.pdfio / AIG.sheets
 */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  var state = {
    answer: null, // { bytes, name, previewImages }
    ref: null,
    busy: false,
    finalBytes: null,
    finalName: '',
    layout: [],
    cfgSource: 'server', // 托管模式下：server | custom
    modelIds: []
  };

  var STEP_ORDER = ['parse', 'grade', 'sheets', 'mark', 'compose'];
  var MODEL_KEY = 'ai-grader-model';
  var SOURCE_KEY = 'ai-grader-source';

  /* ---------------- 基础 UI ---------------- */

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function log(msg) {
    var box = $('logBox');
    var t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    box.textContent += '[' + t + '] ' + msg + '\n';
    box.scrollTop = box.scrollHeight;
  }

  function setProgress(pct, label) {
    $('progressFill').style.width = pct + '%';
    if (label) $('progressLabel').textContent = label;
  }

  function setStep(name, status) {
    var li = document.querySelector('#stepsList li[data-step="' + name + '"]');
    if (!li) return;
    li.classList.remove('active', 'done');
    if (status) li.classList.add(status);
  }

  function resetSteps() {
    STEP_ORDER.forEach(function (s) { setStep(s, null); });
  }

  function showError(msg) {
    $('errorMsg').textContent = msg;
    $('errorCard').style.display = 'block';
  }

  function setBusy(busy) {
    state.busy = busy;
    $('btnDemo').disabled = busy;
    refreshStartState();
  }

  /* ---------------- 配置 / 接口来源 / 模型 ---------------- */

  function manualActive() {
    return !$('manualModelWrap').hidden && $('cfgModelManual').value.trim() !== '';
  }

  function currentModel() {
    if (manualActive()) return $('cfgModelManual').value.trim();
    return $('cfgModelSelect').value;
  }

  function saveModelChoice() {
    try { localStorage.setItem(MODEL_KEY, currentModel()); } catch (e) { /* ignore */ }
  }

  function readConfig() {
    var h = AIG.ai.hosted();
    var useServer = h && state.cfgSource === 'server';
    return {
      baseUrl: useServer ? h.baseUrl : $('cfgBase').value.trim(),
      apiKey: useServer ? '' : $('cfgKey').value.trim(),
      model: currentModel() || (useServer ? h.defaultModel : ''),
      renderWidth: Number($('cfgWidth').value) || 1600,
      timeoutSec: Number($('cfgTimeout').value) || 600,
      maxTokens: Number($('cfgMaxTokens').value) || 0
    };
  }

  function fillConfig(cfg) {
    $('cfgBase').value = cfg.baseUrl || '';
    $('cfgKey').value = cfg.apiKey || '';
    $('cfgWidth').value = cfg.renderWidth || 1600;
    $('cfgTimeout').value = cfg.timeoutSec || 600;
    $('cfgMaxTokens').value = cfg.maxTokens || '';
  }

  function configReady(cfg) {
    var h = AIG.ai.hosted();
    if (h) {
      if (!h.loggedIn || !cfg.model) return false;
      if (state.cfgSource === 'server') return true;
      return Boolean(cfg.baseUrl && cfg.apiKey);
    }
    return Boolean(cfg.baseUrl && cfg.model && cfg.apiKey);
  }

  function applySourceUI() {
    var h = AIG.ai.hosted();
    $('sourceGroup').hidden = !h;
    if (h) {
      $('cfgSource').value = state.cfgSource;
      var useServer = state.cfgSource === 'server';
      $('cfgFields').hidden = useServer;
      $('cfgHostedNote').hidden = !useServer;
    } else {
      $('cfgFields').hidden = false;
      $('cfgHostedNote').hidden = true;
    }
  }

  function refreshStartState() {
    var cfg = readConfig();
    var h = AIG.ai.hosted();
    var ok = configReady(cfg) && state.answer && !state.busy;
    $('btnStart').disabled = !ok;
    var note = $('startNote');
    if (state.busy) note.textContent = '批改进行中…';
    else if (h && !h.loggedIn) note.textContent = '请先登录。';
    else if (!state.answer) note.textContent = '请先上传作答 PDF。';
    else if (!cfg.model) note.textContent = '请选择或输入模型。';
    else if (!configReady(cfg)) note.textContent = (h && state.cfgSource === 'custom')
      ? '自定义接口需填写地址与 Key。'
      : '请补全 API 配置（接口地址 / 模型 / Key）。';
    else note.textContent = '就绪：' + state.answer.name + (state.ref ? ' + 参考答案' : '（无参考答案，AI 自行判题）');
  }

  /** 把模型列表填进真正的下拉框，并尽量保持当前选择 */
  function populateModels(ids) {
    state.modelIds = ids;
    var sel = $('cfgModelSelect');
    var prev = currentModel();
    sel.innerHTML = '';
    var ph = document.createElement('option');
    ph.value = '';
    ph.textContent = ids.length ? '（选择模型）' : '（未查询到模型，可手动输入）';
    sel.appendChild(ph);
    ids.forEach(function (id) {
      var opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      sel.appendChild(opt);
    });
    var h = AIG.ai.hosted();
    var want = prev || (h && state.cfgSource === 'server' ? h.defaultModel : '') || '';
    if (!want) {
      try { want = localStorage.getItem(MODEL_KEY) || ''; } catch (e) { /* ignore */ }
    }
    if (want && ids.indexOf(want) > -1) {
      sel.value = want;
      $('manualModelWrap').hidden = true;
      $('cfgModelManual').value = '';
    } else if (want) {
      $('manualModelWrap').hidden = false;
      $('cfgModelManual').value = want;
      sel.value = '';
    } else {
      sel.value = ids[0] || '';
    }
    saveModelChoice();
    refreshStartState();
  }

  async function queryModels(auto) {
    var msg = $('modelQueryMsg');
    var btn = $('btnQueryModels');
    var cfg = readConfig();
    var h = AIG.ai.hosted();
    var useServer = h && state.cfgSource === 'server';
    if (!useServer && (!cfg.baseUrl || !cfg.apiKey)) {
      if (!auto) msg.textContent = '请先填写接口地址与 Key。';
      return;
    }
    if (h && !h.loggedIn) { if (!auto) msg.textContent = '请先登录。'; return; }
    btn.disabled = true;
    msg.textContent = '查询中…';
    try {
      var ids = await AIG.ai.fetchModels(cfg);
      populateModels(ids);
      msg.textContent = '共 ' + ids.length + ' 个模型，已载入下拉列表。';
      log('模型列表查询成功：' + ids.length + ' 个。');
    } catch (e) {
      msg.textContent = (e && e.message ? e.message : String(e));
      if (!auto) log('模型列表查询失败：' + (e && e.message ? e.message : e));
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------------- 登录门（私密托管） ---------------- */

  function showLogin() {
    $('loginOverlay').hidden = false;
    $('loginError').textContent = '';
    setTimeout(function () { $('loginUser').focus(); }, 50);
  }

  function hideLogin() {
    $('loginOverlay').hidden = true;
  }

  function updateHostedBar() {
    var h = AIG.ai.hosted();
    if (!h) return;
    $('hostedBar').hidden = !h.loggedIn;
    if (h.loggedIn) $('hostedUserPill').textContent = '私密托管 · 已登录 ' + h.username;
  }

  async function doLogin(e) {
    e.preventDefault();
    var btn = $('btnLogin');
    btn.disabled = true;
    $('loginError').textContent = '';
    try {
      await AIG.ai.login($('loginUser').value.trim(), $('loginPass').value);
      $('loginPass').value = '';
      hideLogin();
      updateHostedBar();
      toast('登录成功');
      queryModels(true);
      refreshStartState();
    } catch (err) {
      $('loginError').textContent = err && err.message ? err.message : String(err);
    } finally {
      btn.disabled = false;
    }
  }

  async function doLogout() {
    await AIG.ai.logout();
    updateHostedBar();
    refreshStartState();
    showLogin();
  }

  /* ---------------- 上传 ---------------- */

  function fmtSize(bytes) {
    return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.round(bytes / 1024) + ' KB';
  }

  function showFileInfo(kind, name, meta, thumbs) {
    var info = $(kind === 'answer' ? 'infoAnswer' : 'infoRef');
    info.querySelector('.name').textContent = name;
    info.querySelector('.meta').textContent = meta;
    info.classList.add('show');
    var strip = $(kind === 'answer' ? 'thumbsAnswer' : 'thumbsRef');
    strip.innerHTML = '';
    thumbs.forEach(function (src, i) {
      var img = document.createElement('img');
      img.src = src;
      img.alt = '第' + (i + 1) + '页预览';
      img.loading = 'lazy';
      strip.appendChild(img);
    });
  }

  function clearUpload(kind) {
    state[kind] = null;
    var info = $(kind === 'answer' ? 'infoAnswer' : 'infoRef');
    info.classList.remove('show');
    $(kind === 'answer' ? 'thumbsAnswer' : 'thumbsRef').innerHTML = '';
    $(kind === 'answer' ? 'fileAnswer' : 'fileRef').value = '';
    refreshStartState();
  }

  var MAX_IMAGES = 60;
  var MAX_IMAGE_BYTES = 20 * 1024 * 1024;

  function isPdfFile(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name); }
  function isImageFile(f) {
    return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name);
  }

  async function handleFile(kind, file) {
    if (file.size > 50 * 1024 * 1024) { toast('文件超过 50MB 限制'); return; }
    try {
      var bytes = await file.arrayBuffer();
      var rendered = await AIG.pdfio.renderPdfToImages(bytes, 640);
      state[kind] = { bytes: bytes, name: file.name, previewImages: rendered.images };
      showFileInfo(kind, file.name, rendered.images.length + ' 页 · ' + fmtSize(file.size), rendered.images);
      log('已加载' + (kind === 'answer' ? '作答' : '参考答案') + '：' + file.name + '（' + rendered.images.length + ' 页）');
    } catch (e) {
      toast('PDF 解析失败');
      showError('解析 ' + file.name + ' 失败：' + (e && e.message ? e.message : e));
    }
    refreshStartState();
  }

  /** 批量图片：自然排序 → 合成逐页 PDF → 与 PDF 输入走同一条管线 */
  async function handleImages(kind, files) {
    if (files.length > MAX_IMAGES) { toast('一次最多 ' + MAX_IMAGES + ' 张图片'); return; }
    var tooBig = files.filter(function (f) { return f.size > MAX_IMAGE_BYTES; });
    if (tooBig.length) { toast('图片 ' + tooBig[0].name + ' 超过 20MB'); return; }
    files = files.slice().sort(function (a, b) { return AIG.pdfio.naturalCompare(a.name, b.name); });
    var totalSize = files.reduce(function (s, f) { return s + f.size; }, 0);
    toast('正在合成 ' + files.length + ' 张图片…');
    log('图片输入：' + files.length + ' 张，按文件名自然排序合成 PDF…');
    try {
      var made = await AIG.pdfio.imagesToPdf(files, function (i, n) {
        if (i % 5 === 0 || i === n) log('图片合成进度 ' + i + ' / ' + n);
      });
      var rendered = await AIG.pdfio.renderPdfToImages(made.bytes, 640);
      state[kind] = { bytes: made.bytes, name: made.name, previewImages: rendered.images, fromImages: true };
      showFileInfo(kind, made.name, files.length + ' 张图片 · ' + fmtSize(totalSize), rendered.images);
      log('已加载' + (kind === 'answer' ? '作答' : '参考答案') + '图片：' + files.length + ' 张 → ' + rendered.images.length + ' 页。');
    } catch (e) {
      toast('图片处理失败');
      showError('图片处理失败：' + (e && e.message ? e.message : e));
    }
    refreshStartState();
  }

  /** 统一入口：单份 PDF 或批量图片；两者混传/多份 PDF 给出明确提示 */
  async function handleFiles(kind, fileList) {
    var files = Array.from(fileList || []);
    if (!files.length) return;
    var pdfs = files.filter(isPdfFile);
    var imgs = files.filter(isImageFile);
    var other = files.length - pdfs.length - imgs.length;
    if (other > 0) { toast('仅支持 PDF 或图片（JPG/PNG/WebP 等）'); return; }
    if (pdfs.length && imgs.length) { toast('PDF 与图片请分开上传（一次只用一种形式）'); return; }
    if (pdfs.length > 1) { toast('一次只能上传一份 PDF'); return; }
    if (pdfs.length === 1) { await handleFile(kind, pdfs[0]); return; }
    await handleImages(kind, imgs);
  }

  function wireUpload(kind, dropId, inputId) {
    var drop = $(dropId);
    var input = $(inputId);
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    input.addEventListener('change', function () {
      handleFiles(kind, input.files);
      input.value = ''; // 允许重复选择同一批文件
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('dragover'); });
    });
    drop.addEventListener('drop', function (e) {
      handleFiles(kind, e.dataTransfer && e.dataTransfer.files);
    });
  }

  /* ---------------- 主管线 ---------------- */

  async function runPipeline(demo) {
    if (state.busy) return;
    var cfg = readConfig();
    if (!AIG.ai.hosted()) AIG.ai.saveConfig(cfg);
    setBusy(true);
    $('resultCard').style.display = 'none';
    $('previewGrid').innerHTML = ''; // 清掉上一轮预览，避免新旧结果混淆
    $('errorCard').style.display = 'none';
    $('progressCard').style.display = 'block';
    $('logBox').textContent = '';
    resetSteps();
    setProgress(2, '准备中…');

    var opts = { markWrong: $('optMarkWrong').checked, scoreLabel: $('optScoreLabel').checked };

    try {
      /* 1. 渲染 */
      setStep('parse', 'active');
      log(demo ? '演示模式：生成内置作答样本…' : '按 ' + cfg.renderWidth + 'px 宽度渲染作答页…');
      var answerImages, pageSizes;
      if (demo) {
        var sample = await AIG.pdfio.makeDemoPdf();
        var r0 = await AIG.pdfio.renderPdfToImages(sample.bytes, 640);
        state.answer = { bytes: sample.bytes, name: sample.name, previewImages: r0.images };
        state.ref = null;
        showFileInfo('answer', sample.name, r0.images.length + ' 页 · 演示样本', r0.images);
        var r1 = await AIG.pdfio.renderPdfToImages(sample.bytes, cfg.renderWidth);
        answerImages = r1.images; pageSizes = r1.pageSizes;
      } else {
        var ra = await AIG.pdfio.renderPdfToImages(state.answer.bytes, cfg.renderWidth, function (i, n) {
          setProgress(2 + 13 * i / n, '渲染作答第 ' + i + ' / ' + n + ' 页…');
        });
        answerImages = ra.images; pageSizes = ra.pageSizes;
      }
      var refImages = [];
      if (!demo && state.ref) {
        log('渲染参考答案页…');
        var rr = await AIG.pdfio.renderPdfToImages(state.ref.bytes, cfg.renderWidth);
        refImages = rr.images;
      }
      setStep('parse', 'done');
      setProgress(15, '图片渲染完成');

      /* 2. AI 批改 */
      setStep('grade', 'active');
      var grading;
      if (demo) {
        log('演示模式：使用内置批改结果（不调用 API）。');
        grading = AIG.ai.normalizeGrading(AIG.pdfio.demoGrading(), pageSizes.length);
      } else {
        setProgress(20, 'AI 正在阅读与判分（多页试卷可能需要几分钟）…');
        grading = await AIG.ai.callGrading(cfg, answerImages, refImages, pageSizes.length, log);
      }
      setStep('grade', 'done');
      setProgress(55, '判分完成，开始生成解析页');

      /* 3. 解析页（KaTeX → PNG） */
      setStep('sheets', 'active');
      var sheetsByPage = await AIG.sheets.buildSheets(grading, pageSizes, function (i, n, k) {
        setProgress(55 + 23 * i / n, '渲染第 ' + i + ' / ' + n + ' 页解析页（' + k + ' 张）…');
        log('第 ' + i + ' 页解析页渲染完成（' + k + ' 张）。');
      });
      setStep('sheets', 'done');
      setProgress(78, '解析页渲染完成');

      /* 4. 打勾批注 */
      setStep('mark', 'active');
      setProgress(80, '在作答页面上打勾…');
      var annotated = await AIG.pdfio.annotateOriginal(state.answer.bytes, grading, opts, log);
      setStep('mark', 'done');
      setProgress(88, '批注完成，合成 PDF');

      /* 5. 插页合成 */
      setStep('compose', 'active');
      var final = await AIG.pdfio.insertSheetsAndSave(annotated.doc, sheetsByPage, log);
      setStep('compose', 'done');
      setProgress(100, '批改完成');

      state.finalBytes = final.bytes;
      state.layout = final.layout;
      state.finalName = state.answer.name.replace(/\.pdf$/i, '') + '_批改.pdf';
      await showResult(grading, final);
      toast('批改完成');
    } catch (e) {
      console.error(e);
      var msg = e && e.message ? e.message : String(e);
      showError(msg);
      setProgress(0, '已中止：' + msg);
      log('批改中止：' + msg);
    } finally {
      setBusy(false);
    }
  }

  /* ---------------- 结果 ---------------- */

  async function showResult(grading, final) {
    var totals = AIG.ai.computeTotals(grading);
    $('rateNum').textContent = totals.rateText;
    $('scoreEarned').textContent = totals.earned;
    $('scoreTotal').textContent = totals.total;
    $('pointCount').textContent = '共 ' + totals.count + ' 个评分点 · 答对 ' + totals.correctCount + ' 个';
    var head = '本次得分率 ' + totals.rateText + '（' + totals.earned + ' / ' + totals.total + ' 分）。';
    $('summaryText').textContent = head + '\n\n' + AIG.ai.plainSummary(grading.summary);
    $('resultCard').style.display = 'block';

    log('渲染成品预览…');
    var preview = await AIG.pdfio.renderPdfToImages(final.bytes, 380);
    var grid = $('previewGrid');
    grid.innerHTML = '';
    preview.images.forEach(function (src, i) {
      var meta = final.layout[i] || { type: 'answer', page: i + 1 };
      var cell = document.createElement('div');
      cell.className = 'pv' + (meta.type === 'sheet' ? ' sheet' : '');
      cell.setAttribute('role', 'button');
      cell.setAttribute('tabindex', '0');
      var cap = meta.type === 'sheet'
        ? '第' + meta.page + '页 · 解析' + (meta.idx > 1 ? ' ' + meta.idx : '')
        : '第' + meta.page + '页 · 作答';
      cell.setAttribute('aria-label', cap + '，点击查看大图');
      var img = document.createElement('img');
      img.src = src;
      img.alt = cap;
      img.loading = 'lazy';
      var capEl = document.createElement('div');
      capEl.className = 'cap';
      capEl.textContent = cap;
      cell.appendChild(img);
      cell.appendChild(capEl);
      function open() { openModal(i + 1, cap); }
      cell.addEventListener('click', open);
      cell.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
      grid.appendChild(cell);
    });
    window.scrollTo({ top: $('resultCard').offsetTop - 24, behavior: 'smooth' });
  }

  async function renderSinglePage(bytes, pageNum, width) {
    var copy = new Uint8Array(bytes.slice(0));
    var doc = await pdfjsLib.getDocument({ data: copy }).promise;
    var page = await doc.getPage(pageNum);
    var base = page.getViewport({ scale: 1 });
    var viewport = page.getViewport({ scale: width / base.width });
    var canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: viewport }).promise;
    var url = canvas.toDataURL('image/jpeg', 0.9);
    canvas.width = 0; canvas.height = 0;
    await doc.destroy();
    return url;
  }

  async function openModal(pageNum, cap) {
    $('modalCap').textContent = cap + '（加载中…）';
    $('modalImg').removeAttribute('src');
    $('pageModal').classList.add('show');
    document.body.style.overflow = 'hidden';
    try {
      var url = await renderSinglePage(state.finalBytes, pageNum, 1100);
      $('modalImg').src = url;
      $('modalCap').textContent = cap;
    } catch (e) {
      $('modalCap').textContent = '大图渲染失败：' + (e && e.message ? e.message : e);
    }
  }

  function closeModal() {
    $('pageModal').classList.remove('show');
    document.body.style.overflow = '';
  }

  function download() {
    if (!state.finalBytes) return;
    var blob = new Blob([state.finalBytes], { type: 'application/pdf' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = state.finalName || '批改结果.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  async function copySummary() {
    var text = $('summaryText').textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast('评语已复制');
    } catch (e) {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('评语已复制'); }
      catch (e2) { toast('复制失败，请手动选择文本'); }
      ta.remove();
    }
  }

  function restart() {
    clearUpload('answer');
    clearUpload('ref');
    state.finalBytes = null;
    state.layout = [];
    $('resultCard').style.display = 'none';
    $('progressCard').style.display = 'none';
    $('errorCard').style.display = 'none';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- 初始化 ---------------- */

  async function init() {
    var missing = [];
    if (!window.pdfjsLib) missing.push('pdf.js');
    if (!window.PDFLib) missing.push('pdf-lib');
    if (!window.html2canvas) missing.push('html2canvas');
    if (!window.MathJax || !window.MathJax.typesetPromise) missing.push('MathJax');
    if (missing.length) {
      showError('依赖库加载失败：' + missing.join('、') + '。请检查网络后刷新页面（CDN 资源来自 cdnjs / jsdelivr）。');
      $('btnStart').disabled = true;
      $('btnDemo').disabled = true;
      return;
    }

    await AIG.ai.ready;
    var h = AIG.ai.hosted();
    if (h) {
      try { state.cfgSource = localStorage.getItem(SOURCE_KEY) === 'custom' ? 'custom' : 'server'; }
      catch (e) { state.cfgSource = 'server'; }
      $('hostedBase').textContent = h.baseUrl;
      applySourceUI();
      updateHostedBar();
      if (!h.loggedIn) showLogin();
      else queryModels(true);
    } else {
      fillConfig(AIG.ai.loadConfig());
      applySourceUI();
      var notes = [];
      if (AIG.ai.hasLocalDefaults()) notes.push('已载入本地默认配置（config.local.json，仅本机，不入库、不部署）');
      if (AIG.ai.proxyAvailable()) notes.push('同源 LLM 代理已启用');
      if (notes.length) $('testApiMsg').textContent = notes.join(' · ');
      if (configReady(readConfig())) queryModels(true);
    }

    ['cfgBase', 'cfgKey', 'cfgWidth', 'cfgTimeout', 'cfgMaxTokens'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        if (!AIG.ai.hosted()) AIG.ai.saveConfig(readConfig());
        refreshStartState();
      });
    });
    $('cfgSource').addEventListener('change', function () {
      state.cfgSource = $('cfgSource').value;
      try { localStorage.setItem(SOURCE_KEY, state.cfgSource); } catch (e) { /* ignore */ }
      applySourceUI();
      refreshStartState();
      if (configReady(readConfig())) queryModels(true);
    });
    $('cfgModelSelect').addEventListener('change', function () {
      if ($('cfgModelSelect').value) {
        $('manualModelWrap').hidden = true;
        $('cfgModelManual').value = '';
      }
      saveModelChoice();
      refreshStartState();
    });
    $('btnManualModel').addEventListener('click', function () {
      var wrap = $('manualModelWrap');
      wrap.hidden = !wrap.hidden;
      $('btnManualModel').textContent = wrap.hidden ? '列表里没有？手动输入模型名' : '收起手动输入，使用下拉列表';
      if (!wrap.hidden) $('cfgModelManual').focus();
      refreshStartState();
    });
    $('cfgModelManual').addEventListener('input', function () {
      saveModelChoice();
      refreshStartState();
    });
    $('btnQueryModels').addEventListener('click', function () { queryModels(false); });

    $('loginForm').addEventListener('submit', doLogin);
    $('btnLogout').addEventListener('click', doLogout);

    wireUpload('answer', 'dropAnswer', 'fileAnswer');
    wireUpload('ref', 'dropRef', 'fileRef');
    document.querySelectorAll('.file-info .remove').forEach(function (btn) {
      btn.addEventListener('click', function () { clearUpload(btn.getAttribute('data-target')); });
    });

    $('btnTestApi').addEventListener('click', async function () {
      var cfg = readConfig();
      var msg = $('testApiMsg');
      $('btnTestApi').disabled = true;
      msg.textContent = '测试中…';
      try {
        var reply = await AIG.ai.testConnection(cfg);
        msg.textContent = '连接正常，模型回复：' + reply;
      } catch (e) {
        msg.textContent = '失败：' + (e && e.message ? e.message : e);
      } finally {
        $('btnTestApi').disabled = false;
      }
    });

    $('btnStart').addEventListener('click', function () { runPipeline(false); });
    $('btnDemo').addEventListener('click', function () { runPipeline(true); });
    $('btnDownload').addEventListener('click', download);
    $('btnCopySummary').addEventListener('click', copySummary);
    $('btnRestart').addEventListener('click', restart);
    $('btnDismissError').addEventListener('click', function () { $('errorCard').style.display = 'none'; });

    $('modalClose').addEventListener('click', closeModal);
    $('pageModal').addEventListener('click', function (e) { if (e.target === $('pageModal')) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

    refreshStartState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();