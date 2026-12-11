'use client'

// D47 — cài đặt GitHub Issues của dự án (chỉ Owner). Token chỉ gửi lên, không bao giờ nhận về.
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2Icon, UnplugIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, api, errorMessage } from '@/lib/client/api'

type Settings = {
  configured: boolean
  connected: boolean
  repo: string | null
  tokenLast4: string | null
  tokenUnreadable: boolean
}

export function GithubSettingsForm({ projectKey, initial, archived }: { projectKey: string; initial: Settings; archived: boolean }) {
  const t = useTranslations('github')
  const tAll = useTranslations()
  const router = useRouter()
  const [repo, setRepo] = useState(initial.repo ?? '')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const url = `/api/projects/${projectKey}/github`
  const disabled = archived || !initial.configured

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setFieldErrors({})
    try {
      const r = await api<{ repo: string }>(url, { method: 'PUT', body: { repo, token } })
      toast.success(t('savedOk', { repo: r.repo }))
      setToken('')
      setRepo(r.repo)
      router.refresh()
    } catch (err) {
      if (err instanceof ApiError && err.fields) setFieldErrors(err.fields)
      toast.error(errorMessage(err, tAll))
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    try {
      await api(url, { method: 'DELETE' })
      toast.success(t('disconnected'))
      setRepo('')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err, tAll))
    }
  }

  return (
    <div className="grid max-w-2xl gap-6">
      <form onSubmit={save} className="grid gap-4 rounded-lg border bg-card p-4" noValidate>
        <div className="grid gap-1">
          <h2 className="font-medium">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">{t('description')}</p>
        </div>

        {!initial.configured && (
          <Alert variant="destructive">
            <AlertDescription>{t('notConfigured')}</AlertDescription>
          </Alert>
        )}
        {initial.tokenUnreadable && (
          <Alert variant="destructive">
            <AlertDescription>{t('tokenUnreadable')}</AlertDescription>
          </Alert>
        )}
        {initial.connected && !initial.tokenUnreadable && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
            <CheckCircle2Icon className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <span className="font-medium">{t('connected', { repo: initial.repo ?? '' })}</span>
            {initial.tokenLast4 && <span className="text-muted-foreground">· {t('connectedToken', { last4: initial.tokenLast4 })}</span>}
          </div>
        )}

        <div className="grid gap-1.5">
          <Label htmlFor="gh-repo">{t('repo')}</Label>
          <Input
            id="gh-repo"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            placeholder="owner/repo"
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            aria-invalid={!!fieldErrors.repo}
          />
          <p className={fieldErrors.repo ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
            {fieldErrors.repo ?? t('repoHint')}
          </p>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="gh-token">{t('token')}</Label>
          <Input
            id="gh-token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={initial.connected && initial.tokenLast4 ? `••••••••${initial.tokenLast4}` : 'github_pat_…'}
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            aria-invalid={!!fieldErrors.token}
          />
          <p className={fieldErrors.token ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
            {fieldErrors.token ?? (initial.connected ? t('tokenReplaceHint') : t('tokenHint'))}
          </p>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          {initial.connected && (
            <Confirm
              title={t('disconnectConfirm')}
              description={t('disconnectDescription')}
              confirmLabel={t('disconnect')}
              onConfirm={disconnect}
              trigger={
                <Button type="button" variant="outline" disabled={archived}>
                  <UnplugIcon /> {t('disconnect')}
                </Button>
              }
            />
          )}
          <Button type="submit" disabled={disabled || busy || !repo.trim() || !token.trim()}>
            {busy ? tAll('common.saving') : t('connect')}
          </Button>
        </div>
      </form>
    </div>
  )
}
