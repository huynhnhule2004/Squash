import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { botLogin, forgetInstallationToken, githubAppConfig } from '@/lib/github/app'
import { verifyWebhookSignature } from '@/lib/github/signing'
import { targetStatus } from '@/lib/github/target-status'
import { issueCommentEvent, installationEvent, issuesEvent, repositoryEvent } from '@/lib/validators/github'
import { statusesOf } from './statuses'

// D59: webhook GitHub App → Squash (một chiều cho bình luận, hai chiều cho trạng thái — chiều Squash → GitHub ở services/github).
// Không có phiên đăng nhập: xác thực bằng chữ ký HMAC (X-Hub-Signature-256) + chống nhận trùng theo X-GitHub-Delivery.

export type WebhookResult = { status: number; result: string }

const MAX_COMMENT = 10_000

function isPrismaUnique(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
}

/** Bug liên kết với issue #n của repo (khớp theo id repo; bug tạo thời D47 chưa có id → khớp theo URL). */
async function linkedIssues(repo: { id: number; full_name: string }, number: number) {
  const repoId = String(repo.id)
  return prisma.issue.findMany({
    where: {
      deletedAt: null,
      githubIssueNumber: number,
      project: { githubRepoId: repoId, archivedAt: null },
      OR: [
        { githubRepoId: repoId },
        // bug thời D47: khớp URL — escape ký tự đại diện LIKE (_ %) trong tên repo
        { githubRepoId: null, githubIssueUrl: { startsWith: `https://github.com/${repo.full_name.replace(/[\\%_]/g, '\\$&')}/issues/`, mode: 'insensitive' } },
      ],
    },
    select: { id: true, projectId: true, statusId: true },
  })
}

function fromBot(login: string) {
  const bot = botLogin()
  return !!bot && login.toLowerCase() === bot.toLowerCase()
}

async function onIssues(payload: unknown): Promise<string> {
  const e = issuesEvent.parse(payload)
  if (e.action !== 'closed' && e.action !== 'reopened') return 'ignored'
  if (fromBot(e.sender.login)) return 'own-event'
  const state = e.action === 'closed' ? 'closed' : 'open'
  const rows = await linkedIssues(e.repository, e.issue.number)
  let changed = 0
  for (const row of rows) {
    const statuses = await statusesOf(row.projectId)
    const to = targetStatus(statuses, row.statusId, state)
    if (!to) continue
    const from = statuses.find((s) => s.id === row.statusId)
    const toS = statuses.find((s) => s.id === to)
    await prisma.$transaction(async (tx) => {
      // chỉ đổi nếu trạng thái chưa bị ai đổi trong lúc xử lý
      const r = await tx.issue.updateMany({ where: { id: row.id, statusId: row.statusId }, data: { statusId: to } })
      if (r.count !== 1) return
      await tx.activity.create({
        data: {
          issueId: row.id,
          actorId: null,
          type: 'STATUS_CHANGED',
          data: { from: from?.name ?? null, to: toS?.name ?? null, fromId: row.statusId, toId: to, githubUser: e.sender.login },
        },
      })
      await tx.project.update({ where: { id: row.projectId }, data: { updatedAt: new Date() } })
      changed++
    })
  }
  return `status:${changed}`
}

async function onIssueComment(payload: unknown): Promise<string> {
  const e = issueCommentEvent.parse(payload)
  if (e.issue.pull_request) return 'ignored'
  const ghId = String(e.comment.id)
  // chỉ comment thuộc dự án đang nối đúng repo này và chưa lưu trữ
  const scope = { githubCommentId: ghId, deletedAt: null, issue: { project: { githubRepoId: String(e.repository.id), archivedAt: null } } }
  if (e.action === 'deleted') {
    const r = await prisma.comment.updateMany({ where: scope, data: { deletedAt: new Date() } })
    return `deleted:${r.count}`
  }
  const body = (e.comment.body ?? '').trim().slice(0, MAX_COMMENT)
  if (e.action === 'edited') {
    if (!body) return 'ignored'
    const r = await prisma.comment.updateMany({ where: scope, data: { body } })
    return `edited:${r.count}`
  }
  if (e.action !== 'created') return 'ignored'
  if (fromBot(e.comment.user.login) || !body) return 'own-event'
  const rows = await linkedIssues(e.repository, e.issue.number)
  // một comment GitHub chỉ gắn vào một bug (githubCommentId unique) — lấy bug đầu tiên khớp
  const row = rows[0]
  if (!row) return 'no-issue'
  try {
    await prisma.$transaction(async (tx) => {
      const c = await tx.comment.create({
        data: {
          issueId: row.id,
          authorId: null,
          body,
          githubCommentId: ghId,
          githubAuthor: e.comment.user.login,
          githubUrl: /^https:\/\/github\.com\//.test(e.comment.html_url) ? e.comment.html_url : null,
          createdAt: new Date(e.comment.created_at),
        },
        select: { id: true },
      })
      await tx.activity.create({
        data: { issueId: row.id, actorId: null, type: 'COMMENTED', data: { commentId: c.id, githubUser: e.comment.user.login } },
      })
    })
  } catch (err) {
    if (isPrismaUnique(err)) return 'duplicate'
    throw err
  }
  return 'comment'
}

async function onRepository(payload: unknown): Promise<string> {
  const e = repositoryEvent.parse(payload)
  const repoId = String(e.repository.id)
  if (e.action === 'renamed' || e.action === 'transferred') {
    const r = await prisma.project.updateMany({ where: { githubRepoId: repoId }, data: { githubRepo: e.repository.full_name } })
    return `renamed:${r.count}`
  }
  if (e.action === 'deleted') {
    const r = await prisma.project.updateMany({
      where: { githubRepoId: repoId },
      data: { githubRepo: null, githubRepoId: null, githubInstallationId: null, githubAccount: null },
    })
    return `repo-deleted:${r.count}`
  }
  return 'ignored'
}

async function onInstallation(event: string, payload: unknown): Promise<string> {
  const e = installationEvent.parse(payload)
  const id = String(e.installation.id)
  const clear = { githubRepo: null, githubRepoId: null, githubInstallationId: null, githubAccount: null }
  if (event === 'installation' && (e.action === 'deleted' || e.action === 'suspend')) {
    forgetInstallationToken(id)
    const r = await prisma.project.updateMany({ where: { githubInstallationId: id }, data: clear })
    return `uninstalled:${r.count}`
  }
  if (event === 'installation_repositories' && e.action === 'removed' && e.repositories_removed?.length) {
    const ids = e.repositories_removed.map((x) => String(x.id))
    const r = await prisma.project.updateMany({ where: { githubInstallationId: id, githubRepoId: { in: ids } }, data: clear })
    return `repos-removed:${r.count}`
  }
  return 'ignored'
}

/**
 * Xử lý một webhook. 401 khi sai chữ ký (hoặc máy chủ chưa cấu hình); trùng delivery → 200 "duplicate".
 * Payload sai dạng → 400. Sự kiện không quan tâm → 200 "ignored".
 */
export async function handleGithubWebhook(input: {
  event: string | null
  deliveryId: string | null
  signature: string | null
  rawBody: string
}): Promise<WebhookResult> {
  const cfg = githubAppConfig()
  if (!cfg) return { status: 503, result: 'not-configured' }
  if (!verifyWebhookSignature(cfg.webhookSecret, input.rawBody, input.signature)) return { status: 401, result: 'bad-signature' }
  if (!input.event || !input.deliveryId || !/^[A-Za-z0-9-]{1,100}$/.test(input.deliveryId)) return { status: 400, result: 'bad-headers' }
  let payload: unknown
  try {
    payload = JSON.parse(input.rawBody)
  } catch {
    return { status: 400, result: 'bad-json' }
  }
  try {
    await prisma.githubDelivery.create({ data: { id: input.deliveryId, event: input.event } })
  } catch (e) {
    if (isPrismaUnique(e)) return { status: 200, result: 'duplicate' }
    throw e
  }
  try {
    let result: string
    switch (input.event) {
      case 'ping':
        result = 'pong'
        break
      case 'issues':
        result = await onIssues(payload)
        break
      case 'issue_comment':
        result = await onIssueComment(payload)
        break
      case 'repository':
        result = await onRepository(payload)
        break
      case 'installation':
      case 'installation_repositories':
        result = await onInstallation(input.event, payload)
        break
      default:
        result = 'ignored'
    }
    return { status: 200, result }
  } catch (e) {
    // xử lý lỗi → bỏ dấu đã nhận để GitHub gửi lại (Redeliver) vẫn chạy được
    await prisma.githubDelivery.delete({ where: { id: input.deliveryId } }).catch(() => undefined)
    if (e && typeof e === 'object' && 'issues' in e) return { status: 400, result: 'bad-payload' }
    throw e
  }
}

/** Dọn dấu delivery quá 30 ngày (scripts/cleanup + lúc khởi động). */
export async function cleanupGithubDeliveries() {
  const r = await prisma.githubDelivery.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } })
  return r.count
}
