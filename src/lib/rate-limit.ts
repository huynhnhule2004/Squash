// Giới hạn số lần thử (D39) — cửa sổ trượt trong bộ nhớ tiến trình.
// Đủ cho 1 instance (D9: VPS + Docker, 1 container app). Nhiều instance → chuyển sang Redis / Postgres.

type Bucket = { hits: number[] }

export type RateLimitRule = { limit: number; windowMs: number }

export class RateLimiter {
  private buckets = new Map<string, Bucket>()
  private lastSweep = 0

  constructor(
    private readonly rule: RateLimitRule,
    private readonly now: () => number = Date.now,
  ) {}

  /** Ghi một lần thử cho `key`; trả về còn được phép không + bao lâu nữa thì thử lại. */
  hit(key: string): { ok: boolean; retryAfterMs: number; remaining: number } {
    const t = this.now()
    this.sweep(t)
    const from = t - this.rule.windowMs
    const b = this.buckets.get(key) ?? { hits: [] }
    b.hits = b.hits.filter((h) => h > from)
    if (b.hits.length >= this.rule.limit) {
      this.buckets.set(key, b)
      return { ok: false, retryAfterMs: b.hits[0] + this.rule.windowMs - t, remaining: 0 }
    }
    b.hits.push(t)
    this.buckets.set(key, b)
    return { ok: true, retryAfterMs: 0, remaining: this.rule.limit - b.hits.length }
  }

  /** Đăng nhập thành công → xoá bộ đếm của key (không phạt người gõ sai vài lần rồi đúng). */
  reset(key: string) {
    this.buckets.delete(key)
  }

  private sweep(t: number) {
    if (t - this.lastSweep < 60_000) return
    this.lastSweep = t
    const from = t - this.rule.windowMs
    for (const [k, b] of this.buckets) if (!b.hits.some((h) => h > from)) this.buckets.delete(k)
  }
}

// D39: đăng nhập 10 lần / 15 phút theo (IP + email) và 50 lần / 15 phút theo IP; đăng ký 5 lần / giờ theo IP.
// RATE_LIMIT_MULTIPLIER (mặc định 1) nhân các giới hạn — E2E đăng ký hàng loạt từ localhost đặt lớn hơn.
const mult = Math.max(1, Number(process.env.RATE_LIMIT_MULTIPLIER) || 1)
const g = globalThis as unknown as { __squashLimiters?: Record<string, RateLimiter> }
g.__squashLimiters ??= {
  loginByAccount: new RateLimiter({ limit: 10 * mult, windowMs: 15 * 60_000 }),
  loginByIp: new RateLimiter({ limit: 50 * mult, windowMs: 15 * 60_000 }),
  registerByIp: new RateLimiter({ limit: 5 * mult, windowMs: 60 * 60_000 }),
}
export const limiters = g.__squashLimiters

/** IP client sau reverse proxy (Caddy đặt X-Forwarded-For). */
export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return headers.get('x-real-ip')?.trim() || 'unknown'
}
