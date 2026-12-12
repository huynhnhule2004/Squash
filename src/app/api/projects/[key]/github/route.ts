import { cookies } from 'next/headers'
import { handler } from '@/lib/api'
import * as github from '@/lib/services/github'
import { githubRepoInput } from '@/lib/validators/github'

type P = { key: string }

/** D59 — cài đặt GitHub của dự án (chỉ Owner). */
export const GET = handler<P>(async ({ user, params }) =>
  github.getGithubSettings(user, params.key, (await cookies()).get(github.GITHUB_ALLOWED_COOKIE)?.value),
)

/** PUT { installationId, repoId } — chọn repo của bản cài đã xác minh trên GitHub. */
export const PUT = handler<P>(async ({ user, params, json }) =>
  github.connectGithubRepo(user, params.key, githubRepoInput.parse(await json()), (await cookies()).get(github.GITHUB_ALLOWED_COOKIE)?.value),
)

export const DELETE = handler<P>(async ({ user, params }) => {
  await github.disconnectGithub(user, params.key)
})
