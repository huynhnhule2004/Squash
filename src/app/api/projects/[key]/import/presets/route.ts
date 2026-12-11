import { handler } from '@/lib/api'
import { listPresets, savePreset } from '@/lib/services/import'
import { presetInput } from '@/lib/validators/import'

type P = { key: string }

export const GET = handler<P>(async ({ user, params }) => listPresets(user, params.key))

export const POST = handler<P>(
  async ({ user, params, json }) => {
    const { name, mapping } = presetInput.parse(await json())
    return savePreset(user, params.key, name, mapping)
  },
  { status: 201 },
)
