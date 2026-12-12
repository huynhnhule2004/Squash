import { cookies } from 'next/headers'
import { handler } from '@/lib/api'
import * as github from '@/lib/services/github'
import { githubInstallationQuery } from '@/lib/validators/github'

type P = { key: string }

/** D59 — GET ?installationId= : repo của bản cài (chỉ Owner, chỉ bản cài đã xác minh hoặc đang nối). */
export const GET = handler<P>(async ({ user, params, searchParams }) => {
  const { installationId } = githubInstallationQuery.parse(searchParams)
  return github.listGithubRepos(user, params.key, installationId, (await cookies()).get(github.GITHUB_ALLOWED_COOKIE)?.value)
})
