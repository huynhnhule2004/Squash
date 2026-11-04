// PostToolUse (Edit|Write|MultiEdit): chạy Prettier lên file vừa sửa nếu dự án đã cài prettier.
// Không bao giờ chặn (luôn exit 0); lỗi format chỉ in ra stderr.
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const file = input.tool_input?.file_path
if (!file) process.exit(0)

const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd()
const abs = path.resolve(root, file)
const exts = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '.md', '.yml', '.yaml'])

const prettierBin = path.join(root, 'node_modules', 'prettier', 'bin', 'prettier.cjs')
if (!exts.has(path.extname(abs)) || !existsSync(prettierBin) || !existsSync(abs)) process.exit(0)
if (abs.includes(`${path.sep}node_modules${path.sep}`) || abs.includes(`${path.sep}.next${path.sep}`)) process.exit(0)
if (abs.includes(`${path.sep}docs${path.sep}`)) process.exit(0) // giữ nguyên định dạng tài liệu

try {
  execFileSync(process.execPath, [prettierBin, '--write', '--log-level', 'warn', abs], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] })
} catch (e) {
  process.stderr.write(`[format] prettier lỗi với ${file}: ${e.stderr?.toString() || e.message}\n`)
}
process.exit(0)
