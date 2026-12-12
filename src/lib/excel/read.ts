import 'server-only'
import ExcelJS from 'exceljs'
import { IMPORT_LIMITS, ImportLimitError, assertZipWithinLimits } from './limits'

// Đọc .xlsx / .csv thành bảng thô (skill excel-io). Không biết gì về template — chỉ dữ liệu.

export type RawCell = string | number | boolean | Date | null
export type SheetImage = { row: number; data: Buffer; mime: string }
export type ParsedSheet = {
  name: string
  /** rows[r][c], r/c 0-based; giá trị đã chuẩn hoá (richText → text, công thức → kết quả, ô gộp → giá trị gốc) */
  rows: RawCell[][]
  /** hyperlink thật của ô (nếu có) cùng vị trí */
  links: (string | null)[][]
  images: SheetImage[]
}

const IMG_MIME: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif' }

function cellValue(v: ExcelJS.CellValue): { value: RawCell; link: string | null } {
  if (v === null || v === undefined) return { value: null, link: null }
  if (v instanceof Date) return { value: v, link: null }
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return { value: v, link: null }
  if (typeof v === 'object') {
    const o = v as unknown as Record<string, unknown>
    if (Array.isArray(o.richText)) return { value: (o.richText as { text?: string }[]).map((r) => r.text ?? '').join(''), link: null }
    if ('hyperlink' in o) {
      const text = typeof o.text === 'string' ? o.text : Array.isArray((o.text as { richText?: unknown })?.richText) ? ((o.text as { richText: { text?: string }[] }).richText.map((r) => r.text ?? '').join('')) : String(o.hyperlink ?? '')
      return { value: text, link: typeof o.hyperlink === 'string' ? o.hyperlink : null }
    }
    if ('result' in o || 'formula' in o || 'sharedFormula' in o) {
      const r = o.result
      if (r instanceof Date || typeof r === 'string' || typeof r === 'number' || typeof r === 'boolean') return { value: r, link: null }
      return { value: null, link: null }
    }
    if ('error' in o) return { value: null, link: null }
  }
  return { value: String(v), link: null }
}

export async function readXlsx(buf: Buffer, limits = IMPORT_LIMITS): Promise<ParsedSheet[]> {
  // Chặn zip bomb trước khi giải nén
  assertZipWithinLimits(buf, limits)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as unknown as ArrayBuffer)
  if (wb.worksheets.length > limits.maxSheets) throw new ImportLimitError('too many sheets')
  const sheets: ParsedSheet[] = []
  let imageCount = 0
  let imageBytes = 0
  for (const ws of wb.worksheets) {
    if (ws.state && ws.state !== 'visible') continue
    // Chỉ duyệt dòng / ô CÓ dữ liệu (eachRow / eachCell) — không theo rowCount × columnCount,
    // vì một ô ở XFD1048576 làm hai số đó cực lớn dù file chỉ vài KB.
    const cells: { r: number; c: number; value: RawCell; link: string | null }[] = []
    let maxRow = 0
    let maxCol = 0
    let rowsSeen = 0
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      if (++rowsSeen > limits.maxRows + 50) throw new ImportLimitError('too many rows')
      row.eachCell({ includeEmpty: false }, (cell, c) => {
        if (c > limits.maxCols) return // bỏ cột quá xa thay vì cấp phát mảng khổng lồ
        const src = cell.isMerged ? cell.master : cell
        const { value, link } = cellValue(src.value)
        if (value === null && !link) return
        cells.push({ r, c, value: typeof value === 'string' ? value.replace(/\r\n/g, '\n') : value, link })
        if (r > maxRow) maxRow = r
        if (c > maxCol) maxCol = c
      })
    })
    if (maxRow > limits.maxRows + 50) throw new ImportLimitError('too many rows')
    // Ô gộp: eachCell bỏ ô con rỗng — điền giá trị ô gốc cho ô con nằm trong vùng dữ liệu
    const rows: RawCell[][] = Array.from({ length: maxRow }, () => new Array<RawCell>(maxCol).fill(null))
    const links: (string | null)[][] = Array.from({ length: maxRow }, () => new Array<string | null>(maxCol).fill(null))
    for (const x of cells) {
      rows[x.r - 1][x.c - 1] = x.value
      links[x.r - 1][x.c - 1] = x.link
    }
    for (let r = 1; r <= maxRow; r++) {
      for (let c = 1; c <= maxCol; c++) {
        if (rows[r - 1][c - 1] !== null) continue
        const cell = ws.findCell(r, c)
        if (cell?.isMerged && cell.master !== cell) rows[r - 1][c - 1] = cellValue(cell.master.value).value
      }
    }
    const images: SheetImage[] = []
    for (const img of ws.getImages()) {
      if (++imageCount > limits.maxImages) throw new ImportLimitError('too many images')
      const media = wb.getImage(Number(img.imageId))
      const ext = String(media?.extension ?? '').toLowerCase()
      const data = media?.buffer ? Buffer.from(media.buffer) : media?.base64 ? Buffer.from(media.base64, 'base64') : null
      if (!data || !IMG_MIME[ext]) continue
      imageBytes += data.length
      if (imageBytes > limits.maxImageBytesTotal) throw new ImportLimitError('images too large')
      images.push({ row: Math.floor(img.range.tl.nativeRow ?? img.range.tl.row), data, mime: IMG_MIME[ext] })
    }
    sheets.push({ name: ws.name, rows, links, images })
  }
  return sheets
}

/** CSV theo RFC 4180: BOM, phân tách , hoặc ; (tự nhận), ngoặc kép, xuống dòng trong ô. */
export function readCsv(buf: Buffer, name = 'CSV'): ParsedSheet[] {
  let text = buf.toString('utf8')
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
      continue
    }
    if (ch === '"') quoted = true
    else if (ch === delim) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += ch
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  if (rows.length > IMPORT_LIMITS.maxRows + 50) throw new ImportLimitError('too many rows')
  const trimmed = rows.map((r) => r.slice(0, IMPORT_LIMITS.maxCols))
  return [{ name, rows: trimmed.map((r) => r.map((v) => (v === '' ? null : v))), links: trimmed.map((r) => r.map(() => null)), images: [] }]
}

export async function readWorkbook(buf: Buffer, fileName: string): Promise<ParsedSheet[]> {
  if (/\.csv$/i.test(fileName)) return readCsv(buf)
  if (/\.docx$/i.test(fileName)) return (await import('@/lib/docx/read')).readDocx(buf) // D51
  return readXlsx(buf)
}

/** Trống: null / chuỗi rỗng / undefined (cột chỉ có ở sheet khác khi gộp nhiều sheet — D44). */
export const isBlankCell = (v: RawCell | undefined) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')

/**
 * Dòng tiêu đề: dòng đầu (trong 15 dòng) có ≥ 2 ô chữ KHÁC NHAU và nhiều ô khác nhau nhất.
 * Đếm giá trị khác nhau (không đếm ô) vì dòng tiêu đề lớn gộp ô ("BỘ TEST CASE…" trải 11 cột) lặp cùng một chữ ở mọi ô (D44).
 */
export function guessHeaderRow(rows: RawCell[][]): number {
  let best = 0
  let bestCount = -1
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const n = new Set(rows[r].filter((v): v is string => typeof v === 'string' && v.trim() !== '').map((v) => v.trim())).size
    if (n > bestCount && n >= 2) {
      best = r
      bestCount = n
    }
  }
  return best
}

/** Header dạng chuỗi (trùng → thêm " (2)"); ô header trống → "Cột N". */
export function headersOf(rows: RawCell[][], headerRow: number, colLabel = (n: number) => `#${n}`): string[] {
  const raw = rows[headerRow] ?? []
  const seen = new Map<string, number>()
  const out: string[] = []
  const width = Math.max(...rows.slice(headerRow, headerRow + 200).map((r) => r.length), raw.length)
  for (let c = 0; c < width; c++) {
    const v = raw[c]
    let h = v === null || v === undefined || String(v).trim() === '' ? colLabel(c + 1) : String(v).replace(/\s+/g, ' ').trim()
    const n = seen.get(h) ?? 0
    seen.set(h, n + 1)
    if (n > 0) h = `${h} (${n + 1})`
    out.push(h)
  }
  return out
}
