import { handler } from '@/lib/api'
import * as members from '@/lib/services/members'
import { updateMemberInput } from '@/lib/validators/projects'

type P = { key: string; userId: string }

export const PATCH = handler<P>(async ({ user, params, json }) =>
  members.updateMemberRole(user, params.key, params.userId, updateMemberInput.parse(await json()).role),
)

export const DELETE = handler<P>(async ({ user, params }) => {
  await members.removeMember(user, params.key, params.userId)
})
