import { handler } from '@/lib/api'
import * as github from '@/lib/services/github'
import { githubConnectInput } from '@/lib/validators/github'

type P = { key: string }

/** D47 — cài đặt GitHub của dự án (chỉ Owner). Không bao giờ trả token. */
export const GET = handler<P>(async ({ user, params }) => github.getGithubSettings(user, params.key))

/** PUT { repo, token } — gọi thử GitHub trước khi lưu. */
export const PUT = handler<P>(async ({ user, params, json }) =>
  github.connectGithub(user, params.key, githubConnectInput.parse(await json())),
)

export const DELETE = handler<P>(async ({ user, params }) => {
  await github.disconnectGithub(user, params.key)
})
