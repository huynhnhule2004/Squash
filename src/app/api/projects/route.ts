import { handler } from '@/lib/api'
import * as projects from '@/lib/services/projects'
import { createProjectInput } from '@/lib/validators/projects'

export const GET = handler(async ({ user }) => projects.listProjectsWithStats(user))

export const POST = handler(
  async ({ user, json, locale }) => projects.createProject(user, createProjectInput.parse(await json()), locale),
  { status: 201 },
)
