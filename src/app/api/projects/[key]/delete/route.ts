import { handler } from '@/lib/api'
import * as projects from '@/lib/services/projects'
import { deleteProjectInput } from '@/lib/validators/projects'

type P = { key: string }

/** D64: xoá vĩnh viễn dự án (Owner, gõ lại mã dự án). DELETE /api/projects/[key] vẫn là "đóng dự án" (SPEC §6). */
export const POST = handler<P>(async ({ user, params, json }) =>
  projects.deleteProject(user, params.key, deleteProjectInput.parse(await json())),
)
