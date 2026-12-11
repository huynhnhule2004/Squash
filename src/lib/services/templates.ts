import 'server-only'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { uniqueKey } from '@/lib/fields/key'
import { parseOptions } from '@/lib/fields/types'
import { requireMember, requireOwner, type Actor } from '@/lib/permissions'
import { getBuiltinTemplate, pickText, templateJson, type BuiltinTemplateId, type TemplateJson } from '@/lib/templates'

type Tx = Prisma.TransactionClient

/** Chuyển TemplateJson (nhãn có thể song ngữ) thành dữ liệu tạo TemplateField/Status theo locale (D24). */
export function materializeTemplate(t: TemplateJson, locale: string) {
  const takenKeys = new Set<string>()
  const fields = t.fields.map((f, i) => {
    const label = pickText(f.label, locale).trim() || `Field ${i + 1}`
    const key = f.key && !takenKeys.has(f.key) ? f.key : uniqueKey(label, takenKeys)
    takenKeys.add(key)
    const seen = new Set<string>()
    const options = (f.options ?? [])
      .map((o) => ({ value: pickText(o.value, locale).trim(), color: o.color }))
      .filter((o) => o.value && !seen.has(o.value) && seen.add(o.value))
    return {
      key,
      label,
      type: f.type,
      required: f.required ?? false,
      helpText: pickText(f.helpText, locale) || null,
      showInList: f.showInList ?? true,
      rememberValue: f.rememberValue ?? false,
      options: options.length ? options : undefined,
      order: i,
    }
  })
  const statusNames = new Set<string>()
  const statuses = t.statuses
    .map((s) => ({ name: pickText(s.name, locale).trim(), color: s.color, category: s.category, isDefault: !!s.isDefault }))
    .filter((s) => s.name && !statusNames.has(s.name) && statusNames.add(s.name))
    .map((s, i) => ({ ...s, order: i }))
  // D14: đúng 1 mặc định
  const firstDefault = statuses.findIndex((s) => s.isDefault)
  statuses.forEach((s, i) => (s.isDefault = i === (firstDefault < 0 ? 0 : firstDefault)))
  return { fields, statuses }
}

export async function applyTemplate(tx: Tx, projectId: string, t: TemplateJson, locale: string) {
  const { fields, statuses } = materializeTemplate(t, locale)
  if (statuses.length === 0) throw new AppError('VALIDATION', 'errors.templateNoStatus')
  if (fields.length) {
    await tx.templateField.createMany({
      data: fields.map((f) => ({ ...f, projectId, options: f.options ?? undefined })),
    })
  }
  await tx.status.createMany({ data: statuses.map((s) => ({ ...s, projectId })) })
}

export function builtinTemplate(id: BuiltinTemplateId) {
  return getBuiltinTemplate(id)
}

/** Template của dự án hiện tại dưới dạng JSON (nhãn là chuỗi thường) — xuất / tạo dự án từ dự án khác. */
export async function exportTemplate(actor: Actor, key: string, opts: { anyMember?: boolean } = {}): Promise<TemplateJson> {
  const { project } = opts.anyMember ? await requireMember(actor, key) : await requireOwner(actor, key)
  return templateOfProject(project.id, project.name)
}

export async function templateOfProject(projectId: string, name?: string): Promise<TemplateJson> {
  const [fields, statuses] = await Promise.all([
    prisma.templateField.findMany({ where: { projectId, archivedAt: null }, orderBy: { order: 'asc' } }),
    prisma.status.findMany({ where: { projectId }, orderBy: { order: 'asc' } }),
  ])
  return {
    version: 1,
    name,
    fields: fields.map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      required: f.required,
      helpText: f.helpText,
      showInList: f.showInList,
      rememberValue: f.rememberValue,
      ...(parseOptions(f.options).length ? { options: parseOptions(f.options) } : {}),
    })),
    statuses: statuses.map((s) => ({ name: s.name, color: s.color, category: s.category, isDefault: s.isDefault })),
  }
}

/**
 * D12: nhập template JSON vào dự án đã có trường — thêm trường `key` mới, bỏ qua key đã có (báo lại);
 * trạng thái gộp theo `name`.
 */
export async function importTemplate(actor: Actor, key: string, raw: unknown, locale: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  const parsed = templateJson.safeParse(raw)
  if (!parsed.success) throw new AppError('VALIDATION', 'errors.templateInvalid')
  const { fields, statuses } = materializeTemplate(parsed.data, locale)

  return prisma.$transaction(async (tx) => {
    const existingFields = await tx.templateField.findMany({ where: { projectId: project.id }, select: { key: true, order: true } })
    const existingKeys = new Set(existingFields.map((f) => f.key))
    let order = existingFields.reduce((m, f) => Math.max(m, f.order), -1) + 1
    const skippedFields: string[] = []
    const addedFields: string[] = []
    for (const f of fields) {
      if (existingKeys.has(f.key)) {
        skippedFields.push(f.key)
        continue
      }
      await tx.templateField.create({ data: { ...f, order: order++, projectId: project.id, options: f.options ?? undefined } })
      existingKeys.add(f.key)
      addedFields.push(f.key)
    }

    const existingStatuses = await tx.status.findMany({ where: { projectId: project.id }, select: { name: true, order: true } })
    const names = new Set(existingStatuses.map((s) => s.name.toLowerCase()))
    let sOrder = existingStatuses.reduce((m, s) => Math.max(m, s.order), -1) + 1
    const addedStatuses: string[] = []
    for (const s of statuses) {
      if (names.has(s.name.toLowerCase())) continue
      // không đổi trạng thái mặc định của dự án khi nhập
      await tx.status.create({ data: { ...s, isDefault: false, order: sOrder++, projectId: project.id } })
      names.add(s.name.toLowerCase())
      addedStatuses.push(s.name)
    }
    await tx.project.update({ where: { id: project.id }, data: { updatedAt: new Date() } })
    return { addedFields, skippedFields, addedStatuses }
  })
}
