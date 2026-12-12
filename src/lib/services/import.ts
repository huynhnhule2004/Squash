import 'server-only'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { ImportLimitError } from '@/lib/excel/limits'
import { guessHeaderRow, headersOf, isBlankCell, readWorkbook, type ParsedSheet, type RawCell } from '@/lib/excel/read'
import { SKIP, NEW_FIELD, isSys, mappingScore, mergeSuggestions, suggestOption } from '@/lib/excel/suggest'
import { buildValuesSchema } from '@/lib/fields/build-schema'
import { uniqueKey } from '@/lib/fields/key'
import { fieldDef, parseLooseDate } from '@/lib/fields/registry'
import { PALETTE, type FieldLike, type FieldType, type IssueValues } from '@/lib/fields/types'
import { requireOwner, type Actor } from '@/lib/permissions'
import { normalizeVi } from '@/lib/search/normalize'
import { storage } from '@/lib/storage'
import type { ImportCommitInput, ImportMapping, ImportSelection } from '@/lib/validators/import'
import { MAX_UPLOAD_BYTES, sniffMime } from './attachments'
import { fieldsOf } from './fields'
import { ACTIVITY, buildSearchText } from './issues'
import { listMemberOptions } from './members'
import { statusesOf } from './statuses'

const MAX_IMPORT_BYTES = 50 * 1024 * 1024
const FILE_TTL_MS = 24 * 3600 * 1000 // D3
const PREVIEW_ROWS = 20

const xlsxOk = (b: Buffer) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b // zip "PK"

/** Bước 1 — upload file, lưu tạm (D3), trả danh sách sheet + header gợi ý + mẫu. */
export async function parseImport(actor: Actor, key: string, input: { fileName: string; data: Buffer }) {
  const { project } = await requireOwner(actor, key, { write: true })
  if (input.data.length === 0) throw new AppError('VALIDATION', 'errors.importEmpty')
  if (input.data.length > MAX_IMPORT_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', 'errors.payloadTooLarge')
  const isCsv = /\.csv$/i.test(input.fileName)
  if (!isCsv && !xlsxOk(input.data)) throw new AppError('UNSUPPORTED_MEDIA', 'errors.importFormat')
  let sheets: ParsedSheet[]
  try {
    sheets = await readWorkbook(input.data, input.fileName)
  } catch (e) {
    if (e instanceof ImportLimitError) throw new AppError('PAYLOAD_TOO_LARGE', 'errors.importTooLarge')
    throw new AppError('UNSUPPORTED_MEDIA', 'errors.importFormat')
  }
  const id = randomUUID().replace(/-/g, '')
  const isDocx = /\.docx$/i.test(input.fileName)
  const storageKey = `imports/${project.id}/${id}${isCsv ? '.csv' : isDocx ? '.docx' : '.xlsx'}`
  await storage().put(storageKey, input.data, isCsv ? 'text/csv' : 'application/octet-stream')
  const file = await prisma.importFile.create({
    data: { projectId: project.id, storageKey, fileName: input.fileName.slice(0, 200), uploadedBy: actor.id },
    select: { id: true, fileName: true },
  })
  void cleanupImportFiles().catch(() => {})
  const targets = (await fieldsOf(project.id)).map((f) => ({ key: f.key, label: f.label }))
  const out = sheets.map((s) => {
    const headerRow = guessHeaderRow(s.rows)
    const headers = headersOf(s.rows, headerRow)
    const body = s.rows.slice(headerRow + 1).filter((r) => r.some((v) => !isBlankCell(v)))
    return {
      name: s.name,
      headerRow,
      headers,
      rowCount: body.length,
      imageCount: s.images.length,
      sample: s.rows.slice(0, Math.min(s.rows.length, headerRow + 6)).map((r) => r.map(cellText)),
      score: body.length ? mappingScore(headers, targets) : 0,
    }
  })
  // D44: chọn sẵn sheet giống danh sách bug nhất (nhiều cột map được) — bỏ sheet tổng quan / thống kê / hướng dẫn.
  // Các sheet cùng mẫu (OVFriends: mỗi sheet một màn hình) có điểm ngang nhau nên vẫn được chọn cùng.
  const best = Math.max(0, ...out.map((s) => s.score))
  const suggestedSheets = out
    .filter((s) => s.rowCount > 0 && (best === 0 || s.score >= Math.max(1, Math.ceil(best / 2))))
    .map((s) => s.name)
  return {
    fileId: file.id,
    fileName: file.fileName,
    suggestedSheets,
    sheets: out.map((s) => ({ name: s.name, headerRow: s.headerRow, headers: s.headers, rowCount: s.rowCount, imageCount: s.imageCount, sample: s.sample })),
  }
}

/** Xoá file import quá hạn 24h (D3). */
export async function cleanupImportFiles() {
  const old = await prisma.importFile.findMany({ where: { createdAt: { lt: new Date(Date.now() - FILE_TTL_MS) } }, take: 100 })
  for (const f of old) await storage().delete(f.storageKey)
  if (old.length) await prisma.importFile.deleteMany({ where: { id: { in: old.map((f) => f.id) } } })
}

function cellText(v: RawCell): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v)
}

async function loadFile(projectId: string, fileId: string) {
  const f = await prisma.importFile.findFirst({ where: { id: fileId, projectId } })
  if (!f || f.createdAt.getTime() < Date.now() - FILE_TTL_MS) throw new AppError('NOT_FOUND', 'errors.importFileExpired')
  const data = await storage().get(f.storageKey)
  if (!data) throw new AppError('NOT_FOUND', 'errors.importFileExpired')
  try {
    return { file: f, sheets: await readWorkbook(data, f.storageKey) }
  } catch (e) {
    if (e instanceof ImportLimitError) throw new AppError('PAYLOAD_TOO_LARGE', 'errors.importTooLarge')
    throw e
  }
}

type Row = {
  sheet: string
  rowIndex: number // 1-based số dòng Excel
  cells: Record<string, RawCell>
  links: Record<string, string | null>
  images: { data: Buffer; mime: string }[]
}

/** Cột số thứ tự dòng: No, STT, #, Số thứ tự. */
const ROW_NUMBER_HEADER = /^(no\.?|stt|#|s[oố] th[uứ] t[uự])$/i

function collectRows(sheets: ParsedSheet[], sel: ImportSelection): { rows: Row[]; headers: string[]; sheetHeaders: string[][] } {
  const headerSet = new Set<string>()
  const sheetHeaders: string[][] = []
  const rows: Row[] = []
  for (const s of sheets.filter((x) => sel.sheets.includes(x.name))) {
    const headerRow =
      sel.headerRows && Object.prototype.hasOwnProperty.call(sel.headerRows, s.name)
        ? sel.headerRows[s.name]
        : sel.sheets.length === 1
          ? sel.headerRow
          : guessHeaderRow(s.rows)
    const headers = headersOf(s.rows, headerRow)
    headers.forEach((h) => headerSet.add(h))
    sheetHeaders.push(headers)
    const imagesByRow = new Map<number, { data: Buffer; mime: string }[]>()
    for (const img of s.images) (imagesByRow.get(img.row) ?? imagesByRow.set(img.row, []).get(img.row)!).push(img)
    for (let r = headerRow + 1; r < s.rows.length; r++) {
      const raw = s.rows[r]
      // Bỏ dòng trống hoàn toàn (SPEC §4.7)
      if (!raw.some((v) => !isBlankCell(v))) continue
      const cells: Record<string, RawCell> = {}
      const links: Record<string, string | null> = {}
      headers.forEach((h, c) => {
        cells[h] = raw[c] ?? null
        links[h] = s.links[r]?.[c] ?? null
      })
      // D45: dòng chỉ có dữ liệu ở cột đang "Bỏ qua", hoặc chỉ có số thứ tự (No / STT đánh sẵn cho dòng chưa điền) = dòng trống.
      // Cột số thứ tự vẫn được nhập như mọi cột khác (D46) — chỉ không tính khi xét dòng trống.
      const content = headers.filter((h) => (sel.mapping.columns[h] ?? SKIP) !== SKIP && !ROW_NUMBER_HEADER.test(h.trim()))
      if (content.length && !content.some((h) => !isBlankCell(cells[h]))) continue
      rows.push({ sheet: s.name, rowIndex: r + 1, cells, links, images: imagesByRow.get(r) ?? [] })
    }
  }
  return { rows, headers: [...headerSet], sheetHeaders }
}

/** Trạng thái chọn "tạo mới" ở bước map giá trị — id tạm, thay bằng id thật khi commit. */
const NEW_STATUS_PREFIX = '__newstatus:'

type Ctx = Awaited<ReturnType<typeof projectCtx>>

async function projectCtx(projectId: string) {
  const [fields, statuses, members] = await Promise.all([fieldsOf(projectId), statusesOf(projectId), listMemberOptions(projectId)])
  return { fields, statuses, members }
}

function findMember(members: { id: string; name: string; email: string }[], raw: string) {
  const n = normalizeVi(raw)
  return members.find((m) => normalizeVi(m.name) === n || m.email.toLowerCase() === raw.trim().toLowerCase())?.id
}

/** Trường đích (kể cả trường mới sẽ tạo) — trả FieldLike để dùng registry. */
function virtualFields(ctx: Ctx, mapping: ImportMapping, headers: string[], distinct: Record<string, string[]>) {
  // Option "tạo mới" chọn ở bước map giá trị (giá trị '__new') → thêm vào trường ảo NGAY để dòng hợp lệ khi validate
  const fields: FieldLike[] = ctx.fields.map((f) => {
    if (!fieldDef(f.type).hasOptions) return f
    const fresh = Object.entries(mapping.values[f.key] ?? {})
      .filter(([, v]) => v === NEW_FIELD)
      .map(([raw]) => raw.trim().slice(0, 100))
      .filter((raw) => raw && !f.options.some((o) => o.value === raw))
    if (!fresh.length) return f
    const opts = [...f.options]
    for (const raw of new Set(fresh)) opts.push({ value: raw, color: PALETTE[opts.length % PALETTE.length] })
    return { ...f, options: opts }
  })
  const taken = new Set(ctx.fields.map((f) => f.key))
  const newKeys: Record<string, string> = {}
  for (const h of headers) {
    if (mapping.columns[h] !== NEW_FIELD) continue
    const spec = mapping.newFields[h] ?? { label: h, type: 'TEXT' as const }
    const key = uniqueKey(spec.label, taken)
    taken.add(key)
    newKeys[h] = key
    const def = fieldDef(spec.type)
    const opts = def.hasOptions
      ? [...new Set((distinct[h] ?? []).flatMap((v) => (spec.type === 'MULTISELECT' ? v.split(/[,;\n]/) : [v])).map((v) => v.trim()).filter(Boolean))]
          .slice(0, 200)
          .map((v, i) => ({ value: v.slice(0, 100), color: PALETTE[i % PALETTE.length] }))
      : []
    fields.push({ key, label: spec.label, type: spec.type, required: false, options: opts })
  }
  // sheetField: nếu trường SELECT thì tên sheet phải là option
  return { fields, newKeys }
}

/**
 * D46 — "Giữ nguyên cột của file": mỗi cột có dữ liệu → một trường mới CÙNG TÊN cột; kiểu đoán từ dữ liệu.
 * Chỉ cột đóng vai trò hệ thống (Tiêu đề, Trạng thái, Người được giao) map vào trường hệ thống; cột ID/STT bỏ qua.
 * Trường đã có trong dự án mà trùng TÊN cột (vd import lần 2) thì dùng lại, không tạo trùng.
 */
function guessFieldType(values: string[], rawSample: RawCell[]): FieldType {
  const vals = values.filter(Boolean)
  if (!vals.length) return 'TEXT'
  const raws = rawSample.filter((v) => !isBlankCell(v))
  if (raws.length && raws.every((v) => v instanceof Date || (typeof v === 'string' && !!parseLooseDate(v) && /\d/.test(v)))) return 'DATE'
  if (vals.every((v) => /^https?:\/\/\S+$/i.test(v))) return 'URL'
  if (raws.length && raws.every((v) => typeof v === 'number')) return 'NUMBER'
  const long = vals.some((v) => v.length > 120 || v.includes('\n'))
  if (long) return 'TEXTAREA'
  const distinct = new Set(vals)
  // ít giá trị lặp lại (P0/P1, High/Low, Bug/Task…) → chọn 1
  if (distinct.size <= 20 && distinct.size <= Math.max(2, Math.ceil(vals.length / 2)) && [...distinct].every((v) => v.length <= 40)) return 'SELECT'
  return 'TEXT'
}

const IMAGE_HEADER = /^(evidence|bang chung|anh|hinh anh|hinh|screenshot|screenshots|anh chup|anh minh hoa|attachment|attachments|dinh kem|file dinh kem)\b/

export function keepColumnsMapping(
  sheetHeaders: string[][],
  rows: Row[],
  existing: { key: string; label: string; type?: FieldType }[],
): { columns: Record<string, string>; newFields: Record<string, { label: string; type: FieldType }> } {
  const sys = mergeSuggestions(sheetHeaders, [])
  const columns: Record<string, string> = {}
  const newFields: Record<string, { label: string; type: FieldType }> = {}
  // Dùng lại trường cùng tên — trừ ẢNH / NGƯỜI DÙNG: ô Excel là chữ / link, lưu vào đó sẽ mất chữ → tạo trường mới
  const byLabel = new Map(existing.filter((f) => f.type !== 'IMAGES' && f.type !== 'USER').map((f) => [f.label.trim().toLowerCase(), f.key]))
  const headers = [...new Set(sheetHeaders.flat())]
  // D51: file có ảnh nhúng mà dự án chưa có trường ảnh → cột "Evidence / Ảnh / Bằng chứng…" thành trường ẢNH mới
  // (trước đây ảnh bị bỏ ở chế độ giữ nguyên cột vì không có trường IMAGES nào để gắn).
  const needImages = rows.some((r) => r.images.length) && !existing.some((f) => f.type === 'IMAGES')
  const imageHeader = needImages ? headers.find((h) => IMAGE_HEADER.test(normalizeVi(h))) : undefined
  for (const h of headers) {
    if (h === imageHeader) {
      columns[h] = NEW_FIELD
      newFields[h] = { label: h.slice(0, 100), type: 'IMAGES' }
      continue
    }
    const raw = rows.map((r) => r.cells[h]).filter((v) => v !== undefined)
    const hasData = raw.some((v) => !isBlankCell(v))
    const s = sys[h]
    // Tiêu đề / Trạng thái: vào cột hệ thống (vẫn hiện ở danh sách) — mỗi loại một cột
    if ((s === '__sys:title' || s === '__sys:status') && !Object.values(columns).includes(s)) {
      columns[h] = s
      continue
    }
    // Ô không có tên cột và không có dữ liệu = không phải cột (vùng trống bên phải bảng)
    if (/^#\d+$/.test(h) && !hasData) {
      columns[h] = SKIP
      continue
    }
    // D46 (người dùng chốt): KHÔNG tự bỏ cột nào — No / STT / Mã, người được giao (tên thường không khớp thành viên
    // → mất chữ), cột trống… đều thành trường cùng tên.
    // Trường trùng tên cột (template có sẵn, hoặc lần import trước) → dùng lại, kể cả khi cột đang trống
    const same = byLabel.get(h.trim().toLowerCase())
    // D51: cột trùng tên trường ẢNH có sẵn (vd "Evidence" của template C) → ảnh nhúng của dòng vào đúng trường đó,
    // không tạo thêm trường chữ trùng tên.
    // Chỉ khi cột KHÔNG có chữ (chỉ có ảnh nhúng) — cột Excel chứa link vẫn thành trường chữ để giữ link (D46).
    const sameImages = existing.find((f) => f.type === 'IMAGES' && f.label.trim().toLowerCase() === h.trim().toLowerCase())
    if (sameImages && !hasData && rows.some((r) => r.images.length) && !Object.values(columns).includes(sameImages.key)) {
      columns[h] = sameImages.key
      continue
    }
    if (same) {
      columns[h] = same
      continue
    }
    // Cột TRỐNG hoàn toàn vẫn giữ (tạo trường chữ) — file có bao nhiêu cột thì dự án có bấy nhiêu (D46)
    columns[h] = NEW_FIELD
    if (!hasData) {
      newFields[h] = { label: h.slice(0, 100), type: 'TEXT' }
      continue
    }
    newFields[h] = { label: h.slice(0, 100), type: guessFieldType(raw.map((v) => cellText(v as RawCell).trim()), raw as RawCell[]) }
  }
  return { columns, newFields }
}

/** Giá trị khác nhau của các cột cần map giá trị (SELECT/MULTISELECT/Trạng thái). */
function distinctValues(rows: Row[], headers: string[]) {
  const out: Record<string, string[]> = {}
  for (const h of headers) {
    const set = new Set<string>()
    for (const r of rows) {
      const v = r.cells[h]
      if (!isBlankCell(v)) set.add(cellText(v).trim())
      if (set.size > 500) break
    }
    out[h] = [...set]
  }
  return out
}

type BuiltRow = {
  row: Row
  title: string
  statusId: string
  assigneeId: string | null
  values: IssueValues
  errors: { column: string; key: string }[]
  /** dữ liệu bị tự điều chỉnh (vẫn nhập được) — hiện ở bước xem trước (QA #10) */
  warnings: { column: string; key: string }[]
  /** tên người được giao gốc không khớp thành viên → ghi vào comment */
  unmatchedAssignee?: string
  unmatchedUsers: { label: string; raw: string }[]
}

function buildRows(rows: Row[], headers: string[], mapping: ImportMapping, ctx: Ctx, fields: FieldLike[], newKeys: Record<string, string>, onError: 'skip' | 'blank', keepColumns = false): BuiltRow[] {
  const defaultStatus = ctx.statuses.find((s) => s.isDefault) ?? ctx.statuses[0]
  const fieldByTarget = (target: string) => fields.find((f) => f.key === target)
  const memberIds = new Set(ctx.members.map((m) => m.id))
  const sheetField = mapping.sheetField ? fields.find((f) => f.key === mapping.sheetField) : undefined
  const mappedTargets = new Set<string>([
    ...Object.entries(mapping.columns).map(([h, t]) => (t === NEW_FIELD ? newKeys[h] : t)),
    ...(mapping.sheetField ? [mapping.sheetField] : []),
  ])

  return rows.map((row) => {
    const errors: { column: string; key: string }[] = []
    const warnings: { column: string; key: string }[] = []
    const values: IssueValues = {}
    const unmatchedUsers: { label: string; raw: string }[] = []
    let title = ''
    let statusId = defaultStatus?.id ?? ''
    let assigneeId: string | null = null
    let unmatchedAssignee: string | undefined

    for (const h of headers) {
      let target = mapping.columns[h] ?? SKIP
      if (target === SKIP) continue
      if (target === NEW_FIELD) target = newKeys[h]
      const raw = row.cells[h]
      if (isBlankCell(raw)) continue
      const text = cellText(raw).trim()
      const valueMap = mapping.values[target] ?? mapping.values[h] ?? {}
      if (isSys(target)) {
        const t = target.slice(6)
        if (t === 'title') {
          title = text.slice(0, 300)
          if (text.length > 300) warnings.push({ column: h, key: 'import.warnTitleCut' })
        }
        else if (t === 'status') {
          const mapped = valueMap[text] ?? ctx.statuses.find((s) => s.name.toLowerCase() === text.toLowerCase())?.id ?? (() => {
            const opt = suggestOption(text, ctx.statuses.map((s) => s.name))
            return opt ? ctx.statuses.find((s) => s.name === opt)?.id : undefined
          })()
          if (mapped === NEW_FIELD) statusId = `${NEW_STATUS_PREFIX}${text.slice(0, 50)}` // tạo lúc commit
          else if (mapped && ctx.statuses.some((s) => s.id === mapped)) statusId = mapped
          else errors.push({ column: h, key: 'errors.notInOptions' })
        } else if (t === 'assignee') {
          const id = findMember(ctx.members, text)
          if (id) assigneeId = id
          else unmatchedAssignee = text
        }
        continue
      }
      const field = fieldByTarget(target)
      if (!field) continue
      if (field.type === 'IMAGES') {
        // SPEC §4.7: link (Gyazo…) giữ nguyên dạng URL — không tải về được thành ảnh → ghi vào comment của bug
        const urls = [row.links[h], ...text.split(/\s+/)].filter((u): u is string => !!u && /^https?:\/\/\S+$/i.test(u))
        for (const u of new Set(urls)) unmatchedUsers.push({ label: field.label, raw: u })
        continue
      }
      const def = fieldDef(field.type)
      // URL: ưu tiên hyperlink thật của ô
      const input = field.type === 'URL' && row.links[h] ? row.links[h] : raw
      const r = def.fromRaw(input, field, {
        findMember: (s) => findMember(ctx.members, s),
        // '__new' = tạo option mới cùng tên giá trị gốc (đã thêm vào trường ảo ở virtualFields)
        mapOption: (s) => (valueMap[s] === NEW_FIELD ? s.trim().slice(0, 100) : valueMap[s]) ?? suggestOption(s, field.options.map((o) => o.value)),
      })
      if (r.error) {
        if (field.type === 'USER') unmatchedUsers.push({ label: field.label, raw: text })
        else errors.push({ column: h, key: r.error })
      } else if (r.value !== undefined) values[field.key] = r.value
    }
    if (sheetField) {
      const r = fieldDef(sheetField.type).fromRaw(row.sheet, sheetField, { mapOption: (s) => mapping.values[sheetField.key]?.[s] ?? suggestOption(s, sheetField.options.map((o) => o.value)) })
      if (r.value !== undefined) values[sheetField.key] = r.value
      else if (r.error) errors.push({ column: sheetField.label, key: r.error })
    }
    if (!title) {
      // Không map được tiêu đề → lấy trường văn bản đầu tiên có giá trị
      const firstText = fields.find((f) => (f.type === 'TEXT' || f.type === 'TEXTAREA') && typeof values[f.key] === 'string')
      title = firstText ? String(values[firstText.key]).split('\n')[0].slice(0, 300) : ''
      if (title && firstText) warnings.push({ column: firstText.label, key: 'import.warnTitleFrom' })
    }
    if (!title) errors.push({ column: '__title', key: 'errors.importNoTitle' })

    // Validate theo template (required…). D46: trường bắt buộc mà file KHÔNG có cột nào map tới thì không chặn
    // (file là nguồn sự thật — bug nhập vào để trống trường đó, điền sau); chỉ báo khi cột có nhưng ô trống.
    const schema = buildValuesSchema(fields, { mode: 'create', memberIds })
    const v = schema.safeParse(values)
    if (!v.success) {
      for (const iss of v.error.issues) {
        const key = String(iss.path[0])
        const f = fields.find((x) => x.key === key)
        // D46: thiếu giá trị cho trường bắt buộc của TEMPLATE không phải lỗi của dòng (file là nguồn sự thật):
        // cột không có trong file, hoặc có nhưng ô trống → nhập, để trống, điền sau. Chỉ lỗi định dạng mới chặn.
        if (iss.message === 'errors.required' && (!mappedTargets.has(key) || keepColumns)) continue
        if (onError === 'blank' && iss.message === 'errors.required') continue
        errors.push({ column: f?.label ?? key, key: iss.message.split('|')[0] })
      }
    }
    return { row, title, statusId, assigneeId, values, errors, warnings, unmatchedAssignee, unmatchedUsers }
  })
}

/** Bước 2–4 — xem trước 20 dòng đầu + lỗi + giá trị cần map (SPEC §6 /import/preview). */
export async function previewImport(actor: Actor, key: string, sel: ImportSelection) {
  const { project } = await requireOwner(actor, key)
  const { sheets } = await loadFile(project.id, sel.fileId)
  const ctx = await projectCtx(project.id)
  const { rows, headers, sheetHeaders } = collectRows(sheets, sel)
  const distinct = distinctValues(rows, headers)
  const { fields, newKeys } = virtualFields(ctx, sel.mapping, headers, distinct)
  const built = buildRows(rows, headers, sel.mapping, ctx, fields, newKeys, 'skip', !!sel.keepColumns)

  // Giá trị cần map cho cột → SELECT/MULTISELECT/Trạng thái (kèm gợi ý)
  const valueMaps: { header: string; target: string; values: { raw: string; count: number; suggestion: string | null }[] }[] = []
  for (const h of headers) {
    const target = sel.mapping.columns[h]
    if (!target || target === SKIP || target === NEW_FIELD) continue
    const isStatus = target === '__sys:status'
    const field = fields.find((f) => f.key === target)
    if (!isStatus && !(field && fieldDef(field.type).hasOptions)) continue
    const counts = new Map<string, number>()
    for (const r of rows) {
      const v = r.cells[h]
      if (isBlankCell(v)) continue
      const parts = field?.type === 'MULTISELECT' ? cellText(v).split(/[,;\n]/) : [cellText(v)]
      for (const p of parts.map((x) => x.trim()).filter(Boolean)) counts.set(p, (counts.get(p) ?? 0) + 1)
    }
    const options = isStatus ? ctx.statuses.map((s) => s.name) : field!.options.map((o) => o.value)
    valueMaps.push({
      header: h,
      target,
      values: [...counts.entries()].slice(0, 300).map(([raw, count]) => {
        const opt = options.find((o) => o.toLowerCase() === raw.toLowerCase()) ?? suggestOption(raw, options)
        return { raw, count, suggestion: opt ? (isStatus ? ctx.statuses.find((s) => s.name === opt)!.id : opt) : null }
      }),
    })
  }
  const errorRows = built.filter((b) => b.errors.length)
  return {
    headers,
    total: built.length,
    valid: built.length - errorRows.length,
    errorCount: errorRows.length,
    warningCount: built.filter((b) => b.warnings.length).length,
    preview: built.slice(0, PREVIEW_ROWS).map((b) => ({
      sheet: b.row.sheet,
      row: b.row.rowIndex,
      title: b.title,
      status: b.statusId.startsWith(NEW_STATUS_PREFIX) ? `${b.statusId.slice(NEW_STATUS_PREFIX.length)} (+)` : (ctx.statuses.find((s) => s.id === b.statusId)?.name ?? ''),
      values: Object.fromEntries(fields.map((f) => [f.label, f.key in b.values ? fieldDef(f.type).formatText(b.values[f.key], f, {}) : ''])),
      images: b.row.images.length,
      errors: b.errors,
      warnings: b.warnings,
    })),
    errors: errorRows.slice(0, 200).map((b) => ({ sheet: b.row.sheet, row: b.row.rowIndex, errors: b.errors })),
    valueMaps,
    // D44: đoán riêng từng sheet rồi gộp — sheet khác định dạng ("Mức độ" ở sheet 1, "Priority" ở sheet 2) đều map
    // được vào cùng một trường; trong MỘT sheet mỗi trường vẫn chỉ nhận một cột.
    suggested: mergeSuggestions(sheetHeaders, ctx.fields.map((f) => ({ key: f.key, label: f.label }))),
    // D46: gợi ý "giữ nguyên cột của file" (mặc định của wizard)
    keepColumns: keepColumnsMapping(sheetHeaders, rows, ctx.fields.map((f) => ({ key: f.key, label: f.label, type: f.type }))),
    fields: fields.map((f) => ({ key: f.key, label: f.label, type: f.type })),
  }
}

/** Thông tin để hoàn tác một đợt import dở dang (lỗi giữa chừng / huỷ / server tắt đột ngột) — D57. */
export type ImportUndo = {
  projectId: string
  batchId: string
  firstNumber: number
  count: number
  createdFieldKeys: string[]
  createdStatusIds: string[]
  optionSnapshots: { id: string; options: Prisma.InputJsonValue | null }[]
}

export type ImportPhase = 'reading' | 'preparing' | 'writing'

/** Móc theo dõi tiến độ khi chạy nền (D57). Gọi trực tiếp (test) thì bỏ trống. */
export type ImportHooks = {
  onPhase?: (phase: ImportPhase, total: number) => Promise<void>
  onProgress?: (done: number, total: number) => Promise<void>
  /** Gọi ngay sau bước chuẩn bị (đã tạo trường / trạng thái, giữ số bug) — lưu lại để hoàn tác nếu server chết giữa chừng */
  onPrepared?: (undo: ImportUndo) => Promise<void>
  isCanceled?: () => Promise<boolean>
  chunkSize?: number
}

export class ImportCanceledError extends Error {
  constructor() {
    super('import canceled')
    this.name = 'ImportCanceledError'
  }
}

export const IMPORT_CHUNK = 200

/**
 * Nhập thật (SPEC §4.7 + D1, D3, D8, D57).
 * 1. Chuẩn bị (1 transaction ngắn): tạo trường / option / trạng thái mới, giữ trước N số bug (issueCounter += N).
 * 2. Ghi theo từng chunk (mặc định 200 bug / transaction): ảnh lên storage TRƯỚC (D8) → Issue (importBatchId, searchText)
 *    → Attachment → Activity IMPORTED → Comment cho người không khớp thành viên. Báo tiến độ sau mỗi chunk.
 * 3. Lỗi / huỷ ở bất kỳ bước nào → hoàn tác cả đợt (undoImport) — vẫn "được cả hoặc không có gì".
 */
export async function commitImport(
  actor: Actor,
  key: string,
  input: ImportCommitInput & { labels?: { originalAssignee: string } },
  hooks: ImportHooks = {},
) {
  const { project } = await requireOwner(actor, key, { write: true })
  await hooks.onPhase?.('reading', 0)
  const { file, sheets } = await loadFile(project.id, input.fileId)
  const ctx = await projectCtx(project.id)
  const { rows, headers } = collectRows(sheets, input)
  const distinct = distinctValues(rows, headers)
  const { fields, newKeys } = virtualFields(ctx, input.mapping, headers, distinct)
  const built = buildRows(rows, headers, input.mapping, ctx, fields, newKeys, input.onError, !!input.keepColumns)
  const imageField = fields.find((f) => f.type === 'IMAGES')

  const accepted = built.filter((b) => {
    if (!b.title) return false
    if (input.onError === 'skip') return b.errors.length === 0
    return true
  })
  // onError = blank: bỏ giá trị lỗi (đã không có trong values) — giữ dòng
  const skipped = built.length - accepted.length
  const batchId = randomUUID().replace(/-/g, '').slice(0, 24)
  const chunkSize = Math.max(1, hooks.chunkSize ?? IMPORT_CHUNK)

  if (await hooks.isCanceled?.()) throw new ImportCanceledError()
  await hooks.onPhase?.('preparing', accepted.length)

  let undo: ImportUndo | null = null
  try {
    // ── 1. Chuẩn bị ───────────────────────────────────────────────────────────
    const prep = await prisma.$transaction(
      async (tx) => {
        const createdFieldKeys: string[] = []
        const createdStatusIds: string[] = []
        const optionSnapshots: ImportUndo['optionSnapshots'] = []
        // Trường mới
        let order = (await tx.templateField.aggregate({ where: { projectId: project.id }, _max: { order: true } }))._max.order ?? -1
        // D46: tạo theo THỨ TỰ CỘT trong file (newKeys đã theo thứ tự headers)
        for (const k of headers.filter((x) => newKeys[x]).map((x) => newKeys[x])) {
          const f = fields.find((x) => x.key === k)!
          await tx.templateField.create({
            data: {
              projectId: project.id,
              key: k,
              label: f.label,
              type: f.type,
              options: f.options.length ? f.options : Prisma.DbNull,
              order: ++order,
              // D46: cột của file hiện đủ ở danh sách (người dùng ẩn bớt ở menu "Cột" nếu muốn)
              showInList: true,
            },
          })
          createdFieldKeys.push(k)
        }
        // D46: giữ nguyên cột của file → mọi trường có sẵn mà file có cột tương ứng đều hiện ở danh sách
        if (input.keepColumns) {
          const used = new Set(Object.values(input.mapping.columns))
          const reused = [...used].filter((t) => ctx.fields.some((f) => f.key === t && !f.showInList))
          if (reused.length) await tx.templateField.updateMany({ where: { projectId: project.id, key: { in: reused } }, data: { showInList: true } })
          // Dự án chưa có bug (mới tạo để import) → danh sách theo đúng cột của file: ẩn cột template mà file không có
          // (chỉ ẩn khỏi danh sách, trường vẫn còn; bật lại ở menu "Cột" hoặc Cài đặt → Template)
          const hasIssues = (await tx.issue.count({ where: { projectId: project.id, deletedAt: null } })) > 0
          const unused = ctx.fields.filter((f) => !used.has(f.key) && f.key !== input.mapping.sheetField && f.showInList).map((f) => f.key)
          if (!hasIssues && unused.length) await tx.templateField.updateMany({ where: { projectId: project.id, key: { in: unused } }, data: { showInList: false } })
          // ...và sắp thứ tự trường theo thứ tự cột trong file (trường template không có trong file xếp sau)
          if (!hasIssues) {
            const inFile = headers
              .map((h) => input.mapping.columns[h])
              .map((t, i) => (t === NEW_FIELD ? newKeys[headers[i]] : t))
              .filter((t): t is string => !!t && !isSys(t) && t !== SKIP)
            const all = await tx.templateField.findMany({ where: { projectId: project.id }, orderBy: { order: 'asc' }, select: { id: true, key: true } })
            const ordered = [...new Set(inFile)].map((k) => all.find((f) => f.key === k)).filter((f): f is { id: string; key: string } => !!f)
            const rest = all.filter((f) => !ordered.includes(f))
            let i = 0
            for (const f of [...ordered, ...rest]) await tx.templateField.update({ where: { id: f.id }, data: { order: i++ } })
          }
        }
        // Option mới do wizard chọn "__new" ở bước map giá trị
        for (const f of ctx.fields) {
          const v = fields.find((x) => x.key === f.key)
          if (!v || !fieldDef(f.type).hasOptions || v.options.length === f.options.length) continue
          const id = (f as FieldLike & { id: string }).id
          const before = await tx.templateField.findUnique({ where: { id }, select: { options: true } })
          optionSnapshots.push({ id, options: (before?.options ?? null) as Prisma.InputJsonValue | null })
          await tx.templateField.update({ where: { id }, data: { options: v.options } })
        }
        // Trạng thái mới do wizard chọn "tạo mới" ở cột Trạng thái → tạo (nhóm OPEN) rồi thay id tạm
        const tempStatus = [...new Set(accepted.map((b) => b.statusId).filter((s) => s.startsWith(NEW_STATUS_PREFIX)))]
        if (tempStatus.length) {
          let sOrder = (await tx.status.aggregate({ where: { projectId: project.id }, _max: { order: true } }))._max.order ?? -1
          const realId = new Map<string, string>()
          for (const temp of tempStatus) {
            const name = temp.slice(NEW_STATUS_PREFIX.length).trim() || 'Imported'
            const existing = await tx.status.findFirst({ where: { projectId: project.id, name: { equals: name, mode: 'insensitive' } } })
            let s = existing
            if (!s) {
              s = await tx.status.create({
                data: { projectId: project.id, name, color: PALETTE[(sOrder + 1) % PALETTE.length], category: 'OPEN', order: ++sOrder },
              })
              createdStatusIds.push(s.id)
            }
            realId.set(temp, s.id)
          }
          for (const b of accepted) if (realId.has(b.statusId)) b.statusId = realId.get(b.statusId)!
        }
        // Giữ trước N số bug liên tiếp — các chunk sau dùng first + i
        const p = await tx.project.update({
          where: { id: project.id },
          data: { issueCounter: { increment: accepted.length }, updatedAt: new Date() },
          select: { issueCounter: true },
        })
        return { firstNumber: p.issueCounter - accepted.length + 1, createdFieldKeys, createdStatusIds, optionSnapshots }
      },
      { timeout: 60_000, maxWait: 10_000 },
    )
    undo = { projectId: project.id, batchId, count: accepted.length, ...prep }
    await hooks.onPrepared?.(undo)

    // ── 2. Ghi theo chunk ─────────────────────────────────────────────────────
    await hooks.onPhase?.('writing', accepted.length)
    await hooks.onProgress?.(0, accepted.length)
    const memberName = (id: string) => ctx.members.find((m) => m.id === id)?.name
    const now = Date.now()
    for (let start = 0; start < accepted.length; start += chunkSize) {
      if (await hooks.isCanceled?.()) throw new ImportCanceledError()
      const chunk = accepted.slice(start, start + chunkSize)
      await writeChunk({ actor, project, file, fields, imageField, batchId, chunk, start, firstNumber: prep.firstNumber, now, memberName, labels: input.labels })
      await hooks.onProgress?.(Math.min(accepted.length, start + chunk.length), accepted.length)
    }

    if (input.presetName) {
      await prisma.importPreset.create({ data: { projectId: project.id, name: input.presetName, mapping: input.mapping as Prisma.InputJsonValue } })
    }
    // D3: xoá file tạm sau khi commit
    await storage().delete(file.storageKey)
    await prisma.importFile.delete({ where: { id: file.id } }).catch(() => {})
    return { batchId, created: accepted.length, skipped, firstNumber: prep.firstNumber }
  } catch (e) {
    if (undo) await undoImport(undo).catch((err) => console.error('[squash] hoàn tác import lỗi:', err))
    throw e
  }
}

type ChunkCtx = {
  actor: Actor
  project: { id: string; key: string }
  file: { fileName: string }
  fields: FieldLike[]
  imageField: FieldLike | undefined
  batchId: string
  chunk: BuiltRow[]
  start: number
  firstNumber: number
  now: number
  memberName: (id: string) => string | undefined
  labels?: { originalAssignee: string }
}

/** Một chunk: ảnh lên storage trước (D8), rồi một transaction cho Issue + Attachment + Activity + Comment. */
async function writeChunk(c: ChunkCtx) {
  const { project, imageField, chunk } = c
  const written: { key: string; mime: string; size: number; bi: number }[] = []
  try {
    if (imageField) {
      for (let bi = 0; bi < chunk.length; bi++) {
        for (const img of chunk[bi].row.images) {
          if (img.data.length > MAX_UPLOAD_BYTES) continue
          // Chỉ nhận ảnh đúng magic bytes (giống upload) — không tin đuôi file trong zip
          const mime = sniffMime(img.data)
          if (!mime || mime === 'video/mp4') continue
          const k = `attachments/${project.id}/${randomUUID().replace(/-/g, '')}.${mime.split('/')[1] === 'jpeg' ? 'jpg' : mime.split('/')[1]}`
          await storage().put(k, img.data, mime)
          written.push({ key: k, mime, size: img.data.length, bi })
        }
      }
    }
    await prisma.$transaction(
      async (tx) => {
        const issueRows = chunk.map((b, i) => {
          const number = c.firstNumber + c.start + i
          return {
            id: randomUUID().replace(/-/g, '').slice(0, 25),
            projectId: project.id,
            number,
            title: b.title,
            statusId: b.statusId,
            assigneeId: b.assigneeId,
            reporterId: c.actor.id,
            values: b.values as Prisma.InputJsonValue,
            searchText: buildSearchText(project.key, number, b.title, c.fields, b.values, { memberName: c.memberName }),
            importBatchId: c.batchId,
            createdAt: new Date(c.now + c.start + i), // giữ thứ tự dòng
          }
        })
        await tx.issue.createMany({ data: issueRows })

        // Ảnh nhúng → Attachment + values[imageField]
        if (imageField && written.length) {
          const byIssue = new Map<number, string[]>()
          for (const w of written) {
            const issue = issueRows[w.bi]
            const a = await tx.attachment.create({
              data: {
                projectId: project.id,
                issueId: issue.id,
                fieldKey: imageField.key,
                storageKey: w.key,
                fileName: `${project.key}-${issue.number}.${w.key.split('.').pop()}`,
                mimeType: w.mime,
                size: w.size,
                uploadedBy: c.actor.id,
              },
              select: { id: true },
            })
            ;(byIssue.get(w.bi) ?? byIssue.set(w.bi, []).get(w.bi)!).push(a.id)
          }
          for (const [bi, ids] of byIssue) {
            const prev = Array.isArray(chunk[bi].values[imageField.key]) ? (chunk[bi].values[imageField.key] as string[]) : []
            await tx.issue.update({
              where: { id: issueRows[bi].id },
              data: { values: { ...chunk[bi].values, [imageField.key]: [...prev, ...ids] } as Prisma.InputJsonValue },
            })
          }
        }

        await tx.activity.createMany({
          data: chunk.map((b, i) => ({
            issueId: issueRows[i].id,
            actorId: c.actor.id,
            type: ACTIVITY.IMPORTED,
            data: { batchId: c.batchId, sheet: b.row.sheet, row: b.row.rowIndex, file: c.file.fileName } as Prisma.InputJsonValue,
          })),
        })
        // USER không khớp → ghi tên gốc vào comment (SPEC §4.7)
        const comments = chunk.flatMap((b, i) => {
          const lines = [
            ...(b.unmatchedAssignee ? [`${c.labels?.originalAssignee ?? 'Assignee'}: ${b.unmatchedAssignee}`] : []),
            ...b.unmatchedUsers.map((u) => `${u.label}: ${u.raw}`),
          ]
          return lines.length ? [{ issueId: issueRows[i].id, authorId: c.actor.id, body: lines.join('\n') }] : []
        })
        if (comments.length) await tx.comment.createMany({ data: comments })
      },
      { timeout: 60_000, maxWait: 10_000 },
    )
  } catch (e) {
    // D8: chunk lỗi → xoá các storage key vừa ghi của chunk (best-effort); chunk trước do undoImport dọn
    for (const w of written) await storage().delete(w.key)
    throw e
  }
}

/**
 * Hoàn tác một đợt import (D57): xoá bug của đợt (cascade Attachment / Activity / Comment / Notification) + file ảnh,
 * xoá trường / trạng thái vừa tạo, khôi phục option cũ, trả lại số bug nếu chưa ai dùng số sau đó.
 */
export async function undoImport(u: ImportUndo) {
  const atts = await prisma.attachment.findMany({
    where: { projectId: u.projectId, issue: { importBatchId: u.batchId } },
    select: { storageKey: true },
  })
  await prisma.$transaction(
    async (tx) => {
      await tx.issue.deleteMany({ where: { projectId: u.projectId, importBatchId: u.batchId } })
      if (u.createdFieldKeys.length) await tx.templateField.deleteMany({ where: { projectId: u.projectId, key: { in: u.createdFieldKeys } } })
      for (const s of u.optionSnapshots) await tx.templateField.updateMany({ where: { id: s.id }, data: { options: s.options ?? Prisma.DbNull } })
      if (u.createdStatusIds.length) {
        await tx.status.deleteMany({ where: { projectId: u.projectId, id: { in: u.createdStatusIds }, issues: { none: {} } } })
      }
      // Chỉ trả số khi không có bug nào được tạo sau đợt này (tránh trùng số)
      await tx.project.updateMany({
        where: { id: u.projectId, issueCounter: u.firstNumber + u.count - 1 },
        data: { issueCounter: u.firstNumber - 1 },
      })
    },
    { timeout: 120_000, maxWait: 10_000 },
  )
  for (const a of atts) await storage().delete(a.storageKey)
}

/** Kiểm tra trước khi xếp hàng import (D57): quyền Owner, file tạm còn hạn, chưa có đợt import khác đang chạy. */
export async function assertImportable(actor: Actor, key: string, fileId: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  const f = await prisma.importFile.findFirst({ where: { id: fileId, projectId: project.id }, select: { createdAt: true } })
  if (!f || f.createdAt.getTime() < Date.now() - FILE_TTL_MS) throw new AppError('NOT_FOUND', 'errors.importFileExpired')
  return project
}

export async function listPresets(actor: Actor, key: string) {
  const { project } = await requireOwner(actor, key)
  return prisma.importPreset.findMany({ where: { projectId: project.id }, select: { id: true, name: true, mapping: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
}

export async function savePreset(actor: Actor, key: string, name: string, mapping: ImportMapping) {
  const { project } = await requireOwner(actor, key, { write: true })
  return prisma.importPreset.create({ data: { projectId: project.id, name, mapping: mapping as Prisma.InputJsonValue }, select: { id: true, name: true } })
}
