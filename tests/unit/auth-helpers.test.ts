import { describe, expect, it } from 'vitest'
import { localeFromAcceptLanguage } from '@/i18n/config'
import { safeCallbackUrl } from '@/lib/safe-url'
import { loginSchema, registerSchema } from '@/lib/validators/auth'
import { decodeMessage } from '@/lib/validators/zod-i18n'

describe('safeCallbackUrl — chống open redirect', () => {
  it.each([
    ['/p/OVF?x=1', '/p/OVF?x=1'],
    ['/', '/'],
    [undefined, '/'],
    ['https://evil.com', '/'],
    ['//evil.com', '/'],
    ['/\\evil.com', '/'],
    ['javascript:alert(1)', '/'],
    ['/login', '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeCallbackUrl(input)).toBe(expected)
  })
})

describe('localeFromAcceptLanguage (D21)', () => {
  it('chọn ngôn ngữ hỗ trợ có q cao nhất', () => {
    expect(localeFromAcceptLanguage('fr-FR,en;q=0.8,vi;q=0.9')).toBe('vi')
    expect(localeFromAcceptLanguage('en-US,en;q=0.9')).toBe('en')
  })
  it('không có ngôn ngữ hỗ trợ → undefined', () => {
    expect(localeFromAcceptLanguage('fr,de;q=0.5')).toBeUndefined()
    expect(localeFromAcceptLanguage(null)).toBeUndefined()
  })
})

describe('zod trả key i18n (D25)', () => {
  it('đăng ký: lỗi là key + tham số', () => {
    const r = registerSchema.safeParse({ name: '', email: 'x', password: '123' })
    expect(r.success).toBe(false)
    const byField = Object.fromEntries(r.error!.issues.map((i) => [i.path[0], decodeMessage(i.message)]))
    expect(byField.name).toEqual({ key: 'errors.required' })
    expect(byField.email).toEqual({ key: 'errors.invalidEmail' })
    expect(byField.password).toEqual({ key: 'errors.minLength', params: { min: 8 } })
  })

  it('email được trim + lowercase (D15)', () => {
    expect(loginSchema.parse({ email: '  A@B.COM ', password: 'x' }).email).toBe('a@b.com')
  })
})
