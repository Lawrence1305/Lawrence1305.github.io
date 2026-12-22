import { primaryTopic } from './topics.js'
import {
  demo,
  openBank,
  openCloudBank,
  saved,
  render,
  buildPdf,
} from './engine.js'
const $ = (id) => document.getElementById(id)
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const options = (id, label, pairs) =>
  ($(id).innerHTML =
    `<option value="">${label}</option>` +
    pairs
      .map((x) =>
        Array.isArray(x)
          ? `<option value="${x[0]}">${esc(x[1])}</option>`
          : `<option>${esc(x)}</option>`,
      )
      .join(''))
let bank,
  qs,
  map,
  filtered,
  page = 0,
  timer,
  busy = false
let state, storeKey
const save = () => {
  state.title = $('title').value
  localStorage[storeKey] = JSON.stringify(state)
}
const topicOf = (q) => state.tags[q.id]?.[0] || q.primary
const ref = (q) => `${q.u}　${q.date}${q.v} · Q${q.n}`
const review = (q) => !q.ok && !state.confirmed?.[q.id]
const notice = (s) => {
  clearTimeout(timer)
  $('toast').hidden = false
  $('toast').textContent = s
  timer = setTimeout(() => ($('toast').hidden = true), 4000)
}
const chapters = () =>
  Object.entries(bank.labels).map(([k, v]) => [k, `${k} · ${v}`])
function topics() {
  let u = $('unit').value
  options(
    'topic',
    '全部主知识点',
    chapters().filter(
      ([k]) =>
        !u ||
        (u === 'C12'
          ? ['P1', 'P2']
          : u === 'C34'
            ? ['P3', 'P4']
            : [u]
        ).includes(k.split('.')[0]),
    ),
  )
}
function filter(reset = true) {
  if (reset) page = 0
  const [u, t, y, m, l, e, s, k] = [
    'unit',
    'topic',
    'year',
    'month',
    'level',
    'edition',
    'status',
    'search',
  ].map((x) => $(x).value.trim())
  filtered = qs.filter(
    (q) =>
      (!u || q.u === u) &&
      (!t || topicOf(q) === t) &&
      (!y || q.date.startsWith(y)) &&
      (!m || q.date.endsWith(m)) &&
      (!l || q.level === l) &&
      (!e || q.old === (e === '旧考纲')) &&
      (!s || review(q) === (s === '待复核')) &&
      (!k ||
        (
          ref(q) +
          ' ' +
          q.text +
          ' ' +
          [topicOf(q), bank.labels[topicOf(q)], bank.units[topicOf(q)]].join(
            ' ',
          )
        )
          .toLowerCase()
          .includes(k.toLowerCase())),
  )
  page = Math.max(0, Math.min(page, Math.ceil(filtered.length / 10) - 1))
  $('count').textContent = filtered.length.toLocaleString() + ' 道'
  $('results').innerHTML =
    filtered
      .slice(page * 10, page * 10 + 10)
      .map((q) => {
        let on = state.ids.includes(q.id)
        return `<article class="${on ? 'selected' : ''}"><div class="bar"><strong>${ref(q)}</strong><span>${q.lines ? '示例' : q.old ? '旧考纲' : '新考纲'}　${q.level} · ${q.m} 分</span><button data-act="add" data-id="${q.id}">${on ? '✓ 已选 · 移除' : '＋ 加入试卷'}</button></div><img loading="lazy" data-id="${q.id}" data-act="view" data-image="q/${q.id}/0" alt="${ref(q)} 原题"><div class="bar"><div class="tags"><span class="tag">${topicOf(q)} ${bank.labels[topicOf(q)]}</span></div><button data-id="${q.id}" data-act="view" class="${review(q) ? 'warn' : ''}">${q.clips.length + q.sheets.length > 1 ? '多页 · ' : ''}原题与答案${review(q) ? ' · 待核' : ''} ↗</button></div></article>`
      })
      .join('') || '<div class="empty">没有匹配的题目，请调整筛选条件。</div>'
  $('position').textContent =
    `${page + 1} / ${Math.max(1, Math.ceil(filtered.length / 10))}`
  $('prev').disabled = !page
  $('next').disabled = page * 10 + 10 >= filtered.length
}
function basket() {
  const list = state.ids.map((id) => map[id])
  const n = list.filter(review).length
  $('summary').textContent = `已选 ${list.length} 题`
  $('marks').textContent = list.reduce((s, q) => s + q.m, 0) + ' 分'
  $('basket').innerHTML =
    list
      .map(
        (q, i) =>
          `<div class="item"><button data-act="view" data-id="${q.id}" class="${review(q) ? 'warn' : ''}">${i + 1}. ${ref(q)}<br>${q.m} 分 · ${bank.labels[topicOf(q)] || '待核'}</button>${['up', 'down', 'add'].map((a, j) => `<button aria-label="${['上移', '下移', '移除'][j]}第${i + 1}题" data-id="${q.id}" data-act="${a}" ${(j === 0 && !i) || (j === 1 && i === list.length - 1) ? 'disabled' : ''}>${['↑', '↓', '×'][j]}</button>`).join('')}</div>`,
      )
      .join('') ||
    '<div class="empty"><svg width="58" height="56" viewBox="0 0 58 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="15" y="7" width="31" height="42" rx="5"/><path d="M10 12L5 44l8 1M22 18h16M22 24h10M31 31v12m-6-6h12"/></svg>还没有选题<br>手动加入或从筛选结果随机抽取</div>'
  $('hint').textContent = n
    ? `有 ${n} 道评分页待复核，点击题目可调整。`
    : '教师版题后紧跟答案，长答案自动续页。'
  for (const id of ['student', 'teacher', 'clear'])
    $(id).disabled = !list.length || busy
  save()
}
function detail(q) {
  const [a, b] = state.ranges[q.id] || q.ms
  let cropped = q.ok && !state.ranges[q.id]
  $('heading').textContent = ref(q) + ' · ' + q.m + ' 分'
  $('body').innerHTML =
    `<p>主知识点：${topicOf(q)} · ${bank.labels[topicOf(q)]}。每题只归入做完整题所需的最后一个考纲章节。</p>` +
    Array.from(
      { length: q.clips.length + q.sheets.length },
      (_, j) =>
        `<img loading="lazy" data-image="q/${q.id}/${j}" alt="题目第 ${j + 1} 部分">`,
    ).join('') +
    `<details><summary>核对原卷整页（第 ${(q.clips[0][0] ?? 0) + 1} 页起）</summary><div id="original"></div></details><div class="row"><label for="tag">修正主知识点</label><select id="tag"></select></div><h3>评分标准 ${q.ok ? '' : '· 请复核'}</h3><p class="${q.ok ? '' : 'warn'}">题卷 ${q.m} 分 · ${q.check}${q.msTotals.length ? ' · 评分表提取值：' + q.msTotals.join(' / ') : ''}　${esc(q.issues.join('；'))}</p><p>${esc(q.reviewNote || (q.signals.length ? '题卷与评分表共同出现：' + q.signals.join('、') : '请对照原图核验'))}</p><div class="row"><button id="autoMs">恢复推荐范围</button><button id="fullMs">查看原评分整页</button></div><div class="row"><label>起页 <input id="a" aria-label="起页" type="number" min="1" max="${q.pages}" value="${a}"></label><label>末页 <input id="b" aria-label="末页" type="number" min="1" max="${q.pages}" value="${b}"></label><span>共 ${q.pages} 页</span><button id="apply">确认并保存</button></div><p id="feedback"></p><div id="ms"></div>`
  $('original').parentElement.ontoggle = (e) => {
    if (e.target.open)
      $('original').innerHTML = q.clips
        .map(
          ([j]) =>
            `<img data-image="page/${q.id}/${(j ?? 0) + 1}" alt="原卷页">`,
        )
        .join('')
  }
  options(
    'tag',
    '默认：' + q.primary + ' · ' + bank.labels[q.primary],
    chapters(),
  )
  $('tag').value = state.tags[q.id]?.[0] || ''
  function preview() {
    let x = +$('a').value,
      y = +$('b').value
    const valid =
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      x >= 1 &&
      y >= x &&
      y <= q.pages
    $('apply').disabled = !valid
    $('feedback').textContent = !valid
      ? '请检查起止页。'
      : cropped
        ? '按题裁切 · 与教师版一致。'
        : '整页模式 · 确认后教师版将附所选原页，可能包含相邻题。'
    $('ms').innerHTML = !valid
      ? ''
      : cropped
        ? q.answer
            .map(
              ([p], j) =>
                `<p>MS 第 ${p} 页</p><img loading="lazy" data-image="answer/${q.id}/${j}" alt="第 ${p} 页评分片段">`,
            )
            .join('')
        : Array.from(
            { length: y - x + 1 },
            (_, j) =>
              `<p>MS 第 ${x + j} 页</p><img loading="lazy" data-image="ms/${q.id}/${x + j}" alt="评分标准第 ${x + j} 页">`,
          ).join('')
  }
  $('a').oninput =
    $('b').oninput =
    $('fullMs').onclick =
      () => {
        cropped = false
        preview()
      }
  $('autoMs').onclick = () => {
    cropped = q.ok
    $('a').value = q.ms[0]
    $('b').value = q.ms[1]
    preview()
  }
  preview()
  $('apply').onclick = () => {
    if (cropped) delete state.ranges[q.id]
    else state.ranges[q.id] = [+$('a').value, +$('b').value]
    state.confirmed ??= {}
    if (!q.ok)
      state.confirmed[q.id] = confirm(
        '已核对该题评分表与分值？取消可保存设置并保留待核提示。',
      )
    if ($('tag').value) state.tags[q.id] = [$('tag').value]
    else delete state.tags[q.id]
    basket()
    filter(false)
    $('dialog').close()
    notice('已保存修正')
  }
  $('dialog').showModal()
  $('dialog').scrollTop = 0
}
async function download(teacher) {
  save()
  if (
    teacher &&
    state.ids.some((id) => review(map[id])) &&
    !confirm('部分评分表存在分值或定位疑点，将附原评分整页。仍继续导出？')
  )
    return
  busy = true
  basket()
  const btn = $(teacher ? 'teacher' : 'student'),
    old = btn.textContent
  btn.textContent = '正在排版…'
  try {
    const selection = state.ids.map((id) => map[id])
    const settings = structuredClone(state)
    const pdf = await buildPdf(
      selection,
      settings,
      teacher,
      (n) => (btn.textContent = `排版中 ${n} / ${selection.length}`),
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(pdf)
    a.download =
      (state.title || 'IAL') + (teacher ? ' - 教师版' : ' - 学生版') + '.pdf'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  } catch {
    notice('导出失败，请检查题库文件或减少选题数量。')
  } finally {
    busy = false
    btn.textContent = old
    basket()
  }
}
async function init() {
  const cloud = location.pathname.startsWith('/ial-teacher/')
  $('cloud').hidden = cloud
  $('import').hidden = cloud
  $('public').hidden = !cloud
  if (cloud) {
    $('mode').textContent = '教师题库'
    $('bankNote').textContent = '正在读取索引，选题后按需加载原卷…'
    try {
      bank = await openCloudBank()
    } catch (error) {
      $('bankTitle').textContent = '教师题库暂不可用'
      $('bankNote').textContent = '请刷新并重新登录，或返回体验版打开本地题库。'
      $('spec').disabled = true
      return
    }
  } else
    try {
      const file = await saved()
      if (file) bank = await openBank(file)
    } catch {
      notice('本机题库不可用，请重新选择文件')
    }
  const full = Boolean(bank)
  bank ??= demo()
  storeKey = full ? 'ialStudioFull' : 'ialStudioExamples'
  state = JSON.parse(
    localStorage[storeKey] || '{"ids":[],"ranges":{},"tags":{}}',
  )
  $('bankTitle').textContent = full
    ? 'Edexcel IAL 数学 · 3,791 道真题'
    : '体验题库 · 6 道原创示例'
  $('bankNote').textContent = full
    ? '已加载个人题库，PDF 在本机生成。'
    : '选择 IAL-Maths.ial 即可使用完整题库，文件不会上传。'
  $('remove').hidden = cloud || !full
  if (cloud)
    $('bankNote').textContent =
      '仅按需读取试卷。选题记录保存在本机，公共设备请使用隐私窗口并在用完后关闭。'
  document.querySelector('main').hidden = false
  for (const q of bank.qs) q.primary = primaryTopic(q)
  qs = bank.qs.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      a.old - b.old ||
      a.u.localeCompare(b.u) ||
      a.v.localeCompare(b.v) ||
      a.n - b.n,
  )
  map = Object.fromEntries(qs.map((q) => [q.id, q]))
  state.ids = state.ids.filter((x) => map[x])
  $('title').value = state.title ?? $('title').value
  delete state.lines
  delete state.spaceCm
  options(
    'unit',
    '全部单元',
    full
      ? 'P1 P2 P3 P4 FP1 FP2 FP3 M1 M2 M3 S1 S2 S3 D1 C12 C34'.split(' ')
      : ['P1'],
  )
  topics()
  options('year', '全部年份', [...new Set(qs.map((q) => q.date.slice(0, 4)))])
  options('month', '全部考季', [
    ['01', '1 月'],
    ['06', '6 月'],
    ['10', '10 月'],
  ])
  options('level', '全部难度（估）', ['基础', '中等', '困难'])
  options('edition', '新旧考纲', ['新考纲', '旧考纲'])
  options('status', '评分页定位', ['已定位', '待复核'])
  if (!full)
    for (const id of ['year', 'month', 'edition', 'status'])
      $(id).disabled = true
  $('unit').value = 'P1'
  topics()
  filter()
  basket()
  document.querySelectorAll('.filters select').forEach(
    (s) =>
      (s.onchange = () => {
        if (s.id === 'unit') topics()
        filter()
      }),
  )
  $('search').oninput = () => filter()
  $('title').oninput = save
  $('reset').onclick = () => {
    document
      .querySelectorAll('.filters select,.filters input')
      .forEach((x) => (x.value = ''))
    topics()
    filter()
  }
  $('close').onclick = () => $('dialog').close()
  $('spec').onclick = () => {
    $('heading').textContent = 'IAL 数学 · 考纲目录'
    $('body').innerHTML =
      `<p>${full ? 'IAL数学.pdf · 按完成整题所需的最后一个章节筛选，展开查看考纲细则与 PDF 页码。旧卷 C12 / C34 映射至 P1–P4。' : '当前为原创示例。完整考纲目录需导入配套题库。'}</p>` +
      chapters()
        .map(
          ([k, v]) =>
            `<details><summary>${v}　${esc(bank.units[k])}</summary>${Object.entries(
              bank.topics,
            )
              .filter(([key]) => key.startsWith(k + '.'))
              .map(([key, [p, t]]) => `<p>${key} · p.${p}　${esc(t)}</p>`)
              .join(
                '',
              )}<button data-topic="${k}">筛选本章试题</button></details>`,
        )
        .join('')
    $('dialog').showModal()
    $('dialog').scrollTop = 0
  }
  $('random').onclick = () => {
    let pool = filtered.filter((x) => !state.ids.includes(x.id)),
      n = Math.min(
        Math.floor(+$('amount').value),
        100 - state.ids.length,
        pool.length,
      )
    if (n < 1) return notice('请检查抽题数量或扩大筛选范围')
    for (let i = 0; i < n; i++)
      state.ids.push(
        pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id,
      )
    basket()
    filter(false)
    notice(`已加入 ${n} 道题`)
  }
  $('clear').onclick = () => {
    if (confirm('清空当前试卷？')) {
      state.ids = []
      basket()
      filter(false)
    }
  }
  $('student').onclick = () => download(false)
  $('teacher').onclick = () => download(true)
  for (const id of ['prev', 'next'])
    $(id).onclick = () => {
      page += id === 'prev' ? -1 : 1
      filter(false)
      window.scrollTo(0, 0)
    }
  document.addEventListener('click', (e) => {
    const { id, act, topic } = e.target.dataset
    if (topic) {
      $('dialog').close()
      $('reset').click()
      $('topic').value = topic
      filter()
      window.scrollTo(0, 0)
    }
    if (!act) return
    if (act === 'view') return detail(map[id])
    const list = state.ids,
      i = list.indexOf(id)
    if (act === 'add') {
      if (i >= 0) list.splice(i, 1)
      else if (list.length < 100) list.push(id)
      else return notice('每份试卷最多 100 道题')
      e.target.textContent = i >= 0 ? '＋ 加入试卷' : '✓ 已选 · 移除'
      e.target.closest('article')?.classList.toggle('selected', i < 0)
      if (!e.target.closest('article')) filter(false)
    } else {
      const j = i + (act === 'up' ? -1 : 1)
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    basket()
  })
}
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const img = entry.target
      observer.unobserve(img)
      const [kind, key, num] = img.dataset.image.split('/')
      if (!img.isConnected) continue
      render(map[key], kind, Number(num), 1.85, img)
        .then((canvas) => {
          if (canvas && img.isConnected) img.src = canvas.toDataURL('image/jpeg', 0.9)
        })
        .catch(() => {
          if (!img.isConnected) return
          img.alt = '预览加载失败，请检查题库文件'
          notice('未能读取该页 PDF')
        })
    }
  },
  { rootMargin: '300px' },
)
new MutationObserver((changes) => {
  for (const change of changes) {
    for (const node of change.addedNodes) {
      if (node.nodeType !== 1) continue
      if (node.matches('img[data-image]')) observer.observe(node)
      node
        .querySelectorAll('img[data-image]')
        .forEach((img) => observer.observe(img))
    }
  }
}).observe(document.body, { childList: true, subtree: true })
$('import').onclick = () => $('localFile').click()
$('localFile').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  $('import').disabled = true
  $('import').textContent = '正在导入…'
  try {
    await openBank(file)
    await saved(file)
    location.reload()
  } catch (err) {
    notice('无法导入：' + err.message)
    $('import').disabled = false
    $('import').textContent = '打开题库包'
    e.target.value = ''
  }
}
$('remove').onclick = async () => {
  if (confirm('仅移除此浏览器中的题库副本？原文件与选题记录保留。')) {
    await saved(null)
    location.reload()
  }
}
init().catch((err) => {
  console.error(err)
  $('count').textContent = '载入失败，请刷新网页'
})
