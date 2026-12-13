import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildGithubIssueBody, githubImageMarkdown, githubImagePath, githubIssueTitle } from '@/lib/github/body'
import { signToken, verifyToken, verifyWebhookSignature } from '@/lib/github/signing'
import type { FieldLike } from '@/lib/fields/types'
import { githubRepoInput } from '@/lib/validators/github'
import { targetStatus } from '@/lib/github/target-status'

describe('signToken / verifyToken (D59)', () => {
  const S = 's'.repeat(40)
  it('ký → đọc lại đúng dữ liệu', () => {
    const t = signToken(S, { k: 'OVF', u: 'u1' }, 60)
    expect(verifyToken<{ k: string; u: string }>(S, t)).toMatchObject({ k: 'OVF', u: 'u1' })
  })
  it('sai khoá / sửa nội dung / hết hạn / rác → null', () => {
    const t = signToken(S, { k: 'OVF' }, 60)
    expect(verifyToken('x'.repeat(40), t)).toBeNull()
    const [p, sig] = t.split('.')
    const forged = Buffer.from(JSON.stringify({ k: 'HACK', e: 9e9 })).toString('base64url')
    expect(verifyToken(S, `${forged}.${sig}`)).toBeNull()
    expect(verifyToken(S, `${p}.${sig}x`)).toBeNull()
    expect(verifyToken(S, signToken(S, { k: 'OVF' }, 60, Date.now() - 120_000))).toBeNull()
    for (const bad of [null, '', 'abc', 'a.b.c', '.']) expect(verifyToken(S, bad)).toBeNull()
  })
})

describe('verifyWebhookSignature (D59)', () => {
  const S = 'whsec'
  const body = '{"action":"closed"}'
  const sig = 'sha256=' + createHmac('sha256', S).update(body).digest('hex')
  it('đúng chữ ký → true; sai body / sai khoá / thiếu / sai định dạng → false', () => {
    expect(verifyWebhookSignature(S, body, sig)).toBe(true)
    expect(verifyWebhookSignature(S, body + ' ', sig)).toBe(false)
    expect(verifyWebhookSignature('other', body, sig)).toBe(false)
    expect(verifyWebhookSignature(S, body, null)).toBe(false)
    expect(verifyWebhookSignature(S, body, sig.replace('sha256=', 'sha1='))).toBe(false)
  })
})

describe('targetStatus (D59)', () => {
  const st = [
    { id: 'new', category: 'OPEN', isDefault: true, order: 0 },
    { id: 'doing', category: 'IN_PROGRESS', isDefault: false, order: 1 },
    { id: 'fixed', category: 'DONE', isDefault: false, order: 2 },
    { id: 'closed', category: 'DONE', isDefault: false, order: 3 },
  ]
  it('đóng issue → DONE đầu tiên; đã DONE → không đổi', () => {
    expect(targetStatus(st, 'doing', 'closed')).toBe('fixed')
    expect(targetStatus(st, 'closed', 'closed')).toBeNull()
  })
  it('mở lại → trạng thái mặc định; chưa DONE → không đổi; mặc định là DONE → OPEN đầu tiên', () => {
    expect(targetStatus(st, 'closed', 'open')).toBe('new')
    expect(targetStatus(st, 'doing', 'open')).toBeNull()
    const st2 = st.map((s) => ({ ...s, isDefault: s.id === 'fixed' }))
    expect(targetStatus(st2, 'closed', 'open')).toBe('new')
  })
  it('dự án không có trạng thái DONE → không đổi', () => {
    expect(targetStatus(st.filter((s) => s.category !== 'DONE'), 'new', 'closed')).toBeNull()
  })
})

describe('githubRepoInput', () => {
  it('chỉ nhận id số', () => {
    expect(githubRepoInput.safeParse({ installationId: '123', repoId: '456' }).success).toBe(true)
    expect(githubRepoInput.safeParse({ installationId: '../1', repoId: '456' }).success).toBe(false)
    expect(githubRepoInput.safeParse({ installationId: '1' }).success).toBe(false)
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

describe('ảnh lên repo (D63)', () => {
  it('đường dẫn an toàn: bỏ dấu, bỏ ký tự lạ, không thoát khỏi .squash/<mã>/', () => {
    expect(githubImagePath('OVF-12', 'cm1abc', 'Ảnh lỗi (1).png', 'x9')).toBe('.squash/OVF-12/cm1abcx9-Anh-loi-1-.png')
    expect(githubImagePath('OVF-12', 'cm1', '../../etc/passwd')).toBe('.squash/OVF-12/cm1-etc-passwd')
    expect(githubImagePath('../X', 'a/b', '...')).toBe('.squash/X/ab-image')
  })
  it('markdown ảnh: tên file không phá cú pháp', () => {
    expect(githubImageMarkdown('a](javascript:x).png', 'https://u')).toBe('![a javascript:x .png](https://u)')
  })
})
