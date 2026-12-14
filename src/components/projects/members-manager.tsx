'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { initials } from '@/lib/initials'
import { useRouter } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { CheckIcon, MailIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ApiError, api, errorMessage } from '@/lib/client/api'

const noopSubscribe = () => () => {}

type Role = 'OWNER' | 'MEMBER'
type Member = { id: string; name: string; email: string; image: string | null; role: Role; joinedAt: string }
type Invite = { id: string; email: string; role: Role }


export function MembersManager({
  projectKey,
  currentUserId,
  canManage,
  members,
  pendingInvites,
  awaitingApproval,
  now,
}: {
  projectKey: string
  currentUserId: string
  canManage: boolean
  members: Member[]
  pendingInvites: Invite[]
  awaitingApproval: (Invite & { claimedName: string })[]
  /** mốc giờ của server — server và trình duyệt cùng ra "3 phút trước", tránh lệch hydration (React #418) */
  now: string
}) {
  const t = useTranslations('members')
  const tAll = useTranslations()
  const format = useFormatter()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('MEMBER')
  const [emailError, setEmailError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const base = `/api/projects/${projectKey}`

  async function run(fn: () => Promise<unknown>, success: string) {
    try {
      await fn()
      toast.success(success)
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    setEmailError(undefined)
    setBusy(true)
    try {
      const r = await api<{ status: 'added' | 'invited' }>(`${base}/members`, { body: { email, role } })
      toast.success(r.status === 'added' ? t('added', { email }) : t('invited', { email }))
      setEmail('')
      router.refresh()
    } catch (err) {
      if (err instanceof ApiError && (err.fields?.email || err.code === 'ALREADY_MEMBER')) setEmailError(err.fields?.email ?? err.message)
      else toast.error(errorMessage(err, tAll))
    } finally {
      setBusy(false)
    }
  }

  // origin chỉ có ở client: server + lần hydrate đầu dùng '/register', sau đó mới là URL đầy đủ (tránh lệch hydration)
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => '')
  const registerUrl = `${origin}/register`

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">{t('subtitle')}</p>

      {canManage && (
        <form onSubmit={invite} className="grid gap-3 rounded-lg border bg-card p-4" noValidate>
          <div>
            <h2 className="font-medium">{t('inviteTitle')}</h2>
            <p className="text-sm text-muted-foreground">{t('inviteHint')}</p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <div className="grid min-w-60 flex-1 gap-1">
              <Label htmlFor="invite-email" className="sr-only">
                {tAll('auth.email')}
              </Label>
              <Input
                id="invite-email"
                type="email"
                placeholder={t('emailPlaceholder')}
                value={email}
                aria-invalid={!!emailError}
                onChange={(e) => setEmail(e.target.value)}
              />
              {emailError && <p className="text-sm text-destructive">{emailError}</p>}
            </div>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger className="w-32" aria-label={t('role')}>
                <SelectValue>{t(`role${role}`)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="MEMBER">{t('roleMEMBER')}</SelectItem>
                <SelectItem value="OWNER">{t('roleOWNER')}</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" disabled={busy || !email.trim()}>
              <MailIcon /> {t('inviteButton')}
            </Button>
          </div>
        </form>
      )}

      {awaitingApproval.length > 0 && (
        <section className="grid gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4">
          <h2 className="font-medium">{t('approvalTitle')}</h2>
          <p className="text-sm text-muted-foreground">{t('approvalHint')}</p>
          <ul className="divide-y">
            {awaitingApproval.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{i.email}</div>
                  <div className="text-xs text-muted-foreground">
                    {t('registeredAs', { name: i.claimedName })} · {t(`role${i.role}`)}
                  </div>
                </div>
                {canManage && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => run(() => api(`${base}/invites/${i.id}/approve`, { method: 'POST' }), t('approved', { email: i.email }))}>
                      <CheckIcon /> {t('approve')}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => run(() => api(`${base}/invites/${i.id}`, { method: 'DELETE' }), t('rejected'))}>
                      <XIcon /> {t('reject')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-2">
        <h2 className="font-medium">{t('title')}</h2>
        <ul className="divide-y rounded-lg border bg-card">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Avatar className="size-8">
                {m.image && <AvatarImage src={m.image} alt="" />}
                <AvatarFallback>{initials(m.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {m.name} {m.id === currentUserId && <span className="text-muted-foreground">({t('you')})</span>}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {m.email} · {t('joined', { time: format.relativeTime(new Date(m.joinedAt), new Date(now)) })}
                </div>
              </div>
              {canManage ? (
                <>
                  <Select
                    value={m.role}
                    onValueChange={(v) =>
                      run(() => api(`${base}/members/${m.id}`, { method: 'PATCH', body: { role: v } }), t('roleChanged'))
                    }
                  >
                    <SelectTrigger size="sm" className="w-28" aria-label={t('role')}>
                      <SelectValue>{t(`role${m.role}`)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MEMBER">{t('roleMEMBER')}</SelectItem>
                      <SelectItem value="OWNER">{t('roleOWNER')}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Confirm
                    title={t('remove')}
                    description={t('removeConfirm', { name: m.name })}
                    confirmLabel={tAll('common.delete')}
                    onConfirm={() => run(() => api(`${base}/members/${m.id}`, { method: 'DELETE' }), t('removed'))}
                    trigger={
                      <Button size="icon-sm" variant="ghost" aria-label={t('remove')} title={t('remove')}>
                        <Trash2Icon />
                      </Button>
                    }
                  />
                </>
              ) : (
                <Badge variant={m.role === 'OWNER' ? 'default' : 'secondary'}>{t(`role${m.role}`)}</Badge>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-2">
        <h2 className="font-medium">{t('pendingTitle')}</h2>
        {pendingInvites.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('pendingEmpty')}</p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {pendingInvites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{i.email}</div>
                  <div className="text-xs text-muted-foreground">{t('pendingHint', { url: registerUrl })}</div>
                </div>
                <Badge variant="secondary">{t(`role${i.role}`)}</Badge>
                {canManage && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t('cancelInvite')}
                    title={t('cancelInvite')}
                    onClick={() => run(() => api(`${base}/invites/${i.id}`, { method: 'DELETE' }), t('inviteCancelled'))}
                  >
                    <XIcon />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
