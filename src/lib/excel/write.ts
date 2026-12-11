import 'server-only'
import ExcelJS from 'exceljs'
import type { ExcelCell } from '@/lib/fields/registry'

export type ExportColumn = { header: string; width?: number }
export type ExportSheet = { name: string; columns: ExportColumn[]; rows: ExcelCell[][] }

/** Màu chữ đọc được trên nền màu option (skill excel-io). */
function textColorOn(hex: string) {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? 'FF000000' : 'FFFFFFFF'
}

/** Tên sheet ≤ 31 ký tự, bỏ \/?*[]:, chống trùng. */
export function safeSheetName(name: string, used: Set<string>) {
  let base = name.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet'
  let n = 2
  let candidate = base
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${n++})`
    candidate = base.slice(0, 31 - suffix.length) + suffix
  }
  used.add(candidate.toLowerCase())
  base = candidate
  return base
}

/** xlsx: header đậm, freeze dòng đầu, auto-filter, wrap text, độ rộng theo nội dung (10–60), tô màu ô SELECT. */
export async function writeXlsx(sheets: ExportSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Squash'
  wb.created = new Date()
  const used = new Set<string>()
  for (const s of sheets) {
    const ws = wb.addWorksheet(safeSheetName(s.name, used), { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.addRow(s.columns.map((c) => c.header))
    const header = ws.getRow(1)
    header.font = { bold: true }
    header.alignment = { vertical: 'middle', wrapText: true }
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
    for (const r of s.rows) {
      const row = ws.addRow(r.map((c) => c.value))
      r.forEach((c, i) => {
        const cell = row.getCell(i + 1)
        if (c.hyperlink) cell.value = { text: String(c.value ?? c.hyperlink), hyperlink: c.hyperlink }
        if (c.value instanceof Date) cell.numFmt = 'dd/mm/yyyy'
        if (c.fill && /^#[0-9a-fA-F]{6}$/.test(c.fill)) {
          const argb = `FF${c.fill.slice(1).toUpperCase()}`
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }
          cell.font = { color: { argb: textColorOn(c.fill) } }
        }
      })
      row.alignment = { vertical: 'top', wrapText: true }
    }
    s.columns.forEach((col, i) => {
      const lens = [col.header.length, ...s.rows.slice(0, 500).map((r) => longestLine(r[i]?.value))]
      ws.getColumn(i + 1).width = col.width ?? Math.min(60, Math.max(10, Math.max(...lens) + 2))
    })
    if (s.columns.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, s.rows.length + 1), column: s.columns.length } }
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function longestLine(v: unknown) {
  if (v === null || v === undefined) return 0
  if (v instanceof Date) return 10
  return Math.max(...String(v).split('\n').map((l) => l.length))
}

/** csv: UTF-8 CÓ BOM (Excel đọc đúng tiếng Việt), CRLF, ngoặc kép theo RFC 4180. */
export function writeCsv(columns: ExportColumn[], rows: ExcelCell[][]): Buffer {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return ''
    let s = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v)
    // Chống formula injection: chuỗi bắt đầu bằng = + - @ tab CR → thêm ' (số thật không bị ảnh hưởng)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [columns.map((c) => esc(c.header)).join(','), ...rows.map((r) => r.map((c) => esc(c.value)).join(','))]
  return Buffer.from('﻿' + lines.join('\r\n') + '\r\n', 'utf8')
}
