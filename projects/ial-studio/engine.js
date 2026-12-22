import { signature } from './manifest.js'

const db = new Promise((resolve, reject) => {
  const req = indexedDB.open('ial-studio-v1', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('bank')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
export async function saved(file) {
  const conn = await db
  return new Promise((resolve, reject) => {
    const txn = conn.transaction(
        'bank',
        file === undefined ? 'readonly' : 'readwrite',
      ),
      store = txn.objectStore('bank')
    const op =
      file === undefined
        ? store.get('active')
        : file === null
          ? store.delete('active')
          : store.put(file, 'active')
    txn.oncomplete = () => resolve(op.result)
    txn.onabort = () => reject(txn.error)
  })
}
async function digest(data) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('')
}
let container, offset, files
export async function openBank(file) {
  const size = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(
    0,
    true,
  )
  if (size > 8000000) throw Error('文件格式无效')
  const bytes = await file.slice(4, size + 4).arrayBuffer()
  if ((await digest(bytes)) !== signature) throw Error('题库版本不匹配')
  const data = JSON.parse(new TextDecoder().decode(bytes))
  const [start, len] = data.files.at(-1)
  if (file.size !== size + 4 + start + len) throw Error('题库不完整')
  container = file
  offset = size + 4
  files = data.files
  return data.bank
}
// Same-origin Caddy route, authenticated on navigation. Read only the requested
// slices; never fall back to buffering the entire bank if Range is unavailable.
export async function openCloudBank() {
  const file = {
    size: 0,
    slice(start, end) {
      return {
        async arrayBuffer() {
          const response = await fetch('./IAL-Maths.ial', {
            headers: { Range: `bytes=${start}-${end - 1}` },
            cache: 'no-store',
            credentials: 'same-origin',
            redirect: 'error',
          })
          const range = response.headers.get('Content-Range') || ''
          const [span, total] = range.split('/')
          if (
            response.status !== 206 ||
            span !== `bytes ${start}-${end - 1}` ||
            !Number.isSafeInteger(Number(total)) ||
            (file.size && file.size !== Number(total))
          ) {
            await response.body?.cancel()
            throw Error('无法读取云端题库，请重新登录')
          }
          file.size = Number(total)
          const data = await response.arrayBuffer()
          if (data.byteLength !== end - start) throw Error('题库分段不完整')
          return data
        },
      }
    },
  }
  return openBank(file)
}
const samples = [
  [
    'P1.5',
    '不定积分',
    'Integration',
    4,
    'Find the integral of 6x² − 4x + 7 with respect to x.',
    '2x³ − 2x² + 7x + C.',
    'Award one mark for each term and one for the constant.',
  ],
  [
    'P1.2',
    '直线与坐标',
    'Coordinate geometry',
    4,
    'Find the line through (2, 5) perpendicular to y = 2x − 1.',
    'Gradient = −1/2.  Use y − 5 = −(x − 2)/2.',
    'The equation is x + 2y = 12.',
  ],
  [
    'P1.4',
    '导数与切线',
    'Differentiation',
    5,
    'The curve has equation y = x³ − 3x.',
    'Find the tangent at x = 2.',
    'dy/dx = 3x² − 3.  At (2, 2), the gradient is 9.',
    'Hence y = 9x − 16.',
  ],
  [
    'P1.1',
    '代数与函数',
    'Algebra and functions',
    3,
    'Solve x² − 7x + 10 = 0 by factorisation.',
    '(x − 5)(x − 2) = 0.',
    'Hence x = 5 or x = 2.',
  ],
  [
    'P1.3',
    '三角与弧度',
    'Trigonometry',
    4,
    'A sector has radius 6 cm and arc length 9 cm.',
    'Find its angle in radians and its area.',
    'The angle is 9/6 = 1.5 radians.',
    'Area = 6² × 1.5 / 2 = 27 cm².',
  ],
  [
    'P1.1',
    '代数与函数',
    'Algebra and functions',
    4,
    'Write x² + 8x + 11 in completed square form.',
    'State the minimum value.',
    'x² + 8x + 11 = (x + 4)² − 5.',
    'The minimum is −5 at x = −4.',
  ],
]
export function demo() {
  const labels = {},
    units = {},
    topics = {}
  const qs = samples.map(([key, label, en, m, ...lines], i) => {
    labels[key] = label
    units[key] = en
    return {
      id: 'demo-' + i,
      n: i + 1,
      u: 'P1',
      date: '原创示例',
      v: '',
      m,
      tags: [key],
      level: m < 5 ? '基础' : '中等',
      text: lines.join(' '),
      clips: [[]],
      sheets: [],
      ms: [1, 1],
      answer: [[1]],
      pages: 1,
      ok: true,
      check: '示例解答',
      signals: [],
      issues: [],
      msTotals: [],
      lines,
    }
  })
  return { qs, labels, units, topics }
}
let lib
const docs = new Map()
async function getDoc(id) {
  if (!docs.has(id)) {
    const [start, len, hash] = files[id],
      data = await container
        .slice(offset + start, offset + start + len)
        .arrayBuffer()
    if ((await digest(data)) !== hash) throw Error('卷文件校验失败')
    lib ??= await import('./vendor/pdf.min.js')
    lib.GlobalWorkerOptions.workerSrc = new URL(
      './vendor/pdf.worker.min.js',
      import.meta.url,
    ).href
    const doc = await lib.getDocument({
      data,
      isEvalSupported: false,
      useSystemFonts: true,
    }).promise
    docs.set(id, doc)
    if (docs.size > 5) {
      const oldest = docs.keys().next().value
      await docs.get(oldest).destroy()
      docs.delete(oldest)
    }
  }
  return docs.get(id)
}
function sheet(w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w)
  canvas.height = Math.ceil(h)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'black'
  return ctx
}
async function draw(q, kind, n, scale) {
  const question = kind === 'q' || kind === 'page'
  if (q.lines) {
    const lines = question ? q.lines.slice(0, -2) : q.lines.slice(-2),
      ctx = sheet(1400, 270)
    ctx.font = '42px Georgia'
    lines.forEach((line, i) => ctx.fillText(line, 55, 85 + i * 82, 1280))
    return ctx.canvas
  }
  let num = n,
    box
  if (kind === 'q') {
    if (n < q.clips.length) {
      const [j, ...rect] = q.clips[n]
      num = j + 1
      box = rect
    } else num = q.sheets[n - q.clips.length] + 1
  } else if (kind === 'answer') {
    const [j, y, b] = q.answer[n]
    num = j
    box = [0, y, null, b]
  }
  const doc = await getDoc(2 * q.i + (question ? 0 : 1)),
    pg = await doc.getPage(num),
    v = pg.getViewport({ scale })
  let [x, y, r, b] = box || [0, 0, null, v.height / scale]
  r ??= v.width / scale
  const ctx = sheet((r - x) * scale, (b - y) * scale)
  await pg.render({
    canvasContext: ctx,
    viewport: v,
    transform: [1, 0, 0, 1, -x * scale, -y * scale],
  }).promise
  if (kind === 'q') {
    const { items } = await pg.getTextContent()
    ctx.fillStyle = 'white'
    for (const item of items) {
      if (!item.str) continue
      const [, , , , left, base] = lib.Util.transform(
        v.transform,
        item.transform,
      )
      if (/^_{25,}$/.test(item.str.trim()))
        ctx.fillRect(
          left - x * scale - 1,
          base - y * scale - scale,
          item.width * scale + 2,
          5 * scale,
        )
      if (item.str.trim() === 'Leave' && left / scale > r - 34)
        ctx.fillRect(left - (x + 12) * scale, 0, 50 * scale, ctx.canvas.height)
    }
  }
  return ctx.canvas
}
// Serial rendering keeps the source-document cache bounded on mobile browsers.
let pending = Promise.resolve()
export function render(q, kind, n, scale, preview) {
  // A filter change may detach hundreds of queued thumbnails. Export jobs
  // have no preview element and must always run, independent of navigation.
  const result = pending.then(() => {
    if (preview && !preview.isConnected) return null
    return draw(q, kind, n, scale)
  })
  pending = result.catch(() => {})
  return result
}
export async function buildPdf(items, state, teacher, progress) {
  const doc = await PDFLib.PDFDocument.create()
  doc.setTitle(state.title || 'IAL Mathematics')
  let page, y
  const text = (str, x, top, size = 10) =>
    page.drawText(str, {
      x,
      y: 842 - top,
      size,
      color: PDFLib.rgb(0.09, 0.17, 0.26),
    })
  async function add(canvas, x, top, w, h) {
    const data = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.94),
    )
    const image = await doc.embedJpg(await data.arrayBuffer())
    page.drawImage(image, { x, y: 842 - top - h, width: w, height: h })
  }
  async function fresh() {
    page = doc.addPage([595, 842])
    y = 54
    text('IAL   /   MATHEMATICS', 38, 32)
    text(teacher ? 'TEACHER EDITION' : 'STUDENT EDITION', 452, 32, 9)
    if (doc.getPageCount() === 1) {
      const ctx = sheet(1557, 95)
      ctx.font = 'bold 62px sans-serif'
      ctx.fillText(state.title || 'IAL Mathematics', 0, 70, 1550)
      await add(ctx.canvas, 38, 48, 519, 32)
      text(
        `${items.length} questions    /    ${items.reduce((s, q) => s + q.m, 0)} marks`,
        390,
        99,
      )
      if (!teacher)
        text('Name:                                      Date:', 38, 99)
      y = 116
    }
  }
  for (const [i, q] of items.entries()) {
    progress(i + 1)
    await fresh()
    const ref = `${String(i + 1).padStart(2, '0')}    ${q.u}   /   ${q.lines ? 'Sample' : q.date + q.v}   /   Q${q.n}`
    const parts = Array.from(
      { length: q.clips.length + q.sheets.length },
      (_, j) => ['q', j],
    )
    if (teacher) {
      const range = state.ranges[q.id]
      if (!range && q.ok) q.answer.forEach((_, j) => parts.push(['answer', j]))
      else {
        const [a, b] = range || q.ms
        for (let j = a; j <= b; j++) parts.push(['ms', j])
      }
    }
    for (const [kind, j] of parts) {
      const ans = kind !== 'q',
        canvas = await render(q, kind, j, ans ? 2.5 : 3)
      const aspect = canvas.width / canvas.height
      let h = Math.min(519 / aspect, 715)
      if (y > 120 && 798 - y - 24 < h * (ans ? 0.8 : 1)) await fresh()
      h = Math.min(h, 798 - y - 24)
      const w = h * aspect
      text(
        ans
          ? `MARK SCHEME   /   ${ref}${q.ok ? '' : '    CHECK MARKS'}`
          : `${ref}     /     ${q.m} marks`,
        38,
        y + 11,
        10,
      )
      y += 21
      await add(canvas, (595 - w) / 2, y, w, h)
      y += h + 12
    }
  }
  doc.getPages().forEach((p, i) => {
    page = p
    text('International Advanced Level Mathematics', 38, 820, 8)
    text(`${i + 1} / ${doc.getPageCount()}`, 494, 820, 9)
  })
  return new Blob([await doc.save()], { type: 'application/pdf' })
}
