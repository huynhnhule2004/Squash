import { handler } from '@/lib/api'
import { deleteUnattachedUpload } from '@/lib/services/attachments'
import { z } from '@/lib/validators/zod-i18n'

type P = { id: string }

/** D49 — xoá ảnh chưa gắn bug do chính mình tải lên (ảnh gốc sau khi chú thích). Luôn 204 trừ người ngoài (404). */
export const DELETE = handler<P>(async ({ user, params }) => {
  await deleteUnattachedUpload(user, z.string().min(1).max(64).parse(params.id))
})
