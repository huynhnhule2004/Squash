import 'server-only'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

// D47: mã hoá token GitHub của dự án bằng AES-256-GCM. Khoá = SHA-256(GITHUB_TOKEN_KEY).
// Định dạng lưu: "v1:<iv b64>:<tag b64>:<ciphertext b64>".

function key(): Buffer | null {
  const raw = process.env.GITHUB_TOKEN_KEY
  if (!raw) return null
  return createHash('sha256').update(raw).digest()
}

export function githubCryptoReady(): boolean {
  return key() !== null
}

export function encryptToken(plain: string): string {
  const k = key()
  if (!k) throw new Error('GITHUB_TOKEN_KEY missing')
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', k, iv)
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join(':')
}

/** null nếu thiếu khoá / sai khoá / dữ liệu hỏng. */
export function decryptToken(stored: string): string | null {
  const k = key()
  const parts = stored.split(':')
  if (!k || parts.length !== 4 || parts[0] !== 'v1') return null
  try {
    const d = createDecipheriv('aes-256-gcm', k, Buffer.from(parts[1], 'base64'))
    d.setAuthTag(Buffer.from(parts[2], 'base64'))
    return Buffer.concat([d.update(Buffer.from(parts[3], 'base64')), d.final()]).toString('utf8')
  } catch {
    return null
  }
}
