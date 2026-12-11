import { describe, expect, it } from 'vitest'
import { RateLimiter, clientIp } from '@/lib/rate-limit'

describe('RateLimiter (D39)', () => {
  it('cho phép đúng `limit` lần trong cửa sổ, lần sau bị chặn kèm thời gian chờ', () => {
    let t = 1_000_000
    const rl = new RateLimiter({ limit: 3, windowMs: 60_000 }, () => t)
    expect([rl.hit('a').ok, rl.hit('a').ok, rl.hit('a').ok]).toEqual([true, true, true])
    const blocked = rl.hit('a')
    expect(blocked.ok).toBe(false)
    expect(blocked.retryAfterMs).toBe(60_000)
    // key khác không bị ảnh hưởng
    expect(rl.hit('b').ok).toBe(true)
    // hết cửa sổ → được thử lại
    t += 60_001
    expect(rl.hit('a').ok).toBe(true)
  })

  it('cửa sổ trượt: lần thử cũ rơi ra thì có thêm lượt', () => {
    let t = 0
    const rl = new RateLimiter({ limit: 2, windowMs: 10_000 }, () => t)
    rl.hit('k')
    t = 6_000
    rl.hit('k')
    expect(rl.hit('k').ok).toBe(false)
    t = 10_001 // lần đầu (t=0) rơi khỏi cửa sổ
    expect(rl.hit('k').ok).toBe(true)
  })

  it('reset sau khi đăng nhập thành công', () => {
    const rl = new RateLimiter({ limit: 1, windowMs: 60_000 })
    rl.hit('x')
    expect(rl.hit('x').ok).toBe(false)
    rl.reset('x')
    expect(rl.hit('x').ok).toBe(true)
  })

  it('clientIp lấy IP đầu của X-Forwarded-For', () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }))).toBe('1.2.3.4')
    expect(clientIp(new Headers({ 'x-real-ip': '5.6.7.8' }))).toBe('5.6.7.8')
    expect(clientIp(new Headers())).toBe('unknown')
  })
})
