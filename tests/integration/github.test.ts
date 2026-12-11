import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db'
import * as github from '@/lib/services/github'
import * as issues from '@/lib/services/issues'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// D47 — giả lập GitHub REST API bằng cách thay fetch; ghi lại mọi request để kiểm.
type Call = { method: string; url: string; body?: Record<string, unknown>; auth?: string }
let calls: Call[] = []
let failNext: number | null = null
let nextIssue = 100

function mockGithub() {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, url, body, auth: (init.headers as Record<string, string>)?.Authorization })
    if (failNext) {
      const s = failNext
      failNext = null
      return new Response('{}', { status: s })
    }
    if (method === 'GET' && /\/repos\/acme\/web$/.test(url)) {
      return Response.json({ full_name: 'acme/web', has_issues: true })
    }
    if (method === 'GET') return new Response('{}', { status: 404 })
    if (method === 'POST' && url.endsWith('/repos/acme/web/issues')) {
      const n = nextIssue++
      return Response.json({ number: n, html_url: `https://github.com/acme/web/issues/${n}` }, { status: 201 })
    }
    if (method === 'PATCH') {
      const n = Number(url.split('/').pop())
      return Response.json({ number: n, html_url: `https://github.com/acme/web/issues/${n}` })
    }
    return new Response('{}', { status: 500 })
  })
}

const TOKEN = 'github_pat_' + 'A'.repeat(30)

beforeEach(async () => {
  await resetDb()
  process.env.GITHUB_TOKEN_KEY = 'k'.repeat(40)
  calls = []
  failNext = null
  nextIssue = 100
  mockGithub()
})
afterEach(() => vi.unstubAllGlobals())
afterAll(() => prisma.$disconnect())

async function setup() {
  const owner = await makeUser({ name: 'Owner' })
  const project = await makeProject(owner, { key: 'OVF', template: 'blank' })
  return { owner, project }
}

describe('github settings', () => {
  it('Owner nối repo: gọi thử GitHub, lưu token đã mã hoá, không trả token', async () => {
    const { owner, project } = await setup()
    const r = await github.connectGithub(owner, 'OVF', { repo: 'acme/web', token: TOKEN })
    expect(r).toEqual({ repo: 'acme/web' })
    expect(calls[0]).toMatchObject({ method: 'GET', auth: `Bearer ${TOKEN}` })
    const row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect(row.githubTokenEnc).toBeTruthy()
    expect(row.githubTokenEnc).not.toContain(TOKEN)
    const s = await github.getGithubSettings(owner, 'OVF')
    expect(s).toMatchObject({ connected: true, repo: 'acme/web', tokenLast4: 'AAAA', configured: true })
    expect(JSON.stringify(s)).not.toContain(TOKEN)
  })

  it('token sai → GITHUB_FAILED BAD_TOKEN, không lưu', async () => {
    const { owner, project } = await setup()
    failNext = 401
    await expect(github.connectGithub(owner, 'OVF', { repo: 'acme/web', token: TOKEN })).rejects.toMatchObject({
      code: 'GITHUB_FAILED',
      details: { reason: 'BAD_TOKEN' },
    })
    const row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect(row.githubRepo).toBeNull()
  })

  it('thiếu GITHUB_TOKEN_KEY → GITHUB_NOT_CONFIGURED', async () => {
    const { owner } = await setup()
    delete process.env.GITHUB_TOKEN_KEY
    await expect(github.connectGithub(owner, 'OVF', { repo: 'acme/web', token: TOKEN })).rejects.toMatchObject({
      code: 'GITHUB_NOT_CONFIGURED',
    })
  })

  it('Member → FORBIDDEN; người ngoài → NOT_FOUND (cả đọc cài đặt lẫn tạo issue)', async () => {
    const { owner, project } = await setup()
    const member = await makeUser()
    const stranger = await makeUser()
    await addMember(project, member)
    await github.connectGithub(owner, 'OVF', { repo: 'acme/web', token: TOKEN })
    await expect(github.getGithubSettings(member, 'OVF')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(github.connectGithub(member, 'OVF', { repo: 'acme/web', token: TOKEN })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(github.getGithubSettings(stranger, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'Bug', values: {} })
    await expect(github.createIssueOnGithub(stranger, 'OVF', bug.number)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('gỡ kết nối xoá token', async () => {
    const { owner, project } = await setup()
    await github.connectGithub(owner, 'OVF', { repo: 'acme/web', token: TOKEN })
    await github.disconnectGithub(owner, 'OVF')
    const row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect([row.githubRepo, row.githubTokenEnc, row.githubTokenLast4]).toEqual([null, null, null])
  })
})

describe('tạo issue + đồng bộ trạng thái', () => {
  async function connected() {
    const s = await setup()
    await github.connectGithub(s.owner, 'OVF', { repo: 'acme/web', token: TOKEN })
    calls = []
    return s
  }

  it('Member tạo issue: tiêu đề có mã bug, lưu link, Activity GITHUB_LINKED; lần 2 → ALREADY_LINKED', async () => {
    const { owner, project } = await connected()
    const member = await makeUser()
    await addMember(project, member)
    const bug = await issues.createIssue(member, 'OVF', { title: 'Tràn chữ', values: {} })
    const r = await github.createIssueOnGithub(member, 'OVF', bug.number)
    expect(r).toEqual({ number: 100, url: 'https://github.com/acme/web/issues/100' })
    expect(calls[0].body).toMatchObject({ title: '[OVF-1] Tràn chữ' })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { activities: true } })
    expect(row.githubIssueNumber).toBe(100)
    expect(row.activities.map((a) => a.type)).toContain('GITHUB_LINKED')
    await expect(github.createIssueOnGithub(owner, 'OVF', bug.number)).rejects.toMatchObject({ code: 'GITHUB_ALREADY_LINKED' })
    const detail = await issues.getIssue(member, 'OVF', bug.number)
    expect(detail.github).toEqual({ connected: true, repo: 'acme/web' })
    expect(detail.issue.githubIssueUrl).toBe('https://github.com/acme/web/issues/100')
  })

  it('dự án chưa nối → GITHUB_NOT_CONNECTED; GitHub lỗi → bug vẫn còn, không có link', async () => {
    const { owner } = await setup()
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await expect(github.createIssueOnGithub(owner, 'OVF', bug.number)).rejects.toMatchObject({ code: 'GITHUB_NOT_CONNECTED' })
    await github.connectGithub(owner, 'OVF', { repo: 'acme/web', token: TOKEN })
    failNext = 500
    await expect(github.createIssueOnGithub(owner, 'OVF', bug.number)).rejects.toMatchObject({ code: 'GITHUB_FAILED' })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id } })
    expect(row.githubIssueNumber).toBeNull()
    expect(row.deletedAt).toBeNull()
  })

  it('sang DONE → close; rời DONE → reopen; đổi trong cùng nhóm → không gọi; bulk cũng đồng bộ', async () => {
    const { owner, project } = await connected()
    const statuses = await prisma.status.findMany({ where: { projectId: project.id }, orderBy: { order: 'asc' } })
    const open = statuses.filter((s) => s.category !== 'DONE')
    const done = statuses.find((s) => s.category === 'DONE')!
    expect(open.length).toBeGreaterThanOrEqual(2)
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await github.createIssueOnGithub(owner, 'OVF', bug.number)
    calls = []

    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: open[1].id })
    expect(calls).toHaveLength(0)
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: done.id })
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { state: 'closed' } })
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: open[0].id })
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { state: 'open' } })

    calls = []
    await issues.bulkUpdate(owner, 'OVF', { numbers: [bug.number], statusId: done.id })
    expect(calls).toHaveLength(1)
    expect(calls[0].body).toMatchObject({ state: 'closed' })
  })

  it('GitHub lỗi khi đồng bộ → trạng thái vẫn đổi, ghi Activity GITHUB_SYNC_FAILED', async () => {
    const { owner, project } = await connected()
    const done = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, category: 'DONE' } })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await github.createIssueOnGithub(owner, 'OVF', bug.number)
    failNext = 403
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: done.id })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { activities: true } })
    expect(row.statusId).toBe(done.id)
    const fail = row.activities.find((a) => a.type === 'GITHUB_SYNC_FAILED')
    expect(fail?.data).toMatchObject({ reason: 'NO_ACCESS', state: 'closed' })
  })

  it('bug không có issue GitHub → đổi trạng thái không gọi GitHub', async () => {
    const { owner, project } = await connected()
    const done = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, category: 'DONE' } })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: done.id })
    expect(calls).toHaveLength(0)
  })
})
