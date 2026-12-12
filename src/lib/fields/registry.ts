// Field registry — NƠI DUY NHẤT biết cách xử lý từng FieldType (ARCHITECTURE "Field registry").
// Dùng chung client + server: không import Prisma / server-only ở đây.
import type { ZodType } from 'zod'
import { z } from '@/lib/validators/zod-i18n'
import type { FieldLike, FieldOption, FieldType } from './types'

export type FormatCtx = {
  /** userId → tên hiển thị */
  memberName?: (id: string) => string | undefined
  /** attachmentId → tên file / URL (export) */
  attachment?: (id: string) => { fileName: string; url: string } | undefined
  locale?: string
}

export type ValidateCtx = {
  /** userId hợp lệ cho trường USER; undefined = không kiểm (client chưa tải đủ). */
  memberIds?: ReadonlySet<string>
  /** attachmentId hợp lệ cho trường IMAGES; undefined = không kiểm. */
  attachmentIds?: ReadonlySet<string>
}

export type RawCtx = {
  /** khớp tên / email thành viên → userId */
  findMember?: (raw: string) => string | undefined
  /** map giá trị thô → option.value (bước "map giá trị" của import) */
  mapOption?: (raw: string) => string | undefined
}

export type ExcelCell = { value: string | number | boolean | Date | null; fill?: string; hyperlink?: string }

export type FilterKind = 'options' | 'dateRange' | 'boolean' | 'user'

export interface FieldTypeDef {
  type: FieldType
  labelKey: string
  /** schema cho MỘT giá trị không rỗng */
  zod(field: FieldLike, ctx: ValidateCtx): ZodType<unknown>
  /** giá trị có coi là rỗng không (để kiểm required, để bỏ key khỏi values) */
  isEmpty(v: unknown): boolean
  toSearchText(v: unknown, field: FieldLike, ctx: FormatCtx): string
  formatText(v: unknown, field: FieldLike, ctx: FormatCtx): string
  toExcel(v: unknown, field: FieldLike, ctx: FormatCtx): ExcelCell
  fromRaw(raw: unknown, field: FieldLike, ctx: RawCtx): { value?: unknown; error?: string }
  filter?: FilterKind
  sortable: boolean
  /** true nếu khác nhau (để ghi Activity FIELD_CHANGED) */
  diff(a: unknown, b: unknown): boolean
  hasOptions: boolean
  /** D56: trường chiếm cả hàng ở trang chi tiết (chữ dài, ảnh); còn lại xếp lưới 2 cột. */
  wide?: boolean
}

// ─── helpers ────────────────────────────────────────────────────────────────

const isBlank = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)

const rawToString = (raw: unknown): string => {
  if (raw === null || raw === undefined) return ''
  if (raw instanceof Date) return raw.toISOString()
  if (typeof raw === 'object') {
    // exceljs: { text } (hyperlink) | { richText: [{text}] } | { result } (công thức)
    const o = raw as Record<string, unknown>
    if (typeof o.text === 'string') return o.text
    if (Array.isArray(o.richText)) return o.richText.map((r) => (r as { text?: string }).text ?? '').join('')
    if ('result' in o) return rawToString(o.result)
    if (typeof o.hyperlink === 'string') return o.hyperlink
    return ''
  }
  return String(raw)
}

const optionOf = (field: FieldLike, value: unknown): FieldOption | undefined =>
  field.options.find((o) => o.value === value)

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isValidIsoDate(s: string) {
  if (!DATE_RE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** Nhận ngày từ Excel / CSV: Date, số serial Excel, "YYYY-MM-DD", "dd/MM/yyyy", "d-M-yy"… → "YYYY-MM-DD". */
export function parseLooseDate(raw: unknown): string | undefined {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    // exceljs trả Date UTC cho ô ngày — lấy phần ngày UTC, không đổi múi giờ
    return raw.toISOString().slice(0, 10)
  }
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000))
    return d.toISOString().slice(0, 10)
  }
  const s = rawToString(raw).trim()
  if (!s) return undefined
  if (isValidIsoDate(s.slice(0, 10)) && /^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/)
  if (m) {
    const day = Number(m[1])
    const month = Number(m[2])
    let year = Number(m[3])
    if (year < 100) year += 2000
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    if (isValidIsoDate(iso)) return iso
  }
  return undefined
}

function formatDate(v: unknown, locale = 'vi') {
  if (typeof v !== 'string' || !isValidIsoDate(v)) return ''
  const [y, m, d] = v.split('-')
  // D26: vi → dd/MM/yyyy, en → MMM d, yyyy (không đổi múi giờ: dùng UTC)
  if (locale === 'en') {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${v}T00:00:00Z`),
    )
  }
  return `${d}/${m}/${y}`
}

// ─── định nghĩa từng kiểu ──────────────────────────────────────────────────────

const text = (type: 'TEXT' | 'TEXTAREA', max: number): FieldTypeDef => ({
  type,
  labelKey: `fieldTypes.${type.toLowerCase()}`,
  zod: () => z.string().trim().min(1).max(max),
  isEmpty: isBlank,
  toSearchText: (v) => (typeof v === 'string' ? v : ''),
  formatText: (v) => (typeof v === 'string' ? v : ''),
  toExcel: (v) => ({ value: typeof v === 'string' ? v : null }),
  fromRaw: (raw) => {
    const s = rawToString(raw).replace(/\r\n/g, '\n').trim()
    if (!s) return {}
    return s.length > max ? { error: 'errors.maxLength' } : { value: s }
  },
  sortable: true,
  diff: sameJson,
  hasOptions: false,
})

const defs: Record<FieldType, FieldTypeDef> = {
  TEXT: text('TEXT', 1000),
  TEXTAREA: { ...text('TEXTAREA', 20000), wide: true },

  NUMBER: {
    type: 'NUMBER',
    labelKey: 'fieldTypes.number',
    zod: () => z.number().finite(),
    isEmpty: (v) => v === undefined || v === null || v === '' || (typeof v === 'number' && Number.isNaN(v)),
    toSearchText: (v) => (typeof v === 'number' ? String(v) : ''),
    formatText: (v, _f, ctx) =>
      typeof v === 'number' ? new Intl.NumberFormat(ctx.locale === 'en' ? 'en-US' : 'vi-VN').format(v) : '',
    toExcel: (v) => ({ value: typeof v === 'number' ? v : null }),
    fromRaw: (raw) => {
      if (typeof raw === 'number') return Number.isFinite(raw) ? { value: raw } : { error: 'errors.invalidNumber' }
      const s = rawToString(raw).trim()
      if (!s) return {}
      const n = Number(s.replace(/\s/g, '').replace(',', '.'))
      return Number.isFinite(n) ? { value: n } : { error: 'errors.invalidNumber' }
    },
    sortable: true,
    diff: sameJson,
    hasOptions: false,
  },

  SELECT: {
    type: 'SELECT',
    labelKey: 'fieldTypes.select',
    zod: (field) => z.string().refine((v) => !!optionOf(field, v), { message: 'errors.notInOptions' }),
    isEmpty: isBlank,
    toSearchText: (v) => (typeof v === 'string' ? v : ''),
    formatText: (v) => (typeof v === 'string' ? v : ''),
    toExcel: (v, field) => ({
      value: typeof v === 'string' ? v : null,
      fill: typeof v === 'string' ? optionOf(field, v)?.color : undefined,
    }),
    fromRaw: (raw, field, ctx) => {
      const s = rawToString(raw).trim()
      if (!s) return {}
      const mapped = ctx.mapOption?.(s) ?? field.options.find((o) => o.value.toLowerCase() === s.toLowerCase())?.value
      return mapped && optionOf(field, mapped) ? { value: mapped } : { error: 'errors.notInOptions' }
    },
    filter: 'options',
    sortable: true,
    diff: sameJson,
    hasOptions: true,
  },

  MULTISELECT: {
    type: 'MULTISELECT',
    labelKey: 'fieldTypes.multiselect',
    zod: (field) =>
      z
        .array(z.string().refine((v) => !!optionOf(field, v), { message: 'errors.notInOptions' }))
        .min(1)
        .transform((a) => [...new Set(a)]),
    isEmpty: isBlank,
    toSearchText: (v) => (Array.isArray(v) ? v.join(' ') : ''),
    formatText: (v) => (Array.isArray(v) ? v.join(', ') : ''),
    toExcel: (v) => ({ value: Array.isArray(v) ? v.join(', ') : null }),
    fromRaw: (raw, field, ctx) => {
      const parts = rawToString(raw)
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (parts.length === 0) return {}
      const out: string[] = []
      for (const p of parts) {
        const mapped = ctx.mapOption?.(p) ?? field.options.find((o) => o.value.toLowerCase() === p.toLowerCase())?.value
        if (!mapped || !optionOf(field, mapped)) return { error: 'errors.notInOptions' }
        out.push(mapped)
      }
      return { value: [...new Set(out)] }
    },
    filter: 'options',
    sortable: true, // theo option đứng đầu trong template (issue-list buildOrder)
    diff: (a, b) => sameJson([...((a as string[]) ?? [])].sort(), [...((b as string[]) ?? [])].sort()),
    hasOptions: true,
  },

  DATE: {
    type: 'DATE',
    labelKey: 'fieldTypes.date',
    zod: () => z.string().refine(isValidIsoDate, { message: 'errors.invalidDate' }),
    isEmpty: isBlank,
    toSearchText: () => '',
    formatText: (v, _f, ctx) => formatDate(v, ctx.locale),
    toExcel: (v) => ({ value: typeof v === 'string' && isValidIsoDate(v) ? new Date(`${v}T00:00:00Z`) : null }),
    fromRaw: (raw) => {
      if (rawToString(raw).trim() === '' && !(raw instanceof Date) && typeof raw !== 'number') return {}
      const d = parseLooseDate(raw)
      return d ? { value: d } : { error: 'errors.invalidDate' }
    },
    filter: 'dateRange',
    sortable: true,
    diff: sameJson,
    hasOptions: false,
  },

  USER: {
    type: 'USER',
    labelKey: 'fieldTypes.user',
    zod: (_f, ctx) =>
      z.string().refine((id) => !ctx.memberIds || ctx.memberIds.has(id), { message: 'errors.notMember' }),
    isEmpty: isBlank,
    toSearchText: (v, _f, ctx) => (typeof v === 'string' ? (ctx.memberName?.(v) ?? '') : ''),
    formatText: (v, _f, ctx) => (typeof v === 'string' ? (ctx.memberName?.(v) ?? '') : ''),
    toExcel: (v, _f, ctx) => ({ value: typeof v === 'string' ? (ctx.memberName?.(v) ?? null) : null }),
    fromRaw: (raw, _f, ctx) => {
      const s = rawToString(raw).trim()
      if (!s) return {}
      const id = ctx.findMember?.(s)
      return id ? { value: id } : { error: 'errors.notMember' }
    },
    filter: 'user',
    sortable: true, // theo tên thành viên (issue-list buildOrder)
    diff: sameJson,
    hasOptions: false,
  },

  URL: {
    type: 'URL',
    labelKey: 'fieldTypes.url',
    zod: () =>
      z
        .string()
        .trim()
        .max(2000)
        .refine((s) => /^https?:\/\/\S+$/i.test(s), { message: 'errors.invalidUrl' }),
    isEmpty: isBlank,
    toSearchText: (v) => (typeof v === 'string' ? v : ''),
    formatText: (v) => (typeof v === 'string' ? v : ''),
    toExcel: (v) =>
      typeof v === 'string' ? { value: v, hyperlink: /^https?:\/\//i.test(v) ? v : undefined } : { value: null },
    fromRaw: (raw) => {
      const s = rawToString(raw).trim()
      if (!s) return {}
      const withScheme = /^https?:\/\//i.test(s) ? s : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) ? `https://${s}` : s
      return /^https?:\/\/\S+$/i.test(withScheme) ? { value: withScheme } : { error: 'errors.invalidUrl' }
    },
    sortable: true,
    diff: sameJson,
    hasOptions: false,
  },

  CHECKBOX: {
    type: 'CHECKBOX',
    labelKey: 'fieldTypes.checkbox',
    zod: () => z.boolean(),
    // CHECKBOX: rỗng = false; "bắt buộc" nghĩa là phải tick
    isEmpty: (v) => v !== true,
    toSearchText: () => '',
    formatText: (v) => (v === true ? '✓' : ''),
    toExcel: (v) => ({ value: v === true }),
    fromRaw: (raw) => {
      if (typeof raw === 'boolean') return { value: raw }
      const s = rawToString(raw).trim().toLowerCase()
      if (!s) return { value: false }
      if (['true', 'yes', 'y', 'x', '1', 'co', 'có', '✓', 'v', 'ok'].includes(s)) return { value: true }
      if (['false', 'no', 'n', '0', 'khong', 'không', '-'].includes(s)) return { value: false }
      return { error: 'errors.invalidBoolean' }
    },
    filter: 'boolean',
    sortable: true,
    diff: (a, b) => (a === true) !== (b === true),
    hasOptions: false,
  },

  IMAGES: {
    type: 'IMAGES',
    wide: true,
    labelKey: 'fieldTypes.images',
    zod: (_f, ctx) =>
      z
        .array(
          z.string().refine((id) => !ctx.attachmentIds || ctx.attachmentIds.has(id), {
            message: 'errors.invalidAttachment',
          }),
        )
        .min(1)
        .max(50)
        .transform((a) => [...new Set(a)]),
    isEmpty: isBlank,
    toSearchText: () => '',
    formatText: (v, _f, ctx) =>
      Array.isArray(v)
        ? v
            .map((id) => ctx.attachment?.(String(id))?.url ?? '')
            .filter(Boolean)
            .join('\n')
        : '',
    toExcel: (v, _f, ctx) => {
      if (!Array.isArray(v) || v.length === 0) return { value: null }
      const urls = v.map((id) => ctx.attachment?.(String(id))?.url).filter((u): u is string => !!u)
      return { value: urls.join('\n'), hyperlink: urls.length === 1 ? urls[0] : undefined }
    },
    // URL ảnh trong file import không thành attachment (giữ dạng link ở trường khác) — xem services/import
    fromRaw: () => ({}),
    sortable: false,
    diff: (a, b) => sameJson([...((a as string[]) ?? [])].sort(), [...((b as string[]) ?? [])].sort()),
    hasOptions: false,
  },
}

export function fieldDef(type: FieldType): FieldTypeDef {
  return defs[type]
}

export const fieldDefs = defs

/** Text đưa vào Issue.searchText cho toàn bộ values (chưa chuẩn hoá). */
export function valuesSearchText(fields: FieldLike[], values: Record<string, unknown>, ctx: FormatCtx = {}): string {
  return fields
    .map((f) => (f.key in values ? fieldDef(f.type).toSearchText(values[f.key], f, ctx) : ''))
    .filter(Boolean)
    .join(' ')
}
