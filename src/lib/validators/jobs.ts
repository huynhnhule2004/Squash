import { importCommitInput } from './import'
import { listIssuesQuery } from './list'
import { z } from './zod-i18n'

/** Input lưu trong BackgroundJob.input (D57) — parse lại bằng zod khi runner đọc ra. */
export const importJobInput = importCommitInput.extend({
  labels: z.object({ originalAssignee: z.string().max(200) }).optional(),
  fileName: z.string().max(200).optional(),
})
export type ImportJobInput = z.infer<typeof importJobInput>

export const exportFormat = z.object({
  format: z.enum(['xlsx', 'csv', 'docx']).default('xlsx'),
  splitBy: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/).optional(),
})

export const exportJobInput = exportFormat.extend({
  query: listIssuesQuery,
  origin: z.string().max(300),
  locale: z.enum(['vi', 'en']).default('vi'),
})
export type ExportJobInput = z.infer<typeof exportJobInput>

/** Kết quả / lỗi lưu trong JSON — đọc ra qua zod, không ép kiểu. */
export const jobError = z.object({ key: z.string(), params: z.record(z.string(), z.union([z.string(), z.number()])).optional() })
export const importJobResult = z.object({ batchId: z.string(), created: z.number(), skipped: z.number() })
export const exportJobResult = z.object({ fileName: z.string(), contentType: z.string(), storageKey: z.string(), count: z.number() })
export const importUndoSchema = z.object({
  undo: z.object({
    projectId: z.string(),
    batchId: z.string(),
    firstNumber: z.number(),
    count: z.number(),
    createdFieldKeys: z.array(z.string()),
    createdStatusIds: z.array(z.string()),
    optionSnapshots: z.array(z.object({ id: z.string(), options: z.unknown() })),
  }),
})
