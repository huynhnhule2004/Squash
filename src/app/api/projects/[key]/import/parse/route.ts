import { handler } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { parseImport } from '@/lib/services/import'

type P = { key: string }

/** POST multipart { file } → { fileId, sheets: [{ name, headers, rowCount, sample }] } (SPEC §6). */
export const POST = handler<P>(async ({ req, user, params }) => {
  const form = await req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) throw AppError.validation({ file: { key: 'errors.required' } })
  return parseImport(user, params.key, { fileName: file.name, data: Buffer.from(await file.arrayBuffer()) })
})
