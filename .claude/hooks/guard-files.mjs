// PreToolUse (Edit|Write|MultiEdit|NotebookEdit): chặn sửa file không được sửa.
// Exit 2 + stderr = chặn và báo lý do cho Claude.
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const file = input.tool_input?.file_path || input.tool_input?.notebook_path
if (!file) process.exit(0)

const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd()
const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/')

function block(msg) {
  process.stderr.write(`[guard-files] ${msg}\n`)
  process.exit(2)
}

// 1. Fixture bất biến (README được sửa)
if (rel.startsWith('docs/fixtures/') && rel !== 'docs/fixtures/README.md') {
  block(`${rel} là fixture bất biến. Đọc thôi; muốn file khác thì tạo ở tests/ hoặc scripts/.`)
}

// 2. Bí mật
if (/^\.env(\..+)?$/.test(path.basename(rel)) && path.basename(rel) !== '.env.example') {
  block(`${rel} chứa bí mật. Sửa .env.example rồi báo người dùng tự cập nhật .env.`)
}

// 3. Migration đã commit là bất biến
if (/^prisma\/migrations\/[^/]+\/migration\.sql$/.test(rel) && existsSync(path.join(root, rel))) {
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: root, stdio: 'ignore' })
    block(`${rel} đã commit — không sửa migration cũ. Tạo migration mới (skill db-change).`)
  } catch {
    // chưa commit → cho sửa
  }
}

// 4. SPEC gốc: chỉ người dùng sửa
if (rel === 'docs/SPEC.md') {
  block('docs/SPEC.md là bản gốc của người dùng. Ghi bổ sung vào docs/DECISIONS.md (skill spec-update). Nếu người dùng yêu cầu sửa SPEC rõ ràng, nhờ họ tự sửa hoặc tạm tắt hook.')
}

process.exit(0)
