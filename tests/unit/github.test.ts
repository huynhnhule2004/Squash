import { afterEach, describe, expect, it } from 'vitest'
import { buildGithubIssueBody, githubIssueTitle } from '@/lib/github/body'
import { decryptToken, encryptToken, githubCryptoReady } from '@/lib/github/crypto'
import type { FieldLike } from '@/lib/fields/types'
import { githubConnectInput, githubRepoSchema } from '@/lib/validators/github'

const KEY = 'k'.repeat(40)
afterEach(() => {
  delete process.env.GITHUB_TOKEN_KEY
})

describe('github crypto (D47)', () => {
  it('mã hoá → giải mã đúng, mỗi lần IV khác nhau', () => {
    process.env.GITHUB_TOKEN_KEY = KEY
    const a = encryptToken('github_pat_ABC123')
    const b = encryptToken('github_pat_ABC123')
    expect(a).not.toBe(b)
    expect(a).not.toContain('ABC123')
    expect(decryptToken(a)).toBe('github_pat_ABC123')
  })
  it('sai khoá / dữ liệu hỏng / thiếu khoá → null', () => {
    process.env.GITHUB_TOKEN_KEY = KEY
    const enc = encryptToken('secret_token_value')
    process.env.GITHUB_TOKEN_KEY = 'x'.repeat(40)
    expect(decryptToken(enc)).toBeNull()
    expect(decryptToken('v1:abc')).toBeNull()
    delete process.env.GITHUB_TOKEN_KEY
    expect(githubCryptoReady()).toBe(false)
    expect(decryptToken(enc)).toBeNull()
  })
})

describe('githubRepoSchema', () => {
  it('chuẩn hoá URL và owner/repo', () => {
    expect(githubRepoSchema.parse('acme/web')).toBe('acme/web')
    expect(githubRepoSchema.parse(' https://github.com/acme/web.git/ ')).toBe('acme/web')
    expect(githubRepoSchema.safeParse('acme').success).toBe(false)
    expect(githubRepoSchema.safeParse('../../etc/passwd').success).toBe(false)
    expect(githubRepoSchema.safeParse('acme/web/issues').success).toBe(false)
  })
  it('token chỉ chữ, số, _', () => {
    expect(githubConnectInput.safeParse({ repo: 'a/b', token: 'github_pat_' + 'A'.repeat(20) }).success).toBe(true)
    expect(githubConnectInput.safeParse({ repo: 'a/b', token: 'bad token with spaces!!' }).success).toBe(false)
  })
})

describe('buildGithubIssueBody', () => {
  const fields: FieldLike[] = [
    { key: 'priority', label: 'Priority', type: 'SELECT', required: false, options: [{ value: 'High', color: '#f00' }] },
    { key: 'steps', label: 'Steps', type: 'TEXTAREA', required: false },
    { key: 'empty', label: 'Empty', type: 'TEXT', required: false },
    { key: 'shots', label: 'Screenshot', type: 'IMAGES', required: false },
  ] as FieldLike[]
  const labels = { status: 'Status', assignee: 'Assignee', reporter: 'Reporter', openInSquash: 'Open in Squash:', footer: 'From Squash ·' }

  it('có trường có giá trị, bỏ trường trống, ảnh ghi tên file, link về Squash, chặn @mention', () => {
    const body = buildGithubIssueBody({
      code: 'OVF-12',
      title: 'Tràn chữ',
      status: 'New',
      assignee: null,
      reporter: '@octocat',
      fields,
      values: { priority: 'High', steps: 'B1\nB2', empty: '', shots: ['a1'] },
      ctx: { attachment: (id) => (id === 'a1' ? { fileName: 'shot.png', url: 'shot.png' } : undefined) },
      squashUrl: 'https://squash.example/p/OVF/12',
      labels,
    })
    expect(body).toContain('**Status:** New')
    expect(body).not.toContain('Assignee')
    expect(body).toContain('**Priority:** High')
    expect(body).toContain('### Steps\n\nB1\nB2')
    expect(body).not.toContain('Empty')
    expect(body).toContain('shot.png')
    expect(body).toContain('[Open in Squash: OVF-12](https://squash.example/p/OVF/12)')
    expect(body).not.toMatch(/@octocat/)
  })
  it('tiêu đề có mã bug, cắt 256 ký tự', () => {
    expect(githubIssueTitle('OVF-1', 'Lỗi')).toBe('[OVF-1] Lỗi')
    expect(githubIssueTitle('OVF-1', 'x'.repeat(400))).toHaveLength(256)
  })
})
