import { handler } from '@/lib/api'
import * as fields from '@/lib/services/fields'

type P = { key: string }

export const GET = handler<P>(async ({ user, params, searchParams }) =>
  fields.getTemplate(user, params.key, { includeArchived: searchParams.archived === '1' }),
)
