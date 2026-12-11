import { z } from 'zod'

// D25: zod trả KEY i18n làm message; client/server dịch ở tầng hiển thị.
// Message dạng "errors.minLength|{\"min\":8}" để mang theo tham số mà vẫn là string.
export function encodeMessage(key: string, params?: Record<string, string | number>) {
  return params ? `${key}|${JSON.stringify(params)}` : key
}

export function decodeMessage(message: string): { key: string; params?: Record<string, string | number> } {
  const i = message.indexOf('|')
  if (i < 0) return { key: message }
  try {
    return { key: message.slice(0, i), params: JSON.parse(message.slice(i + 1)) }
  } catch {
    return { key: message.slice(0, i) }
  }
}

let configured = false

export function configureZodI18n() {
  if (configured) return
  configured = true
  z.config({
    customError: (issue) => {
      switch (issue.code) {
        case 'invalid_type':
          return issue.input === undefined || issue.input === null ? 'errors.required' : 'errors.invalidType'
        case 'too_small':
          if (issue.origin === 'string') {
            return Number(issue.minimum) <= 1
              ? 'errors.required'
              : encodeMessage('errors.minLength', { min: Number(issue.minimum) })
          }
          return encodeMessage('errors.tooSmall', { min: Number(issue.minimum) })
        case 'too_big':
          return issue.origin === 'string'
            ? encodeMessage('errors.maxLength', { max: Number(issue.maximum) })
            : encodeMessage('errors.tooBig', { max: Number(issue.maximum) })
        case 'invalid_format':
          if (issue.format === 'email') return 'errors.invalidEmail'
          if (issue.format === 'url') return 'errors.invalidUrl'
          return 'errors.invalidFormat'
        case 'invalid_value':
          return 'errors.notInOptions'
        default:
          return 'errors.invalid'
      }
    },
  })
}

configureZodI18n()

export { z }
