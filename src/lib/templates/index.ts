// Template mẫu (SPEC §7) + định dạng JSON xuất / nhập template (cùng định dạng — D24).
import { z } from '@/lib/validators/zod-i18n'
import { FIELD_TYPES, STATUS_CATEGORIES, colorSchema } from '@/lib/fields/types'
import blank from './blank.json'
import bugReport from './bug-report.json'
import qaDevHandoff from './qa-dev-handoff.json'
import webQa from './web-qa.json'

/** Chuỗi có thể là string thường hoặc { vi, en } (template mẫu song ngữ — D24). */
const i18nText = z.union([z.string().max(200), z.object({ vi: z.string().max(200), en: z.string().max(200) })])
export type I18nText = z.infer<typeof i18nText>

export const templateFieldJson = z.object({
  key: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,59}$/)
    .optional(),
  label: i18nText,
  type: z.enum(FIELD_TYPES),
  required: z.boolean().optional(),
  helpText: i18nText.nullable().optional(),
  showInList: z.boolean().optional(),
  rememberValue: z.boolean().optional(),
  options: z.array(z.object({ value: i18nText, color: colorSchema })).max(200).optional(),
})

export const templateStatusJson = z.object({
  name: i18nText,
  color: colorSchema,
  category: z.enum(STATUS_CATEGORIES),
  isDefault: z.boolean().optional(),
})

export const templateJson = z.object({
  version: z.literal(1).optional(),
  id: z.string().optional(),
  name: i18nText.optional(),
  description: i18nText.optional(),
  fields: z.array(templateFieldJson).max(100),
  statuses: z.array(templateStatusJson).max(50),
})
export type TemplateJson = z.infer<typeof templateJson>

export const BUILTIN_TEMPLATE_IDS = ['web-qa', 'qa-dev-handoff', 'bug-report', 'blank'] as const
export type BuiltinTemplateId = (typeof BUILTIN_TEMPLATE_IDS)[number]

const builtins: Record<BuiltinTemplateId, TemplateJson> = {
  'web-qa': templateJson.parse(webQa),
  'qa-dev-handoff': templateJson.parse(qaDevHandoff),
  'bug-report': templateJson.parse(bugReport),
  blank: templateJson.parse(blank),
}

export function getBuiltinTemplate(id: BuiltinTemplateId): TemplateJson {
  return builtins[id]
}

/** Chọn chuỗi theo locale người tạo (D24). */
export function pickText(t: I18nText | null | undefined, locale: string): string {
  if (t === null || t === undefined) return ''
  if (typeof t === 'string') return t
  return locale === 'en' ? t.en : t.vi
}

export function listBuiltinTemplates(locale: string) {
  return BUILTIN_TEMPLATE_IDS.map((id) => {
    const t = builtins[id]
    return {
      id,
      name: pickText(t.name, locale),
      description: pickText(t.description, locale),
      fieldCount: t.fields.length,
      statusCount: t.statuses.length,
    }
  })
}
