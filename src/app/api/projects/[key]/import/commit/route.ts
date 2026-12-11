import { getTranslations } from 'next-intl/server'
import { handler } from '@/lib/api'
import { commitImport } from '@/lib/services/import'
import { importCommitInput } from '@/lib/validators/import'

type P = { key: string }

/** POST → nhập thật → { batchId, created, skipped } (SPEC §6). */
export const POST = handler<P>(async ({ user, params, json }) => {
  const t = await getTranslations('import')
  return commitImport(user, params.key, {
    ...importCommitInput.parse(await json()),
    labels: { originalAssignee: t('originalAssignee') },
  })
})
