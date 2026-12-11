import { handler } from '@/lib/api'
import * as projects from '@/lib/services/projects'
import { updateProjectInput } from '@/lib/validators/projects'

type P = { key: string }

export const GET = handler<P>(async ({ user, params }) => projects.getProject(user, params.key))

export const PATCH = handler<P>(async ({ user, params, json }) =>
  projects.updateProject(user, params.key, updateProjectInput.parse(await json())),
)

/** DELETE = archive (SPEC §6). */
export const DELETE = handler<P>(async ({ user, params }) => projects.archiveProject(user, params.key))
