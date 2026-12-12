'use client'

import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { changePasswordAction, logoutAction } from '@/app/(auth)/actions'

/** D60: đổi mật khẩu — mật khẩu hiện tại (mật khẩu tạm admin gửi) + mật khẩu mới ≥ 8 ký tự, nhập lại. */
export function ChangePasswordForm({ email }: { email: string }) {
  const t = useTranslations()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<{ key: string; field?: 'current' | 'next' | 'confirm' } | null>(null)

  function submit(form: FormData) {
    const current = String(form.get('current') ?? '')
    const next = String(form.get('next') ?? '')
    if (next.length < 8) return setError({ key: 'auth.passwordHint', field: 'next' })
    if (next !== String(form.get('confirm') ?? '')) return setError({ key: 'auth.passwordMismatch', field: 'confirm' })
    setError(null)
    startTransition(async () => {
      const r = await changePasswordAction({ current, next })
      if (r?.errorKey) setError({ key: r.errorKey, field: r.field })
    })
  }

  const msg = (f: 'current' | 'next' | 'confirm') => (error?.field === f ? t(error.key) : undefined)

  return (
    <form action={submit} className="grid gap-4" noValidate>
      {/* giúp trình quản lý mật khẩu lưu đúng tài khoản */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      {error && !error.field && (
        <Alert variant="destructive">
          <AlertDescription>{t(error.key)}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="current">{t('auth.currentPassword')}</Label>
        <Input id="current" name="current" type="password" autoComplete="current-password" required aria-invalid={!!msg('current')} />
        {msg('current') && <p className="text-sm text-destructive">{msg('current')}</p>}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="next">{t('auth.newPassword')}</Label>
        <Input id="next" name="next" type="password" autoComplete="new-password" minLength={8} required aria-invalid={!!msg('next')} />
        {msg('next') ? <p className="text-sm text-destructive">{msg('next')}</p> : <p className="text-xs text-muted-foreground">{t('auth.passwordHint')}</p>}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="confirm">{t('auth.confirmPassword')}</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required aria-invalid={!!msg('confirm')} />
        {msg('confirm') && <p className="text-sm text-destructive">{msg('confirm')}</p>}
      </div>
      <Button type="submit" className="h-10" disabled={pending}>
        {pending ? t('common.saving') : t('auth.changePasswordSubmit')}
      </Button>
      <Button type="button" variant="ghost" onClick={() => startTransition(() => logoutAction())}>
        {t('auth.logout')}
      </Button>
    </form>
  )
}
