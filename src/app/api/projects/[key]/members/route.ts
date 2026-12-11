import { handler } from '@/lib/api'
import * as members from '@/lib/services/members'
import { inviteMemberInput } from '@/lib/validators/projects'

type P = { key: string }

export const GET = handler<P>(async ({ user, params }) => members.listMembers(user, params.key))

export const POST = handler<P>(
  async ({ user, params, json }) => members.inviteMember(user, params.key, inviteMemberInput.parse(await json())),
  { status: 201 },
)
