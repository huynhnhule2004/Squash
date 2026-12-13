'use client'

// D59 — cài đặt GitHub của dự án qua GitHub App (chỉ Owner): Kết nối GitHub → chọn repo → (đổi repo / gỡ kết nối).
import { useTranslations } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckCircle2Icon, ExternalLinkIcon, LockIcon, RefreshCwIcon, SearchIcon, UnplugIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { normalizeVi } from '@/lib/search/normalize'
import { cn } from '@/lib/utils'

type Settings = {
  configured: boolean
  connected: boolean
  repo: string | null
  account: string | null
  installationId: string | null
  pending: { id: string; account: string }[]
}
type Repo = { id: string; fullName: string; private: boolean; hasIssues: boolean }

export function GithubSettingsForm({ projectKey, initial, archived }: { projectKey: string; initial: Settings; archived: boolean }) {
  const t = useTranslations('github')
  const tAll = useTranslations()
  const router = useRouter()
  const sp = useSearchParams()
  const base = `/api/projects/${projectKey}/github`
  const disabled = archived || !initial.configured

  // Các bản cài chọn repo được: vừa xác minh trên GitHub + bản cài đang nối
  const installs = useMemo(() => {
    const list = [...initial.pending]
    if (initial.installationId && !list.some((i) => i.id === initial.installationId)) {
      list.unshift({ id: initial.installationId, account: initial.account ?? '?' })
    }
    return list
  }, [initial])
  const [picking, setPicking] = useState(!initial.connected && initial.pending.length > 0)
  const [installId, setInstallId] = useState<string | null>(installs[0]?.id ?? null)
  // kết quả tải repo gắn với installId đã tải — đổi bản cài thì coi như đang tải (không setState trong effect)
  const [loaded, setLoaded] = useState<{ id: string; repos: Repo[] | null; error: string | null } | null>(null)
  const repos = loaded && loaded.id === installId ? loaded.repos : null
  const loadErr = loaded && loaded.id === installId ? loaded.error : null
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  // Thông báo sau khi GitHub chuyển về (?verified=n | ?error=...) rồi xoá query
  useEffect(() => {
    const err = sp.get('error')
    const verified = sp.get('verified')
    if (!err && verified === null) return
    if (err) toast.error(t.has(`errors.${err}`) ? t(`errors.${err}`) : t('errors.UNKNOWN'))
    else if (verified === '0') toast.warning(t('noInstallations'))
    router.replace(`/p/${projectKey}/settings/github`)
    // chỉ chạy lúc vào trang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!picking || !installId) return
    let off = false
    const id = installId
    api<Repo[]>(`${base}/repos?installationId=${id}`)
      .then((r) => !off && setLoaded({ id, repos: r, error: null }))
      .catch((e) => !off && setLoaded({ id, repos: null, error: errorMessage(e, tAll) }))
    return () => {
      off = true
    }
  }, [picking, installId, base, tAll])

  const shown = useMemo(() => {
    const n = normalizeVi(q.trim())
    return (repos ?? []).filter((r) => !n || normalizeVi(r.fullName).includes(n))
  }, [repos, q])

  async function choose(r: Repo) {
    if (!installId) return
    setBusy(r.id)
    try {
      const res = await api<{ repo: string }>(base, { method: 'PUT', body: { installationId: installId, repoId: r.id } })
      toast.success(t('savedOk', { repo: res.repo }))
      setPicking(false)
      router.refresh()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'FORBIDDEN') setPicking(false)
      toast.error(errorMessage(e, tAll))
    } finally {
      setBusy(null)
    }
  }

  async function disconnect() {
    try {
      await api(base, { method: 'DELETE' })
      toast.success(t('disconnected'))
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  const connectHref = (mode: 'install' | 'pick') => `${base}/connect?mode=${mode}`

  return (
    <div className="grid max-w-2xl gap-6">
      <section className="grid gap-4 rounded-lg border bg-card p-4">
        <div className="grid gap-1">
          <h2 className="font-medium">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">{t('description')}</p>
        </div>

        {!initial.configured && (
          <Alert variant="destructive">
            <AlertDescription>{t('notConfigured')}</AlertDescription>
          </Alert>
        )}

        {initial.connected && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
            <CheckCircle2Icon className="size-4 text-success" aria-hidden />
            <span className="font-medium">{t('connected', { repo: initial.repo ?? '' })}</span>
            {initial.account && <span className="text-muted-foreground">· {t('viaInstallation', { account: initial.account })}</span>}
            <a
              href={`https://github.com/${initial.repo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              GitHub <ExternalLinkIcon className="size-3" aria-hidden />
            </a>
          </div>
        )}

        {!initial.connected && !picking && (
          <ol className="grid gap-1.5 text-sm text-muted-foreground">
            <li>1. {t('step1')}</li>
            <li>2. {t('step2')}</li>
            <li>3. {t('step3')}</li>
          </ol>
        )}

        {picking && (
          <div className="grid gap-3">
            {installs.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('account')}>
                {installs.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    role="radio"
                    aria-checked={installId === i.id}
                    onClick={() => setInstallId(i.id)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-sm',
                      installId === i.id ? 'border-primary bg-primary/10 font-medium' : 'text-muted-foreground hover:bg-accent',
                    )}
                  >
                    {i.account}
                  </button>
                ))}
              </div>
            )}
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('findRepo')}
                aria-label={t('findRepo')}
                className="pl-8"
              />
            </div>
            <div className="max-h-80 overflow-y-auto rounded-md border" aria-busy={repos === null && !loadErr}>
              {loadErr ? (
                <p className="p-3 text-sm text-destructive">{loadErr}</p>
              ) : repos === null ? (
                <p className="p-3 text-sm text-muted-foreground">{tAll('common.loading')}</p>
              ) : shown.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">{repos.length ? t('noRepoMatch') : t('noRepos')}</p>
              ) : (
                <ul className="divide-y">
                  {shown.map((r) => {
                    const current = initial.connected && r.fullName === initial.repo
                    return (
                      <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                        {r.private && <LockIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label={t('private')} />}
                        <span className="min-w-0 flex-1 truncate font-mono">{r.fullName}</span>
                        {!r.private && r.hasIssues && !current && <span className="text-xs text-warning">{t('publicRepo')}</span>}
                        {!r.hasIssues ? (
                          <span className="text-xs text-muted-foreground">{t('issuesOff')}</span>
                        ) : current ? (
                          <span className="text-xs text-success">{t('current')}</span>
                        ) : (
                          (() => {
                            const btn = (
                              <Button size="sm" variant="outline" disabled={disabled || busy !== null} onClick={r.private ? () => choose(r) : undefined}>
                                {busy === r.id ? tAll('common.saving') : t('choose')}
                              </Button>
                            )
                            // repo công khai: nội dung bug khi tạo issue ai cũng xem được → hỏi lại
                            return r.private ? (
                              btn
                            ) : (
                              <Confirm
                                title={t('publicRepo')}
                                description={t('publicConfirm', { repo: r.fullName })}
                                confirmLabel={t('choose')}
                                destructive={false}
                                onConfirm={() => choose(r)}
                                trigger={btn}
                              />
                            )
                          })()
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {t('repoMissing')}{' '}
              <a href={connectHref('install')} className="text-primary hover:underline">
                {t('addRepos')}
              </a>
            </p>
          </div>
        )}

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
          {picking ? (
            <Button type="button" variant="ghost" onClick={() => setPicking(false)}>
              {tAll('common.cancel')}
            </Button>
          ) : initial.connected ? (
            <Button type="button" variant="outline" disabled={disabled} onClick={() => setPicking(true)}>
              <RefreshCwIcon /> {t('changeRepo')}
            </Button>
          ) : null}
          {!picking && (
            <>
              {!initial.connected && (
                <LinkButton href={connectHref('pick')} disabled={disabled} variant="outline">
                  {t('useExisting')}
                </LinkButton>
              )}
              <LinkButton href={connectHref('install')} disabled={disabled}>
                {initial.connected ? t('addRepos') : t('connectGithub')}
              </LinkButton>
            </>
          )}
        </div>
      </section>
      {initial.connected && (
        <section className="grid gap-1.5 rounded-lg border bg-card p-4 text-sm">
          <h3 className="font-medium">{t('syncTitle')}</h3>
          <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
            <li>{t('syncStatusOut')}</li>
            <li>{t('syncStatusIn')}</li>
            <li>{t('syncComments')}</li>
            <li>{t('syncImages')}</li>
          </ul>
        </section>
      )}
    </div>
  )
}

/** Nút dẫn sang GitHub (điều hướng thật, không qua router); bị khoá → nút disabled thật. */
function LinkButton({
  href,
  disabled,
  variant,
  children,
}: {
  href: string
  disabled: boolean
  variant?: 'outline'
  children: React.ReactNode
}) {
  if (disabled) {
    return (
      <Button type="button" variant={variant} disabled>
        {children}
      </Button>
    )
  }
  return (
    <Button asChild variant={variant}>
      <a href={href}>{children}</a>
    </Button>
  )
}
