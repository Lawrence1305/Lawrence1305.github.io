/**
 * AI Grader · ai.js
 * API 配置持久化 + OpenAI 兼容视觉模型调用 + 批改 JSON 的解析与规范化。
 * 全局命名空间：window.AIG.ai
 */
(function () {
  'use strict';
  window.AIG = window.AIG || {};

  var STORAGE_KEY = 'ai-grader-config-v1';

  var DEFAULTS = {
    baseUrl: '',
    apiKey: '',
    model: '',
    renderWidth: 1600,
    timeoutSec: 600,
    maxTokens: 0
  };

  /**
   * 本地默认配置（js/config.local.json）：仅本机存在，
   * 已加入 .gitignore 与 copy-projects 跳过名单，不入库、不进 dist。
   * 部署环境里该文件不存在，fetch 404 静默回退为空。
   * 优先级：内置默认 < 本地默认 < 用户在界面保存的 localStorage。
   */
  var localDefaults = {};
  var proxyActive = false;
  var hostedInfo = null; // 私密托管模式：服务器持钥，浏览器只拿会话 Cookie

  /**
   * 同源代理探测：tools/serve.mjs 提供 /llm-proxy/ping。
   * 部分端点（如阿里云 Token Plan）不返回 CORS 头，浏览器直连必失败；
   * 检测到本地代理时自动改走同源转发。纯静态部署探测失败则回退直连。
   * 校验 JSON 标记，避免把 SPA 主机的 200 兜底页误判为代理。
   */
  var ready = Promise.all([
    fetch('js/config.local.json')
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; }),
    fetch('llm-proxy/ping')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return Boolean(j && j.proxy === 'ai-grader'); })
      .catch(function () { return false; }),
    fetch('/api/grader/session')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return (j && j.hosted) ? j : null; })
      .catch(function () { return null; })
  ]).then(function (res) {
    localDefaults = (res[0] && typeof res[0] === 'object') ? res[0] : {};
    proxyActive = res[1];
    hostedInfo = res[2];
  });

  function hasLocalDefaults() {
    return Boolean(localDefaults.apiKey || localDefaults.baseUrl || localDefaults.model);
  }

  function proxyAvailable() { return proxyActive; }

  function hosted() { return hostedInfo; }
  function mode() { return hostedInfo ? 'hosted' : (proxyActive ? 'proxy' : 'direct'); }

  async function refreshSession() {
    try {
      var r = await fetch('/api/grader/session');
      if (r.ok) {
        var j = await r.json();
        if (j && j.hosted) hostedInfo = j;
      }
    } catch (e) { /* ignore */ }
    return hostedInfo;
  }

  async function login(username, password) {
    var r = await fetch('/api/grader/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username, password: password })
    });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.error || ('登录失败 HTTP ' + r.status));
    await refreshSession();
    return j;
  }

  async function logout() {
    try { await fetch('/api/grader/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
    await refreshSession();
  }

  /** 查询可用模型列表：托管走服务器；本地走代理或直连 */
  async function fetchModels(cfg) {
    var resp;
    if (hostedInfo) {
      var mh = {};
      if (cfg.apiKey && cfg.baseUrl) {
        mh['x-upstream-base'] = String(cfg.baseUrl).trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
        mh.Authorization = 'Bearer ' + cfg.apiKey;
      }
      resp = await fetch('/api/grader/models', { headers: mh });
    } else {
      var endpoint = normalizeEndpoint(cfg.baseUrl).replace(/\/chat\/completions$/, '/models');
      var headers = { Authorization: 'Bearer ' + cfg.apiKey };
      var url = endpoint;
      if (proxyActive) { url = 'llm-proxy'; headers['x-target-url'] = endpoint; }
      resp = await fetch(url, { headers: headers });
    }
    if (!resp.ok) {
      var detail = '';
      try { detail = (await resp.text()).slice(0, 300); } catch (e) { /* ignore */ }
      throw new Error('模型列表查询失败 HTTP ' + resp.status + '：' + detail);
    }
    var j = await resp.json();
    var list = Array.isArray(j.data) ? j.data : (Array.isArray(j.models) ? j.models : []);
    var ids = list.map(function (m) { return typeof m === 'string' ? m : (m && m.id ? m.id : ''); })
      .filter(Boolean);
    return ids.sort();
  }

  function loadConfig() {
    var stored = {};
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) stored = JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return Object.assign({}, DEFAULTS, localDefaults, stored);
  }

  function saveConfig(cfg) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg)); } catch (e) { /* 隐私模式等场景忽略 */ }
  }

  /** 把用户填的 base 规整成完整的 chat/completions 端点 */
  function normalizeEndpoint(base) {
    var b = String(base || '').trim().replace(/\/+$/, '');
    if (!b) throw new Error('请先填写接口地址（Base URL）。');
    if (/\/chat\/completions$/.test(b)) return b;
    return b + '/chat/completions';
  }

  var SYSTEM_PROMPT = [
    '你是一位经验丰富、严谨细致的阅卷老师，擅长批改含手写内容的数学、物理等理科作答。',
    '你会收到学生作答的逐页图片（可能包含手写内容），以及可选的参考答案逐页图片。图片前都有文字标明它是哪一份文件的第几页。',
    '',
    '任务：',
    '1. 仔细阅读每一页作答图片，识别题目与学生的作答过程（包括手写）。',
    '2. 若提供了参考答案，以参考答案为准划分评分点；若未提供，请你先独立、正确地解出每道题，再据此划分评分点并判断学生作答是否正确。',
    '3. 按标准考试评分标准的粒度拆分评分点（例如方法分 M1、结果分 A1 分步给分），每个评分点单独判分，允许部分分。每道题都必须列出，即使全对。',
    '4. 对每个评分点，指出它对应学生作答的哪一页（page，从 1 开始），并给出在该页上打勾的位置 mark：归一化坐标，左上角为 (0,0)，右下角为 (1,1)。位置应紧邻学生该步骤作答的右侧或附近空白处，不要遮挡手写内容。',
    '5. correct 表示该评分点是否完全答对（拿满分）。对未拿满分的评分点，必须填写：error（错误在哪里）、approach（正确的思路）、correction（应该如何订正）。这些字段可以包含 LaTeX：行内公式用 $...$，独立公式用 $$...$$。完全答对的评分点这三个字段留空字符串。',
    '   公式书写规范（必须遵守，否则渲染错位或断行）：所有数学内容（变量、数字表达式、希腊字母、上下标、分数、导数记号）一律写进行内 $...$；desc/error/approach/correction 中禁止使用 $$...$$ 与 \\[...\\] 展示型公式（会把句子撕成竖排碎片并导致页面截断）；严禁在普通文本里混用 Unicode 数学字符（如 r²、½、π、×、−）；行内分数用 \\frac，不要用 \\dfrac；不要嵌套超过两层的复杂结构；中文一律放在数学模式之外；导数写 \\frac{dS}{dt} 或 S\'，不要用 unicode 撇号；句子内部不要插入换行符，每个字段写成连续的一段话。',
    '   语言规则：error（错误分析）与 approach（正确思路）一律用中文讲解；correction（订正建议）按题型区分——定义题、文字描述题等需要英文书面作答的题目，correction 必须直接给出按参考答案应当写出的英文原文（词、短语或完整句子，即英文模范答案），不得写成中文翻译；计算题、证明题或中文作答题的 correction 用中文（公式仍用 LaTeX）。desc 用中文描述评分点。',
    '6. 写一段总结性评语 summary：纯文字、客观且带有鼓励，指出主要问题与改进方向。严禁出现任何数学公式、LaTeX、$ 或反斜杠符号；不要在评语里写得分率或总分（系统会自动计算并展示）。',
    '',
    '只输出一个 JSON 对象，不要输出任何其他文字、解释或代码块标记。JSON 结构如下：',
    '{',
    '  "questions": [',
    '    {',
    '      "id": "Q1",',
    '      "title": "第1题（可附题目简述）",',
    '      "points": [',
    '        {',
    '          "id": "Q1-1",',
    '          "desc": "评分点说明，可含 $LaTeX$",',
    '          "maxScore": 2,',
    '          "awarded": 2,',
    '          "correct": true,',
    '          "page": 1,',
    '          "mark": { "x": 0.82, "y": 0.35 },',
    '          "error": "",',
    '          "approach": "",',
    '          "correction": ""',
    '        }',
    '      ]',
    '    }',
    '  ],',
    '  "summary": "纯文字总结评语"',
    '}'
  ].join('\n');

  function buildUserContent(answerImages, refImages) {
    var content = [];
    var hasRef = refImages && refImages.length > 0;
    content.push({
      type: 'text',
      text: hasRef
        ? '下面是学生作答（共 ' + answerImages.length + ' 页）与参考答案（共 ' + refImages.length + ' 页）。请按要求批改并只输出 JSON。'
        : '下面是学生作答（共 ' + answerImages.length + ' 页）。本次没有参考答案，请你先独立正确解题，再按要求批改并只输出 JSON。'
    });
    answerImages.forEach(function (img, i) {
      content.push({ type: 'text', text: '【作答 第' + (i + 1) + '页】' });
      content.push({ type: 'image_url', image_url: { url: img } });
    });
    if (hasRef) {
      refImages.forEach(function (img, i) {
        content.push({ type: 'text', text: '【参考答案 第' + (i + 1) + '页】' });
        content.push({ type: 'image_url', image_url: { url: img } });
      });
    }
    return content;
  }

  function buildBody(cfg, messages) {
    var body = {
      model: cfg.model,
      messages: messages,
      temperature: 0.2,
      stream: false
    };
    if (cfg.maxTokens && Number(cfg.maxTokens) > 0) body.max_tokens = Number(cfg.maxTokens);
    return body;
  }

  async function postChat(cfg, body) {
    var endpoint = normalizeEndpoint(cfg.baseUrl);
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, (Number(cfg.timeoutSec) || 600) * 1000);
    var headers = { 'Content-Type': 'application/json' };
    // 让服务器/代理的上游超时跟随本端设置，避免大试卷被中间层提前掐断
    headers['x-timeout-ms'] = String((Number(cfg.timeoutSec) || 600) * 1000);
    var reqUrl;
    if (hostedInfo) {
      // 私密托管：会话 Cookie 鉴权。默认密钥在服务器侧注入；
      // 用户选了自定义接口时，带上 x-upstream-base + 自己的 Key，
      // 由服务器校验（https 公网）后转发，避开浏览器 CORS。
      reqUrl = '/api/grader/chat';
      if (cfg.apiKey && cfg.baseUrl) {
        headers['x-upstream-base'] = String(cfg.baseUrl).trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
        headers.Authorization = 'Bearer ' + cfg.apiKey;
      }
    } else {
      headers.Authorization = 'Bearer ' + cfg.apiKey;
      reqUrl = endpoint;
      if (proxyActive) {
        reqUrl = 'llm-proxy';
        headers['x-target-url'] = endpoint;
      }
    }
    var resp;
    try {
      resp = await fetch(reqUrl, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: controller.signal
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('请求超时（' + cfg.timeoutSec + ' 秒）。可在高级设置里调大超时，或降低渲染宽度。');
      var hint = hostedInfo
        ? '托管服务不可达，请稍后重试或联系站点管理员。'
        : (proxyActive
          ? '本地代理不可用，请确认是用 node tools/serve.mjs 启动的服务。'
          : '该接口可能不允许浏览器跨域（CORS）。请改用本地服务启动：node projects/AI_Grader/tools/serve.mjs，会自动走同源代理。');
      throw new Error('网络请求失败：' + (e && e.message ? e.message : e) + '。' + hint);
    } finally {
      clearTimeout(timer);
    }
    if (!resp.ok) {
      var detail = '';
      try { detail = (await resp.text()).slice(0, 600); } catch (e) { /* ignore */ }
      throw new Error('接口返回 HTTP ' + resp.status + '：' + detail);
    }
    var data = await resp.json();
    var msg = data && data.choices && data.choices[0] && data.choices[0].message;
    var text = msg && (typeof msg.content === 'string'
      ? msg.content
      : Array.isArray(msg.content)
        ? msg.content.map(function (p) { return p && p.text ? p.text : ''; }).join('')
        : '');
    if (!text) throw new Error('接口没有返回文本内容：' + JSON.stringify(data).slice(0, 400));
    return text;
  }

  /** 从模型输出里提取 JSON（容忍代码块包裹与前后杂讯） */
  function extractJson(text) {
    var t = String(text || '').trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    var start = t.indexOf('{');
    var end = t.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) throw new Error('输出里找不到 JSON 对象。');
    return JSON.parse(t.slice(start, end + 1));
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function num(v, fallback) { var n = Number(v); return isFinite(n) ? n : fallback; }
  function str(v) { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }

  /** 展示型定界符统一降级为行内：即使模型不守规范，也不产生块级断行 */
  function toInlineMath(s) {
    return str(s)
      .replace(/\\\[([\s\S]*?)\\\]/g, function (m, x) { return '$' + x + '$'; })
      .replace(/\\\(([\s\S]*?)\\\)/g, function (m, x) { return '$' + x + '$'; })
      .replace(/\$\$([\s\S]*?)\$\$/g, function (m, x) { return '$' + x + '$'; });
  }

  /** 规范化批改结果：补齐缺省、夹取坐标与页码、重算 correct */
  function normalizeGrading(raw, pageCount) {
    if (!raw || !Array.isArray(raw.questions)) throw new Error('JSON 缺少 questions 数组。');
    var questions = raw.questions.map(function (q, qi) {
      var points = (Array.isArray(q.points) ? q.points : []).map(function (p, pi) {
        var maxScore = Math.max(0, num(p.maxScore, 1));
        var awarded = clamp(num(p.awarded, 0), 0, maxScore);
        var mark = p.mark && typeof p.mark === 'object' ? p.mark : {};
        return {
          id: str(p.id) || ('Q' + (qi + 1) + '-' + (pi + 1)),
          desc: toInlineMath(p.desc) || '评分点 ' + (pi + 1),
          maxScore: maxScore,
          awarded: awarded,
          correct: maxScore > 0 ? awarded >= maxScore : Boolean(p.correct),
          page: clamp(Math.round(num(p.page, 1)), 1, Math.max(1, pageCount)),
          mark: {
            x: clamp(num(mark.x, 0.9), 0.02, 0.97),
            y: clamp(num(mark.y, 0.1 + pi * 0.06), 0.03, 0.96)
          },
          error: toInlineMath(p.error),
          approach: toInlineMath(p.approach),
          correction: toInlineMath(p.correction)
        };
      });
      return {
        id: str(q.id) || ('Q' + (qi + 1)),
        title: toInlineMath(q.title) || ('第' + (qi + 1) + '题'),
        points: points
      };
    }).filter(function (q) { return q.points.length > 0; });
    if (!questions.length) throw new Error('JSON 里没有任何评分点。');
    return { questions: questions, summary: str(raw.summary) };
  }

  function computeTotals(grading) {
    var earned = 0, total = 0, count = 0, correctCount = 0;
    grading.questions.forEach(function (q) {
      q.points.forEach(function (p) {
        earned += p.awarded;
        total += p.maxScore;
        count += 1;
        if (p.correct) correctCount += 1;
      });
    });
    var rate = total > 0 ? earned / total : 0;
    return {
      earned: Math.round(earned * 100) / 100,
      total: Math.round(total * 100) / 100,
      count: count,
      correctCount: correctCount,
      rate: rate,
      rateText: (Math.round(rate * 1000) / 10) + '%'
    };
  }

  /** 评语兜底清洗：确保纯文字（去掉 LaTeX 定界符与命令） */
  function plainSummary(text) {
    var t = str(text);
    t = t.replace(/\$\$([\s\S]*?)\$\$/g, '$1').replace(/\$([^$]*)\$/g, '$1');
    t = t.replace(/\\\(([\s\S]*?)\\\)/g, '$1').replace(/\\\[([\s\S]*?)\\\]/g, '$1');
    t = t.replace(/\\[a-zA-Z]+/g, '').replace(/[{}$]/g, '');
    return t.replace(/[ \t]+\n/g, '\n').trim();
  }

  /**
   * 主调用：发送图片 → 拿 JSON → 规范化。
   * JSON 解析失败时自动追加一轮“修复”请求。
   */
  async function callGrading(cfg, answerImages, refImages, pageCount, onLog) {
    var log = onLog || function () {};
    if (!cfg.model) throw new Error('请先填写模型名称。');
    if (!hostedInfo && !cfg.apiKey) throw new Error('请先填写 API Key。');
    if (hostedInfo && !hostedInfo.loggedIn) throw new Error('请先登录。');
    if (hostedInfo && !cfg.apiKey && cfg.baseUrl && cfg.baseUrl !== hostedInfo.baseUrl) {
      throw new Error('自定义接口需要填写对应的 API Key。');
    }
    var messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserContent(answerImages, refImages) }
    ];
    log('发送批改请求：作答 ' + answerImages.length + ' 页' + (refImages && refImages.length ? '，参考答案 ' + refImages.length + ' 页' : '，无参考答案（AI 自行判题）') + '…');
    var text = await postChat(cfg, buildBody(cfg, messages));
    var raw;
    try {
      raw = extractJson(text);
    } catch (e) {
      log('首次输出不是合法 JSON（' + e.message + '），请求模型修复…');
      messages.push({ role: 'assistant', content: text });
      messages.push({
        role: 'user',
        content: '上面的输出不是合法 JSON（' + e.message + '）。请重新输出，只输出一个符合要求的 JSON 对象，不要任何其他文字。'
      });
      text = await postChat(cfg, buildBody(cfg, messages));
      raw = extractJson(text);
    }
    var grading = normalizeGrading(raw, pageCount);
    var totals = computeTotals(grading);
    log('批改完成：' + grading.questions.length + ' 道题，' + totals.count + ' 个评分点，答对 ' + totals.correctCount + ' 个，得分 ' + totals.earned + '/' + totals.total + '。');
    return grading;
  }

  /** 连接测试：一次最小的纯文本请求 */
  async function testConnection(cfg) {
    if (!cfg.model) throw new Error('请先填写模型名称。');
    var text = await postChat(cfg, buildBody(cfg, [
      { role: 'user', content: '请只回复两个字：正常' }
    ]));
    return text.trim().slice(0, 40);
  }

  window.AIG.ai = {
    ready: ready,
    hasLocalDefaults: hasLocalDefaults,
    proxyAvailable: proxyAvailable,
    hosted: hosted,
    mode: mode,
    refreshSession: refreshSession,
    login: login,
    logout: logout,
    fetchModels: fetchModels,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    normalizeEndpoint: normalizeEndpoint,
    callGrading: callGrading,
    testConnection: testConnection,
    normalizeGrading: normalizeGrading,
    computeTotals: computeTotals,
    plainSummary: plainSummary
  };
})();