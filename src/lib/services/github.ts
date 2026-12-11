import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { buildGithubIssueBody, githubIssueTitle } from '@/lib/github/body'
import { GithubError, createGithubIssue, setGithubIssueState, verifyRepo } from '@/lib/github/client'
import { decryptToken, encryptToken, githubCryptoReady } from '@/lib/github/crypto'
import { requireMember, requireOwner, type Actor } from '@/lib/permissions'
import type { GithubConnectInput } from '@/lib/validators/github'
import en from '../../../messages/en.json'
import vi from '../../../messages/vi.json'
import { fieldsOf } from './fields'
export { githubInfo } from './github-info'
import { listPeople } from './members'
import { statusesOf } from './statuses'

// D47: tích hợp GitHub Issues theo dự án. Token chỉ giải mã ở server, không bao giờ trả về client.

export const GITHUB_ACTIVITY = {
  LINKED: 'GITHUB_LINKED',
  SYNC_FAILED: 'GITHUB_SYNC_FAILED',
} as const

type Conn = { repo: string; token: string }

function githubAppError(e: unknown): AppError {
  const reason = e instanceof GithubError ? e.reason : 'UNKNOWN'
  return new AppError('GITHUB_FAILED', `github.errors.${reason}`, undefined, undefined, { reason })
}

async function connectionOf(projectId: string): Promise<Conn | null> {
  const p = await prisma.project.findUnique({
    where: { id: projectId },
    select: { githubRepo: true, githubTokenEnc: true },
  })
  if (!p?.githubRepo || !p.githubTokenEnc) return null
  const token = decryptToken(p.githubTokenEnc)
  return token ? { repo: p.githubRepo, token } : null
}

/** Cài đặt GitHub (chỉ Owner). */
export async function getGithubSettings(actor: Actor, key: string) {
  const { project } = await requireOwner(actor, key)
  const p = await prisma.project.findUniqueOrThrow({
    where: { id: project.id },
    select: { githubRepo: true, githubTokenEnc: true, githubTokenLast4: true },
  })
  return {
    configured: githubCryptoReady(),
    connected: !!(p.githubRepo && p.githubTokenEnc),
    repo: p.githubRepo,
    tokenLast4: p.githubTokenLast4,
    // token lưu được nhưng không giải mã được (đổi GITHUB_TOKEN_KEY) → Owner cần nhập lại
    tokenUnreadable: !!p.githubTokenEnc && decryptToken(p.githubTokenEnc) === null,
  }
}

/** Nối repo: gọi thử API trước khi lưu — sai token / không có quyền / repo không có → lỗi, không lưu. */
export async function connectGithub(actor: Actor, key: string, input: GithubConnectInput) {
  const { project } = await requireOwner(actor, key, { write: true })
  if (!githubCryptoReady()) throw new AppError('GITHUB_NOT_CONFIGURED', 'github.errors.NOT_CONFIGURED')
  let fullName: string
  try {
    fullName = await verifyRepo(input.token, input.repo)
  } catch (e) {
    throw githubAppError(e)
  }
  await prisma.project.update({
    where: { id: project.id },
    data: { githubRepo: fullName, githubTokenEnc: encryptToken(input.token), githubTokenLast4: input.token.slice(-4) },
  })
  return { repo: fullName }
}

export async function disconnectGithub(actor: Actor, key: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  await prisma.project.update({
    where: { id: project.id },
    data: { githubRepo: null, githubTokenEnc: null, githubTokenLast4: null },
  })
}

function squashBaseUrl(): string | null {
  const u = process.env.AUTH_URL
  return u ? u.replace(/\/+$/, '') : null
}

/**
 * Tạo issue GitHub cho bug (nút ở trang chi tiết, hoặc ngay sau khi log bug).
 * Không phải thành viên → 404; dự án chưa nối → 409; bug đã có issue → 409; GitHub lỗi → 502.
 */
export async function createIssueOnGithub(actor: Actor, key: string, number: number, locale = 'vi') {
  const { project } = await requireMember(actor, key, { write: true })
  const issue = await prisma.issue.findUnique({ where: { projectId_number: { projectId: project.id, number } } })
  if (!issue || issue.deletedAt) throw AppError.notFound()
  if (issue.githubIssueNumber) throw new AppError('GITHUB_ALREADY_LINKED', 'github.errors.ALREADY_LINKED')
  const conn = await connectionOf(project.id)
  if (!conn) throw new AppError('GITHUB_NOT_CONNECTED', 'github.errors.NOT_CONNECTED')

  const [fields, statuses, people, reporter] = await Promise.all([
    fieldsOf(project.id),
    statusesOf(project.id),
    listPeople(project.id),
    prisma.user.findUnique({ where: { id: issue.reporterId }, select: { name: true } }),
  ])
  const names = new Map(people.map((p) => [p.id, p.name]))
  const attachments = await prisma.attachment.findMany({ where: { issueId: issue.id }, select: { id: true, fileName: true } })
  const files = new Map(attachments.map((a) => [a.id, a.fileName]))
  const m = (locale === 'en' ? en : vi).github.body
  const code = `${project.key}-${issue.number}`
  const base = squashBaseUrl()
  const body = buildGithubIssueBody({
    code,
    title: issue.title,
    status: statuses.find((s) => s.id === issue.statusId)?.name,
    assignee: issue.assigneeId ? names.get(issue.assigneeId) : null,
    reporter: reporter?.name,
    fields,
    values: (issue.values ?? {}) as Record<string, unknown>,
    // IMAGES: chỉ tên file — "url" ở đây là chuỗi hiển thị (formatText của registry dùng .url)
    ctx: {
      memberName: (id) => names.get(id),
      attachment: (id) => (files.has(id) ? { fileName: files.get(id)!, url: files.get(id)! } : undefined),
      locale,
    },
    squashUrl: base ? `${base}/p/${project.key}/${issue.number}` : null,
    labels: m,
  })

  let created: { number: number; url: string }
  try {
    created = await createGithubIssue(conn.token, conn.repo, { title: githubIssueTitle(code, issue.title), body })
  } catch (e) {
    throw githubAppError(e)
  }
  // Trường hợp hai request song song: chỉ ghi nếu bug vẫn chưa có issue
  const r = await prisma.issue.updateMany({
    where: { id: issue.id, githubIssueNumber: null },
    data: { githubIssueNumber: created.number, githubIssueUrl: created.url },
  })
  if (r.count === 1) {
    await prisma.activity.create({
      data: {
        issueId: issue.id,
        actorId: actor.id,
        type: GITHUB_ACTIVITY.LINKED,
        data: { number: created.number, url: created.url, repo: conn.repo },
      },
    })
  }
  // Bug đang ở trạng thái DONE → đóng luôn issue vừa tạo cho khớp
  if (statuses.find((s) => s.id === issue.statusId)?.category === 'DONE') {
    await setGithubIssueState(conn.token, conn.repo, created.number, 'closed').catch(() => undefined)
  }
  return { number: created.number, url: created.url }
}

type StatusChange = { issueId: string; githubIssueNumber: number | null; fromStatusId: string; toStatusId: string }

/**
 * Đồng bộ một chiều trạng thái → GitHub (D47): sang nhóm DONE → close, rời DONE → reopen.
 * Lỗi không chặn việc đổi trạng thái: ghi Activity GITHUB_SYNC_FAILED + log.
 */
export async function syncGithubStatus(actor: Actor, projectId: string, changes: StatusChange[]) {
  const linked = changes.filter((c) => c.githubIssueNumber && c.fromStatusId !== c.toStatusId)
  if (!linked.length) return
  const statuses = await statusesOf(projectId)
  const done = new Set(statuses.filter((s) => s.category === 'DONE').map((s) => s.id))
  const todo = linked
    .map((c) => {
      const wasDone = done.has(c.fromStatusId)
      const isDone = done.has(c.toStatusId)
      return wasDone === isDone ? null : { ...c, state: isDone ? ('closed' as const) : ('open' as const) }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
  if (!todo.length) return
  const conn = await connectionOf(projectId)
  const failed: { issueId: string; reason: string; state: string }[] = []
  for (const c of todo) {
    if (!conn) {
      failed.push({ issueId: c.issueId, reason: 'NOT_CONNECTED', state: c.state })
      continue
    }
    try {
      await setGithubIssueState(conn.token, conn.repo, c.githubIssueNumber!, c.state)
    } catch (e) {
      const reason = e instanceof GithubError ? e.reason : 'UNKNOWN'
      console.error(`[github] sync issue #${c.githubIssueNumber} → ${c.state} failed: ${reason}`)
      failed.push({ issueId: c.issueId, reason, state: c.state })
    }
  }
  if (failed.length) {
    await prisma.activity.createMany({
      data: failed.map((f) => ({
        issueId: f.issueId,
        actorId: actor.id,
        type: GITHUB_ACTIVITY.SYNC_FAILED,
        data: { reason: f.reason, state: f.state } as Prisma.InputJsonValue,
      })),
    })
  }
}
