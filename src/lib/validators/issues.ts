import { z } from './zod-i18n'

export const issueTitleSchema = z.string().trim().min(1).max(300)

export const createIssueInput = z.object({
  title: issueTitleSchema,
  statusId: z.string().min(1).optional(),
  assigneeId: z.string().min(1).nullable().optional(),
  values: z.record(z.string(), z.unknown()).default({}),
})
export type CreateIssueInput = z.infer<typeof createIssueInput>

export const updateIssueInput = z.object({
  title: issueTitleSchema.optional(),
  statusId: z.string().min(1).optional(),
  assigneeId: z.string().min(1).nullable().optional(),
  values: z.record(z.string(), z.unknown()).optional(),
})
export type UpdateIssueInput = z.infer<typeof updateIssueInput>

export const bulkUpdateInput = z.object({
  numbers: z.array(z.number().int().positive()).min(1).max(500),
  statusId: z.string().min(1).optional(),
  assigneeId: z.string().min(1).nullable().optional(),
})
export type BulkUpdateInput = z.infer<typeof bulkUpdateInput>

export const commentInput = z.object({ body: z.string().trim().min(1).max(10000) })

export const issueNumberSchema = z.coerce.number().int().positive().max(2_000_000_000)

/** D66: gắn một file đã tải xong (nền) vào trường ảnh của bug đã lưu. */
export const attachToIssueInput = z.object({ attachmentId: z.string().min(1).max(40), fieldKey: z.string().min(1).max(64) })
export type AttachToIssueInput = z.infer<typeof attachToIssueInput>
