import { fieldDef, type FormatCtx } from '@/lib/fields/registry'
import type { FieldLike, IssueValues } from '@/lib/fields/types'

// D47: nội dung issue GitHub (markdown) dựng từ các trường có giá trị — xử lý theo kiểu trường qua registry.
// Hàm thuần để unit test. D63: ảnh được app ghi vào repo rồi chèn dạng markdown; không ghi được → chỉ tên file.

export type GithubBodyInput = {
  code: string
  title: string
  status?: string | null
  assignee?: string | null
  reporter?: string | null
  fields: FieldLike[]
  values: IssueValues
  ctx: FormatCtx
  /** link về bug trong Squash; null nếu không biết URL gốc */
  squashUrl: string | null
  labels: { status: string; assignee: string; reporter: string; openInSquash: string; footer: string }
}

const MAX_BODY = 60_000 // GitHub giới hạn 65.536 ký tự

/** Escape tối thiểu để giá trị người dùng không phá cấu trúc markdown / ping người lạ. */
function safe(s: string): string {
  return s.replace(/@(?=[A-Za-z0-9-])/g, '@​')
}

export function githubIssueTitle(code: string, title: string): string {
  return `[${code}] ${title}`.slice(0, 256)
}

export function buildGithubIssueBody(i: GithubBodyInput): string {
  const lines: string[] = []
  const meta: [string, string | null | undefined][] = [
    [i.labels.status, i.status],
    [i.labels.assignee, i.assignee],
    [i.labels.reporter, i.reporter],
  ]
  for (const [label, v] of meta) if (v) lines.push(`**${label}:** ${safe(v)}`)

  for (const f of i.fields) {
    const v = i.values[f.key]
    if (v === undefined || v === null) continue
    const def = fieldDef(f.type)
    const text = def.formatText(v, f, i.ctx).trim()
    if (!text) continue
    if (text.includes('\n') || f.type === 'TEXTAREA') {
      lines.push('', `### ${safe(f.label)}`, '', safe(text))
    } else {
      lines.push(`**${safe(f.label)}:** ${safe(text)}`)
    }
  }

  lines.push('', '---')
  lines.push(i.squashUrl ? `[${i.labels.openInSquash} ${i.code}](${i.squashUrl})` : `${i.labels.footer} ${i.code}`)
  const body = lines.join('\n')
  return body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}\n\n…` : body
}

/** D63: đường dẫn ảnh trong repo — .squash/<mã bug>/<id>-<tên an toàn>. */
export function githubImagePath(code: string, attachmentId: string, fileName: string, nonce = ''): string {
  const clean = fileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(-80)
  const id = `${attachmentId}${nonce}`.replace(/[^A-Za-z0-9]/g, '')
  return `.squash/${code.replace(/[^A-Za-z0-9-]/g, '')}/${id}-${clean || 'image'}`
}

/** D63: markdown ảnh; tên file bỏ ký tự phá cú pháp. */
export function githubImageMarkdown(fileName: string, url: string): string {
  return `![${fileName.replace(/[\[\]()<>\n\r`!]/g, ' ').replace(/\s+/g, ' ').trim() || 'image'}](${url})`
}
