import JSZip from 'jszip'
import { IMPORT_LIMITS, ImportLimitError, assertZipWithinLimits } from '@/lib/excel/limits'
import type { ParsedSheet, RawCell, SheetImage } from '@/lib/excel/read'

// D51 — đọc .docx bug report dạng "- Field: value" (template C, ovstem C1–C3) thành MỘT bảng thô:
// dòng 0 = tên trường (theo thứ tự gặp), mỗi bug một dòng; ảnh nhúng gắn vào dòng của bug chứa nó.
// Sau đó đi qua đúng wizard import Excel (map cột → map giá trị → preview → commit).

export type DocxPara = { kind: 'p'; text: string; heading: boolean; list: boolean; images: string[] }
export type DocxTable = { kind: 'tbl'; rows: string[][]; images: string[] }
export type DocxNode = DocxPara | DocxTable

const IMG_MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

function decode(s: string) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&')
}

/** Chữ của một đoạn: w:t, tab, xuống dòng mềm; bỏ chữ đã xoá (w:delText) và trường ẩn. */
function paraText(xml: string) {
  let out = ''
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\/>/g
  for (let m; (m = re.exec(xml)); ) {
    if (m[1] !== undefined) out += decode(m[1])
    else if (m[0].startsWith('<w:tab')) out += '\t'
    else out += '\n'
  }
  return out.replace(/ /g, ' ')
}

function paraImages(xml: string) {
  return [...xml.matchAll(/<a:blip\b[^>]*\br:embed="([^"]+)"/g)].map((m) => m[1])
}

function isHeading(pXml: string) {
  const style = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(pXml)?.[1] ?? ''
  return /^(heading|title|ti[eê]u)/i.test(style) || /^Heading\d/i.test(style)
}

/** Cắt các phần tử con trực tiếp của w:body (đoạn / bảng) theo thứ tự, xử lý bảng lồng nhau. */
export function parseDocumentXml(xml: string): DocxNode[] {
  const body = /<w:body>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? ''
  const nodes: DocxNode[] = []
  // phần tử con trực tiếp: <w:p …>…</w:p> | <w:p/> | <w:tbl>…</w:tbl> (bảng có thể lồng nhau)
  const open = /<w:p(?=[\s>/])|<w:tbl>/g
  let i = 0
  while (i < body.length) {
    open.lastIndex = i
    const m = open.exec(body)
    if (!m) break
    if (m[0] === '<w:tbl>') {
      const tagRe = /<w:tbl>|<\/w:tbl>/g
      tagRe.lastIndex = m.index
      let depth = 0
      let end = -1
      for (let t; (t = tagRe.exec(body)); ) {
        depth += t[0] === '<w:tbl>' ? 1 : -1
        if (depth === 0) {
          end = t.index + t[0].length
          break
        }
      }
      if (end < 0) break
      const tbl = body.slice(m.index, end)
      const rows = [...tbl.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)].map((r) =>
        [...r[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((c) =>
          [...c[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map((pp) => paraText(pp[0])).join('\n').trim(),
        ),
      )
      nodes.push({ kind: 'tbl', rows, images: paraImages(tbl) })
      i = end
      continue
    }
    const tagEnd = body.indexOf('>', m.index)
    if (tagEnd < 0) break
    if (body[tagEnd - 1] === '/') {
      i = tagEnd + 1 // <w:p/> rỗng
      continue
    }
    const end = body.indexOf('</w:p>', tagEnd)
    if (end < 0) break
    const pXml = body.slice(m.index, end + 6)
    nodes.push({ kind: 'p', text: paraText(pXml), heading: isHeading(pXml), list: /<w:numPr>/.test(pXml), images: paraImages(pXml) })
    i = end + 6
  }
  return nodes
}

/** "- Steps: mở trang" → { label: 'Steps', value: 'mở trang' }. Nhãn ngắn (≤ 6 từ), bắt đầu bằng chữ. */
export function fieldLine(text: string): { label: string; value: string } | null {
  const m = /^\s*(?:[-•*–·▪●○◦]\s*)?([\p{L}][\p{L}\p{N} ()/._&+-]{0,59}?)\s*[:：]\s*([\s\S]*)$/u.exec(text)
  if (!m) return null
  const label = m[1].trim()
  if (label.split(/\s+/).length > 6) return null
  // "http://…" / "Lưu ý: …"? — chặn URL bị cắt ở "http:"
  if (/^https?$/i.test(label)) return null
  // "Bước 1: …" / "Step 2: …" là một bước trong giá trị nhiều dòng, không phải trường
  if (/^(b[uư][oớ]c|step|l[aầ]n)\s*\d+$/i.test(label)) return null
  return { label, value: m[2].trim() }
}

/** Dòng đánh dấu bắt đầu bug: "Bug 3", "Bug #3:", "Lỗi 12 - …", "Issue 4." */
const BUG_HEADER = /^\s*(?:bug|l[oỗ]i|issue|defect)\s*#?\s*\d+\s*(?:[:.)\-–—]\s*)?/i

type Block = { title: string; fields: Map<string, string>; images: string[] }

/**
 * Gom các nút thành bug. Ranh giới bug: đoạn Heading, dòng "Bug N…", bảng 2 cột (mỗi bảng một bug),
 * hoặc một trường đã có trong bug hiện tại xuất hiện lại. Nội dung trước bug đầu tiên (lời mở đầu) bị bỏ.
 */
export function groupBlocks(nodes: DocxNode[]): { labels: string[]; blocks: Block[] } {
  // File có tiêu đề bug (Heading / "Bug N") → mọi thứ trước tiêu đề đầu tiên là phần mở đầu (người test, ngày…) → bỏ.
  const firstHeader = nodes.findIndex((n) => n.kind === 'p' && n.text.trim() && (n.heading || BUG_HEADER.test(n.text.trim())))
  if (firstHeader > 0) nodes = nodes.slice(firstHeader)
  const labels: string[] = []
  const canon = new Map<string, string>() // lower → nhãn hiển thị đầu tiên
  const blocks: Block[] = []
  // imgs: số ảnh đã gom từ lúc đặt trường cuối — "Evidence:" rỗng + ảnh coi như đã có giá trị
  // multi: trường cuối bắt đầu rỗng ("- Steps :") → các dòng sau là giá trị nhiều dòng cho tới trường kế tiếp
  const st: { cur: Block | null; last: string | null; imgs: number; multi: boolean } = { cur: null, last: null, imgs: 0, multi: false }

  const label = (raw: string) => {
    const shown = raw.replace(/\s+/g, ' ')
    const k = shown.toLowerCase()
    if (!canon.has(k)) {
      canon.set(k, shown)
      labels.push(shown)
    }
    return canon.get(k)!
  }
  const start = (title = ''): Block => {
    const c = st.cur
    if (c && (c.fields.size || c.title || c.images.length)) blocks.push(c)
    const next: Block = { title, fields: new Map(), images: [] }
    st.cur = next
    st.last = null
    return next
  }
  const setField = (rawLabel: string, value: string) => {
    const l = label(rawLabel)
    // trường lặp lại = bug mới; trừ khi lần trước để trống ("- Device: " rồi "- Device: iPhone") → ghi đè
    // Trường mở đầu bug (nhãn đầu tiên của file, vd "Bug ID") gặp lại khi bug hiện tại đã có trường → bug mới,
    // kể cả khi bug trước quên dòng đó (nếu không, "Bug ID" của bug sau bị gán nhầm cho bug trước).
    const opener = l === labels[0] && !!st.cur?.fields.size
    const c = st.cur && !opener && (!st.cur.fields.has(l) || (st.cur.fields.get(l) === '' && st.last === l)) ? st.cur : start()
    c.fields.set(l, value)
    st.last = l
    st.imgs = 0
    st.multi = value === ''
  }

  for (const n of nodes) {
    if (n.kind === 'tbl') {
      const pairs = n.rows.filter((r) => r.length >= 2 && r[0].trim())
      if (pairs.length >= 2 && pairs.length >= n.rows.length / 2) {
        const c = start()
        for (const r of pairs) {
          const k = r[0].replace(/[:：]\s*$/, '').trim()
          if (k.split(/\s+/).length <= 6) c.fields.set(label(k), r.slice(1).join('\n').trim())
        }
        c.images.push(...n.images)
        st.last = null
      } else if (st.cur) st.cur.images.push(...n.images)
      continue
    }
    const text = n.text.trim()
    if (n.images.length && st.cur) {
      st.cur.images.push(...n.images) // ảnh trước bug đầu tiên (logo…) bị bỏ
      st.imgs += n.images.length
    }
    if (!text) continue
    const header = BUG_HEADER.exec(text)
    if (n.heading || header) {
      start(header ? text.slice(header[0].length).trim() : text)
      continue
    }
    const f = fieldLine(text)
    // Đang ở giá trị nhiều dòng ("- Steps:" để trống rồi xuống dòng): dòng "X: y" không gạch đầu dòng chỉ là
    // trường mới nếu X là tên trường đã gặp — tránh "Lưu ý: …" trong phần mô tả thành một cột.
    // Gạch đầu dòng gõ tay ("- Steps :") là dấu hiệu trường mạnh; mục danh sách Word (1. 2. 3.) thường là
    // các bước trong giá trị nhiều dòng ("Truy cập bài học: https://…", "Mở Màn 3: …") → chỉ là trường khi
    // không đang ở giá trị nhiều dòng. Dòng thường "Nút 1: …" sau một trường đã có giá trị → nối vào giá trị.
    const typedBullet = /^\s*[-•*–·▪●○◦]/.test(n.text)
    const lastVal = st.cur && st.last ? (st.cur.fields.get(st.last) ?? '') : null
    const inMultiline = lastVal !== null && st.multi && !(lastVal === '' && st.imgs)
    const known = !!f && canon.has(f.label.replace(/\s+/g, ' ').toLowerCase())
    const isField =
      !!f &&
      (known ||
        typedBullet ||
        lastVal === null ||
        (n.list && !inMultiline) ||
        (!n.list && f.value === '' && !inMultiline) ||
        (!n.list && f.value === '' && lastVal !== '' && !/^\s*(\d+[.)]|[a-z][.)])/i.test(text)))
    if (f && isField) {
      setField(f.label, f.value)
      continue
    }
    const c = st.cur
    if (c && st.last) {
      // dòng tiếp theo của giá trị nhiều dòng (các bước 1. 2. 3. …)
      const prev = c.fields.get(st.last) ?? ''
      c.fields.set(st.last, prev ? `${prev}\n${text}` : text)
    } else if (c && !c.title && !c.fields.size) c.title = text
    // còn lại: lời mở đầu trước bug đầu tiên → bỏ
  }
  start()
  return { labels, blocks }
}

export const DOCX_SHEET = 'Word'
const TITLE_HEADER = 'Tiêu đề'

/** .docx → một ParsedSheet (tên "Word"). Áp giới hạn D36 (zip bomb, số dòng, ảnh). */
export async function readDocx(buf: Buffer, limits = IMPORT_LIMITS): Promise<ParsedSheet[]> {
  assertZipWithinLimits(buf, limits)
  const zip = await JSZip.loadAsync(buf)
  const doc = zip.file('word/document.xml')
  if (!doc) throw new Error('not a docx')
  const xml = await doc.async('string')
  const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? ''
  const rels = new Map<string, string>()
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1]
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1]
    const external = /TargetMode="External"/.test(m[0])
    if (id && target && !external) rels.set(id, target)
  }

  const { labels, blocks } = groupBlocks(parseDocumentXml(xml))
  if (blocks.length > limits.maxRows) throw new ImportLimitError('too many rows')
  if (labels.length + 1 > limits.maxCols) throw new ImportLimitError('too many columns')

  const hasTitle = blocks.some((b) => b.title)
  const titleHeader = labels.some((l) => l.toLowerCase() === TITLE_HEADER.toLowerCase()) ? `${TITLE_HEADER} (Word)` : TITLE_HEADER
  const headers = [...(hasTitle ? [titleHeader] : []), ...labels]
  const rows: RawCell[][] = [headers]
  const images: SheetImage[] = []
  let imageCount = 0
  let imageBytes = 0
  for (const b of blocks) {
    const r = rows.length
    rows.push([...(hasTitle ? [b.title || null] : []), ...labels.map((l) => b.fields.get(l) || null)])
    for (const rid of b.images) {
      const target = rels.get(rid)
      if (!target) continue
      const path = target.startsWith('/') ? target.slice(1) : `word/${target}`.replace(/\/\.\//g, '/')
      const file = zip.file(path.replace(/^word\/\.\.\//, ''))
      const ext = path.split('.').pop()?.toLowerCase() ?? ''
      if (!file || !IMG_MIME[ext]) continue
      if (++imageCount > limits.maxImages) throw new ImportLimitError('too many images')
      const data = Buffer.from(await file.async('uint8array'))
      imageBytes += data.length
      if (imageBytes > limits.maxImageBytesTotal) throw new ImportLimitError('images too large')
      images.push({ row: r, data, mime: IMG_MIME[ext] })
    }
  }
  return [{ name: DOCX_SHEET, rows, links: rows.map((row) => row.map(() => null)), images }]
}
