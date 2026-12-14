import { FIELD_TYPES, STATUS_CATEGORIES, colorSchema, fieldOptionsSchema } from '@/lib/fields/types'
import { BUILTIN_TEMPLATE_IDS } from '@/lib/templates'
import { emailSchema } from './auth'
import { z } from './zod-i18n'

export const projectKeySchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,5}$/, { message: 'errors.projectKeyFormat' }))

export const createProjectInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    key: projectKeySchema,
    description: z.string().trim().max(2000).optional().nullable(),
    templateId: z.enum(BUILTIN_TEMPLATE_IDS).optional(),
    fromProjectKey: projectKeySchema.optional(),
  })
  .refine((v) => !(v.templateId && v.fromProjectKey), { message: 'errors.invalid', path: ['templateId'] })
export type CreateProjectInput = z.infer<typeof createProjectInput>

export const updateProjectInput = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  archived: z.boolean().optional(),
})
export type UpdateProjectInput = z.infer<typeof updateProjectInput>

/** D64: xoá vĩnh viễn — gõ lại mã dự án để xác nhận. */
export const deleteProjectInput = z.object({ confirmKey: z.string().trim().min(1).max(10) })
export type DeleteProjectInput = z.infer<typeof deleteProjectInput>

export const roleSchema = z.enum(['OWNER', 'MEMBER'])

export const inviteMemberInput = z.object({ email: emailSchema, role: roleSchema.default('MEMBER') })
export type InviteMemberInput = z.infer<typeof inviteMemberInput>

export const updateMemberInput = z.object({ role: roleSchema })

export const fieldInput = z.object({
  label: z.string().trim().min(1).max(100),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(false),
  helpText: z.string().trim().max(500).nullable().optional(),
  showInList: z.boolean().default(true),
  rememberValue: z.boolean().default(false),
  options: fieldOptionsSchema.optional(),
})
export type FieldInput = z.infer<typeof fieldInput>

export const updateFieldInput = z.object({
  label: z.string().trim().min(1).max(100).optional(),
  type: z.enum(FIELD_TYPES).optional(),
  required: z.boolean().optional(),
  helpText: z.string().trim().max(500).nullable().optional(),
  showInList: z.boolean().optional(),
  rememberValue: z.boolean().optional(),
  options: fieldOptionsSchema.optional(),
  /** Xoá option đang dùng: gộp giá trị cũ sang option khác { [oldValue]: newValue } */
  mergeOptions: z.record(z.string(), z.string()).optional(),
  /** Đổi tên option: { [oldValue]: newValue } — cập nhật values của bug */
  renameOptions: z.record(z.string(), z.string()).optional(),
  archived: z.boolean().optional(),
})
export type UpdateFieldInput = z.infer<typeof updateFieldInput>

export const reorderInput = z.object({ ids: z.array(z.string().min(1)).min(1).max(500) })

export const statusInput = z.object({
  name: z.string().trim().min(1).max(50),
  color: colorSchema,
  category: z.enum(STATUS_CATEGORIES),
  isDefault: z.boolean().optional(),
})
export type StatusInput = z.infer<typeof statusInput>

export const updateStatusInput = statusInput.partial()
export type UpdateStatusInput = z.infer<typeof updateStatusInput>
