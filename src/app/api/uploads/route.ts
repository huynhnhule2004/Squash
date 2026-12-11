import { handler } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { MAX_UPLOAD_BYTES, uploadAttachment } from '@/lib/services/attachments'
import { projectKeySchema } from '@/lib/validators/projects'
import { z } from '@/lib/validators/zod-i18n'

const fieldKeySchema = z.string().regex(/^[a-z][a-z0-9_]{0,59}$/).optional()

/** POST /api/uploads — multipart { file, projectKey, fieldKey? } → { id, url, fileName } (SPEC §6, D2). */
export const POST = handler(
  async ({ req, user }) => {
    const len = Number(req.headers.get('content-length') ?? 0)
    if (len > MAX_UPLOAD_BYTES + 64 * 1024) throw new AppError('PAYLOAD_TOO_LARGE', 'errors.payloadTooLarge')
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) throw AppError.validation({ file: { key: 'errors.required' } })
    if (file.size > MAX_UPLOAD_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', 'errors.payloadTooLarge')
    const projectKey = projectKeySchema.parse(form.get('projectKey'))
    const fieldKey = fieldKeySchema.parse(form.get('fieldKey') ?? undefined)
    const r = await uploadAttachment(user, {
      projectKey,
      fieldKey,
      fileName: file.name,
      data: Buffer.from(await file.arrayBuffer()),
    })
    return { id: r.id, url: r.url, fileName: r.fileName, mimeType: r.mimeType }
  },
  { status: 201 },
)
