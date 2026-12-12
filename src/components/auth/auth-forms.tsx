'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useForm, type FieldError } from 'react-hook-form'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { googleSignInAction, loginAction, registerAction } from '@/app/(auth)/actions'
import { loginSchema, registerSchema, type LoginInput, type RegisterInput } from '@/lib/validators/auth'
import { decodeMessage } from '@/lib/validators/zod-i18n'

function useErrorText() {
  const t = useTranslations()
  return (err?: FieldError | string) => {
    const msg = typeof err === 'string' ? err : err?.message
    if (!msg) return undefined
    const { key, params } = decodeMessage(msg)
    return t.has(key) ? t(key, params) : t('errors.invalid')
  }
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

function GoogleButton({ callbackUrl }: { callbackUrl?: string }) {
  const t = useTranslations('auth')
  const [pending, startTransition] = useTransition()
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-10 w-full"
        disabled={pending}
        onClick={() => startTransition(() => googleSignInAction(callbackUrl))}
      >
        <GoogleIcon />
        {t('continueWithGoogle')}
      </Button>
      <div className="relative my-1 text-center text-xs uppercase text-muted-foreground">
        <span className="absolute inset-x-0 top-1/2 border-t" />
        <span className="relative bg-background px-2 sm:bg-card">{useTranslations('common')('or')}</span>
      </div>
    </>
  )
}

export function LoginForm({
  callbackUrl,
  googleEnabled,
  passwordEnabled,
  oauthErrorKey,
}: {
  callbackUrl?: string
  googleEnabled: boolean
  passwordEnabled: boolean
  oauthErrorKey?: string
}) {
  const t = useTranslations('auth')
  const errText = useErrorText()
  const [serverError, setServerError] = useState<string | undefined>(oauthErrorKey)
  const [pending, startTransition] = useTransition()
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setServerError(undefined)
      const res = await loginAction(values, callbackUrl)
      if (res?.errorKey) setServerError(res.errorKey)
    }),
  )

  return (
    <div className="grid gap-4">
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{errText(serverError)}</AlertDescription>
        </Alert>
      )}
      {googleEnabled && <GoogleButton callbackUrl={callbackUrl} />}
      {passwordEnabled && (
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <Field id="email" label={t('email')} error={errText(errors.email)}>
            <Input className="h-10"
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              aria-invalid={!!errors.email}
              {...form.register('email')}
            />
          </Field>
          <Field id="password" label={t('password')} error={errText(errors.password)}>
            <Input className="h-10"
              id="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              {...form.register('password')}
            />
          </Field>
          <Button type="submit" className="h-10 w-full" disabled={pending}>
            {t('loginButton')}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {t('noAccount')}{' '}
            <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
              {t('registerLink')}
            </Link>
          </p>
        </form>
      )}
    </div>
  )
}

export function RegisterForm({ googleEnabled }: { googleEnabled: boolean }) {
  const t = useTranslations('auth')
  const errText = useErrorText()
  const [serverError, setServerError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '' },
  })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit((values) =>
    startTransition(async () => {
      setServerError(undefined)
      const res = await registerAction(values)
      if (res?.errorKey === 'errors.emailTaken') {
        form.setError('email', { message: res.errorKey })
      } else if (res?.errorKey) {
        setServerError(res.errorKey)
      }
    }),
  )

  return (
    <div className="grid gap-4">
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{errText(serverError)}</AlertDescription>
        </Alert>
      )}
      {googleEnabled && <GoogleButton />}
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <Field id="name" label={t('name')} error={errText(errors.name)}>
          <Input className="h-10" id="name" autoComplete="name" autoFocus aria-invalid={!!errors.name} {...form.register('name')} />
        </Field>
        <Field id="email" label={t('email')} error={errText(errors.email)}>
          <Input className="h-10"
            id="email"
            type="email"
            autoComplete="email"
            aria-invalid={!!errors.email}
            {...form.register('email')}
          />
        </Field>
        <Field id="password" label={t('password')} hint={t('passwordHint')} error={errText(errors.password)}>
          <Input className="h-10"
            id="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            {...form.register('password')}
          />
        </Field>
        <Button type="submit" className="h-10 w-full" disabled={pending}>
          {t('registerButton')}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {t('haveAccount')}{' '}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            {t('loginLink')}
          </Link>
        </p>
      </form>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
      />
    </svg>
  )
}
