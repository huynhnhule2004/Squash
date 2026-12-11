// Kiểu dùng chung client + server cho trường tuỳ biến (không import Prisma runtime).
import { z } from '@/lib/validators/zod-i18n'

export const FIELD_TYPES = [
  'TEXT',
  'TEXTAREA',
  'NUMBER',
  'SELECT',
  'MULTISELECT',
  'DATE',
  'USER',
  'URL',
  'CHECKBOX',
  'IMAGES',
] as const
export type FieldType = (typeof FIELD_TYPES)[number]

export const STATUS_CATEGORIES = ['OPEN', 'IN_PROGRESS', 'DONE'] as const
export type StatusCategory = (typeof STATUS_CATEGORIES)[number]

export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/)

export const fieldOptionSchema = z.object({
  value: z.string().trim().min(1).max(100),
  color: colorSchema,
})
export type FieldOption = z.infer<typeof fieldOptionSchema>

export const fieldOptionsSchema = z.array(fieldOptionSchema).max(200)

/** Đọc cột Json `options` an toàn (không ép kiểu `as`). */
export function parseOptions(raw: unknown): FieldOption[] {
  const r = fieldOptionsSchema.safeParse(raw)
  return r.success ? r.data : []
}

/** Phần TemplateField mà registry / form cần. */
export type FieldLike = {
  id?: string
  key: string
  label: string
  type: FieldType
  required: boolean
  options: FieldOption[]
  helpText?: string | null
  order?: number
  showInList?: boolean
  rememberValue?: boolean
  archivedAt?: Date | string | null
}

export type StatusLike = {
  id: string
  name: string
  color: string
  category: StatusCategory
  order: number
  isDefault: boolean
}

/** `former`: đã rời dự án nhưng còn được chọn ở trường USER của bug (D42) — chỉ hiển thị, không chọn được. */
export type MemberLike = { id: string; name: string; email?: string; image?: string | null; former?: boolean }

export type IssueValues = Record<string, unknown>

/** Bảng màu gợi ý cho option / trạng thái. */
export const PALETTE = [
  '#6b7280',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
] as const
