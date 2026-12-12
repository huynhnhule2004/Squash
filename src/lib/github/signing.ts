import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// D59: hàm thuần (unit test được) — ký / kiểm `state` OAuth, cookie bản cài được phép, chữ ký webhook.

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url')

function hmac(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url')
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Gói dữ liệu nhỏ kèm hạn dùng + chữ ký HMAC: "<payload b64url>.<sig>". */
export function signToken<T extends object>(secret: string, data: T, ttlSec: number, now = Date.now(), purpose = ''): string {
  const payload = b64u(JSON.stringify({ ...data, t: purpose, n: randomBytes(8).toString('hex'), e: Math.floor(now / 1000) + ttlSec }))
  return `${payload}.${hmac(secret, payload)}`
}

/** Sai chữ ký / hết hạn / hỏng / sai mục đích (`purpose`) → null. */
export function verifyToken<T extends object>(secret: string, token: string | null | undefined, now = Date.now(), purpose = ''): T | null {
  if (!token || typeof token !== 'string' || token.length > 4096) return null
  const [payload, sig, extra] = token.split('.')
  if (!payload || !sig || extra !== undefined) return null
  if (!safeEqual(sig, hmac(secret, payload))) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T & { e?: unknown; t?: unknown }
    if (typeof data.e !== 'number' || data.e * 1000 < now) return null
    if ((data.t ?? '') !== purpose) return null
    return data
  } catch {
    return null
  }
}

/** Header X-Hub-Signature-256 = "sha256=<hex HMAC của body thô>". */
export function verifyWebhookSignature(secret: string, rawBody: string, header: string | null): boolean {
  if (!header || !header.startsWith('sha256=')) return false
  const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')
  return safeEqual(header, expected)
}
