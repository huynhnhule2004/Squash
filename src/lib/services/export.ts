import 'server-only'
import { createTranslator } from 'next-intl'
import en from '../../../messages/en.json'
import vi from '../../../messages/vi.json'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { writeDocx, type DocxBug } from '@/lib/docx/write'
import { IMPORT_LIMITS } from '@/lib/excel/limits'
import { writeCsv, writeXlsx, type ExportColumn, type ExportSheet } from '@/lib/excel/write'
import { storage } from '@/lib/storage'
import { fieldDef, type ExcelCell, type FormatCtx } from '@/lib/fields/registry'
import type { Actor } from '@/lib/permissions'
import type { ListIssuesQuery } from '@/lib/validators/list'
import { fileUrl } from './attachments'
import { fieldsOf } from './fields'
import { listIssueIds } from './issue-list'
import { readValues } from './issues'
import { listPeople } from './members'
import { statusesOf } from './statuses'
import { requireMember } from '@/lib/permissions'

/** Ngày lịch theo giờ Việt Nam (khớp bộ lọc from/to của danh sách) → Date UTC 00:00 để Excel hiển thị đúng ngày. */
function vnDate(d: Date) {
  const [y, m, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day))
}

export const EXPORT_CHUNK = 1000

export type ExportPhase = 'collecting' | 'images' | 'building'

/** Móc theo dõi tiến độ khi chạy nền (D57). */
export type ExportHooks = {
  onPhase?: (phase: ExportPhase, total: number) => Promise<void>
  onProgress?: (done: number, total: number) => Promise<void>
  isCanceled?: () => Promise<boolean>
}

export class ExportCanceledError extends Error {
  constructor() {
    super('export canceled')
    this.name = 'ExportCanceledError'
  }
}

type IssueRow = { id: string; number: number; title: string; statusId: string; assigneeId: string | null; reporterId: string; values: unknown; createdAt: Date }

/**
 * Export đúng các bug đang lọc (SPEC §4.7) — cùng bộ lọc với danh sách, không phân trang.
 * Cột: ID, Tiêu đề, Trạng thái, Người được giao, Người tạo, Ngày tạo (header theo ngôn ngữ người export — D26),
 * rồi trường tuỳ biến theo order (header = label). IMAGES → URL tuyệt đối (D7).
 */
export async function exportIssues(
  actor: Actor,
  key: string,
  query: ListIssuesQuery,
  opts: { format: 'xlsx' | 'csv' | 'docx'; splitBy?: string; origin: string; locale: string },
  hooks: ExportHooks = {},
) {
  const { project } = await requireMember(actor, key)
  // Không dùng getTranslations: export chạy nền (D57) không có request context → dịch thẳng từ messages
  const t = exportTranslator(opts.locale)
  await hooks.onPhase?.('collecting', 0)
  const [fields, statuses, members] = await Promise.all([fieldsOf(project.id), statusesOf(project.id), listPeople(project.id)])
  const ids = await listIssueIds(actor, key, query)
  // Đọc theo chunk (D57) — tránh một câu IN(...) khổng lồ, báo được tiến độ
  const issues: IssueRow[] = []
  await hooks.onPhase?.('collecting', ids.length)
  for (let i = 0; i < ids.length; i += EXPORT_CHUNK) {
    if (await hooks.isCanceled?.()) throw new ExportCanceledError()
    issues.push(
      ...(await prisma.issue.findMany({
        where: { id: { in: ids.slice(i, i + EXPORT_CHUNK).map((x) => x.id) } },
        select: { id: true, number: true, title: true, statusId: true, assigneeId: true, reporterId: true, values: true, createdAt: true },
      })),
    )
    await hooks.onProgress?.(Math.min(ids.length, i + EXPORT_CHUNK), ids.length)
  }
  const order = new Map(ids.map((r, i) => [r.id, i]))
  issues.sort((a, b) => order.get(a.id)! - order.get(b.id)!)

  const reporterIds = [...new Set(issues.map((i) => i.reporterId))]
  const reporters = new Map(
    (await prisma.user.findMany({ where: { id: { in: reporterIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
  )
  const attIds = new Set<string>()
  for (const i of issues) {
    const v = readValues(i.values)
    for (const f of fields) if (f.type === 'IMAGES' && Array.isArray(v[f.key])) (v[f.key] as unknown[]).forEach((x) => typeof x === 'string' && attIds.add(x))
  }
  const atts = attIds.size
    ? await prisma.attachment.findMany({
        where: { id: { in: [...attIds] }, projectId: project.id },
        select: { id: true, fileName: true, storageKey: true, mimeType: true, size: true },
      })
    : []
  const attMap = new Map(atts.map((a) => [a.id, { fileName: a.fileName, url: `${opts.origin}${fileUrl(a.id)}` }]))
  const memberName = (id: string) => members.find((m) => m.id === id)?.name ?? reporters.get(id)
  const ctx: FormatCtx = { memberName, attachment: (id) => attMap.get(id), locale: opts.locale }
  const statusById = new Map(statuses.map((s) => [s.id, s]))

  const columns: ExportColumn[] = [
    { header: t('colId'), width: 12 },
    { header: t('colTitle') },
    { header: t('colStatus') },
    { header: t('colAssignee') },
    { header: t('colReporter') },
    { header: t('colCreatedAt'), width: 14 },
    ...fields.map((f) => ({ header: f.label })),
  ]
  const toRow = (i: IssueRow): ExcelCell[] => {
    const v = readValues(i.values)
    const st = statusById.get(i.statusId)
    return [
      { value: `${project.key}-${i.number}` },
      { value: i.title },
      { value: st?.name ?? null, fill: st?.color },
      { value: i.assigneeId ? (memberName(i.assigneeId) ?? null) : null },
      { value: reporters.get(i.reporterId) ?? null },
      { value: vnDate(i.createdAt) },
      ...fields.map((f) => (v[f.key] === undefined ? { value: null } : fieldDef(f.type).toExcel(v[f.key], f, ctx))),
    ]
  }

  await hooks.onPhase?.('building', issues.length)
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')
  if (opts.format === 'docx') {
    const r = await buildDocx({ project, issues, fields, atts, attMap, ctx, statusById, reporters, memberName, t, hooks, locale: opts.locale })
    return { data: r, fileName: `${project.key}-${stamp}.docx`, contentType: DOCX_MIME, count: issues.length }
  }
  if (opts.format === 'csv') {
    return { data: writeCsv(columns, issues.map(toRow)), fileName: `${project.key}-${stamp}.csv`, contentType: 'text/csv; charset=utf-8', count: issues.length }
  }

  let sheets: ExportSheet[]
  const split = opts.splitBy ? fields.find((f) => f.key === opts.splitBy && f.type === 'SELECT') : undefined
  if (opts.splitBy && !split) throw AppError.validation({ splitBy: { key: 'errors.notInOptions' } })
  if (split) {
    const groups = new Map<string, ExcelCell[][]>()
    for (const o of split.options) groups.set(o.value, [])
    const empty: ExcelCell[][] = []
    for (const i of issues) {
      const val = readValues(i.values)[split.key]
      const bucket = typeof val === 'string' ? groups.get(val) : undefined
      ;(bucket ?? empty).push(toRow(i))
    }
    sheets = [...groups.entries()].filter(([, rows]) => rows.length).map(([name, rows]) => ({ name, columns, rows }))
    if (empty.length) sheets.push({ name: t('emptySheet'), columns, rows: empty })
    if (!sheets.length) sheets = [{ name: project.key, columns, rows: [] }]
  } else {
    sheets = [{ name: project.key, columns, rows: issues.map(toRow) }]
  }
  return {
    data: await writeXlsx(sheets),
    fileName: `${project.key}-${stamp}.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    count: issues.length,
  }
}

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
/** Ảnh nhúng tối đa — bằng giới hạn import (D36) để file Word export ra import ngược lại được (D58). */
const DOCX_MAX_IMAGES = IMPORT_LIMITS.maxImages
const DOCX_MAX_IMAGE_BYTES = IMPORT_LIMITS.maxImageBytesTotal
const EMBEDDABLE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

type Translator = ReturnType<typeof exportTranslator>

function exportTranslator(locale: string) {
  return createTranslator({ locale, messages: locale === 'en' ? en : vi, namespace: 'export' })
}

/**
 * D58 — export Word: mỗi bug "Bug N: tiêu đề" (Heading 2) + "- Trường: giá trị" + ảnh nhúng ngay dưới trường ảnh.
 * Ảnh đọc từ storage; vượt giới hạn / video / mất file → ghi link về Squash thay vì nhúng.
 */
async function buildDocx(a: {
  project: { key: string; name: string }
  issues: IssueRow[]
  fields: Awaited<ReturnType<typeof fieldsOf>>
  atts: { id: string; fileName: string; storageKey: string; mimeType: string; size: number }[]
  attMap: Map<string, { fileName: string; url: string }>
  ctx: FormatCtx
  statusById: Map<string, { name: string }>
  reporters: Map<string, string | null>
  memberName: (id: string) => string | null | undefined
  t: Translator
  hooks: ExportHooks
  locale: string
}) {
  const { t, fields, ctx } = a
  const attById = new Map(a.atts.map((x) => [x.id, x]))
  const imageFields = fields.filter((f) => f.type === 'IMAGES')
  const textFields = fields.filter((f) => f.type !== 'IMAGES')

  // Chọn trước ảnh sẽ nhúng (theo thứ tự bug) để biết tổng và báo tiến độ đọc ảnh
  let budgetN = DOCX_MAX_IMAGES
  let budgetBytes = DOCX_MAX_IMAGE_BYTES
  let skipped = 0
  const embed = new Set<string>()
  for (const i of a.issues) {
    const v = readValues(i.values)
    for (const f of imageFields) {
      for (const id of Array.isArray(v[f.key]) ? (v[f.key] as unknown[]) : []) {
        const att = typeof id === 'string' ? attById.get(id) : undefined
        if (!att || !EMBEDDABLE.has(att.mimeType)) continue
        if (budgetN > 0 && att.size <= budgetBytes) {
          embed.add(att.id)
          budgetN--
          budgetBytes -= att.size
        } else skipped++
      }
    }
  }

  await a.hooks.onPhase?.('images', embed.size)
  const data = new Map<string, Buffer>()
  let loaded = 0
  for (const id of embed) {
    if (loaded % 20 === 0 && (await a.hooks.isCanceled?.())) throw new ExportCanceledError()
    const att = attById.get(id)!
    const buf = await storage().get(att.storageKey)
    if (buf) data.set(id, buf)
    loaded++
    await a.hooks.onProgress?.(loaded, embed.size)
  }

  await a.hooks.onPhase?.('building', a.issues.length)
  // D26: vi → dd/MM/yyyy, en → MMM d, yyyy
  const date = new Intl.DateTimeFormat(
    a.locale === 'en' ? 'en-US' : 'vi-VN',
    a.locale === 'en'
      ? { timeZone: 'Asia/Ho_Chi_Minh', month: 'short', day: 'numeric', year: 'numeric' }
      : { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' },
  )
  const bugs: DocxBug[] = a.issues.map((i) => {
    const v = readValues(i.values)
    const st = a.statusById.get(i.statusId)
    const sysFields = [
      { label: t('colId'), value: `${a.project.key}-${i.number}` },
      { label: t('colStatus'), value: st?.name ?? '' },
      { label: t('colAssignee'), value: i.assigneeId ? (a.memberName(i.assigneeId) ?? '') : '' },
      { label: t('colReporter'), value: a.reporters.get(i.reporterId) ?? '' },
      { label: t('colCreatedAt'), value: date.format(i.createdAt) },
    ]
    return {
      title: i.title,
      fields: [
        ...sysFields,
        ...textFields.map((f) => ({ label: f.label, value: v[f.key] === undefined ? '' : fieldDef(f.type).formatText(v[f.key], f, ctx) })),
      ],
      imageFields: imageFields.map((f) => {
        const ids = (Array.isArray(v[f.key]) ? (v[f.key] as unknown[]) : []).filter((x): x is string => typeof x === 'string')
        return {
          label: f.label,
          images: ids.filter((id) => data.has(id)).map((id) => ({ data: data.get(id)!, mime: attById.get(id)!.mimeType })),
          links: ids.filter((id) => !data.has(id)).map((id) => a.attMap.get(id)?.url ?? '').filter(Boolean),
        }
      }),
    }
  })
  return writeDocx(
    {
      title: a.project.name,
      subtitle: t('docSubtitle', { count: a.issues.length, date: date.format(new Date()) }),
      note: skipped ? t('docImagesLinked', { count: skipped, max: DOCX_MAX_IMAGES }) : undefined,
      bugs,
    },
    (done, total) => a.hooks.onProgress?.(done, total) ?? Promise.resolve(),
  )
}
