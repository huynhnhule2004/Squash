'use client'

import { useTranslations } from 'next-intl'
import type { FieldError } from 'react-hook-form'
import { decodeMessage } from '@/lib/validators/zod-i18n'

/**
 * Dịch lỗi form: message là key i18n từ zod (D25, "errors.minLength|{min:8}") hoặc chuỗi
 * server đã dịch sẵn (setError từ `fields` của API) — chuỗi không phải key thì hiện nguyên văn.
 */
export function useErrorText() {
  const t = useTranslations()
  return (err?: FieldError | string | { message?: string }) => {
    const msg = typeof err === 'string' ? err : err?.message
    if (!msg) return undefined
    const { key, params } = decodeMessage(msg)
    if (t.has(key)) return t(key, params)
    return /^[a-z]+\.[A-Za-z.]+$/.test(key) ? t('errors.invalid') : msg
  }
}
