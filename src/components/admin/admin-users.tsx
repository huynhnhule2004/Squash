'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { CopyIcon, KeyRoundIcon, LockIcon, MoreHorizontalIcon, SearchIcon, UnlockIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { MemberAvatar } from '@/components/common/member-avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, errorMessage } from '@/lib/client/api'
import type { AdminUsersQuery } from '@/lib/validators/admin'
import { AdminPager } from './admin-pager'

type User = {
  id: string
  email: string
  name: string
  image: string | null
  createdAt: string
  lastLoginAt: string | null
  disabled: boolean
  mustChangePassword: boolean
  hasPassword: boolean
  providers: string[]
  projectCount: number
  isSuperadmin: boolean
  isSelf: boolean
}

/** D60 — danh sách người dùng: tìm, lọc trạng thái, khoá / mở khoá, đặt lại mật khẩu. */
export function AdminUsers({ query, data }: { query: AdminUsersQuery; data: { total: number; page: number; pageSize: number; items: User[]; now: string } }) {
  const t = useTranslations('admin')
  const tAll = useTranslations()
  const format = useFormatter()
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [q, setQ] = useState(query.q ?? '')
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null)
  const [confirmUser, setConfirmUser] = useState<{ user: User; action: 'disable' | 'resetPassword' } | null>(null)

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    next.delete('page')
    router.push(`${pathname}?${next.toString()}`)
  }

  async function act(u: User, action: 'disable' | 'enable' | 'resetPassword') {
    try {
      const r = await api<{ password?: string } | undefined>(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { action } })
      if (action === 'resetPassword' && r?.password) setTemp({ email: u.email, password: r.password })
      else toast.success(t(action === 'disable' ? 'disabledToast' : 'enabledToast', { name: u.name }))
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="relative min-w-0 flex-1 sm:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault()
            update({ q: q.trim() || null })
          }}
        >
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchUsers')} aria-label={t('searchUsers')} className="pl-8" />
        </form>
        <Select value={query.status} onValueChange={(v) => update({ status: v === 'all' ? null : v })}>
          <SelectTrigger className="w-40" aria-label={t('statusFilter')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('statusAll')}</SelectItem>
            <SelectItem value="active">{t('statusActive')}</SelectItem>
            <SelectItem value="disabled">{t('statusDisabled')}</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto text-sm text-muted-foreground">{t('userCount', { count: data.total })}</span>
      </div>

      {data.items.length === 0 ? (
        <p className="rounded-lg border bg-card px-4 py-10 text-center text-sm text-muted-foreground">{t('noUsers')}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{t('colUser')}</th>
                <th className="px-3 py-2 font-medium">{t('colLogin')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('colProjects')}</th>
                <th className="px-3 py-2 font-medium">{t('colCreated')}</th>
                <th className="px-3 py-2 font-medium">{t('colLastLogin')}</th>
                <th className="w-10 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((u) => (
                <tr key={u.id} className="border-b last:border-0" data-testid="admin-user-row">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2.5">
                      <MemberAvatar id={u.id} name={u.name} image={u.image} className="size-8" />
                      <div className="grid min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5 font-medium">
                          <span className="truncate">{u.name}</span>
                          {u.isSuperadmin && <Badge variant="secondary">{t('badgeAdmin')}</Badge>}
                          {u.disabled && <Badge variant="destructive">{t('badgeDisabled')}</Badge>}
                          {u.mustChangePassword && !u.disabled && <Badge variant="outline">{t('badgeMustChange')}</Badge>}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{u.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {[...(u.providers.includes('google') ? ['Google'] : []), ...(u.hasPassword ? [t('loginPassword')] : [])].join(' · ') || '—'}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{u.projectCount}</td>
                  <td className="px-3 py-2 text-muted-foreground tabular-nums">{format.dateTime(new Date(u.createdAt), 'date')}</td>
                  <td className="px-3 py-2 text-muted-foreground">{u.lastLoginAt ? format.relativeTime(new Date(u.lastLoginAt), new Date(data.now)) : t('never')}</td>
                  <td className="px-3 py-2">
                    {!u.isSelf && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-8" aria-label={t('actionsFor', { name: u.name })}>
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setConfirmUser({ user: u, action: 'resetPassword' })}>
                            <KeyRoundIcon /> {t('resetPassword')}
                          </DropdownMenuItem>
                          {u.disabled ? (
                            <DropdownMenuItem onSelect={() => void act(u, 'enable')}>
                              <UnlockIcon /> {t('enable')}
                            </DropdownMenuItem>
                          ) : (
                            !u.isSuperadmin && (
                              <DropdownMenuItem variant="destructive" onSelect={() => setConfirmUser({ user: u, action: 'disable' })}>
                                <LockIcon /> {t('disable')}
                              </DropdownMenuItem>
                            )
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AdminPager total={data.total} page={data.page} pageSize={data.pageSize} />

      {confirmUser && (
        <Confirm
          key={`${confirmUser.user.id}-${confirmUser.action}`}
          open
          onOpenChange={(o) => !o && setConfirmUser(null)}
          title={t(confirmUser.action === 'disable' ? 'disableTitle' : 'resetTitle', { name: confirmUser.user.name })}
          description={t(confirmUser.action === 'disable' ? 'disableDesc' : 'resetDesc')}
          confirmLabel={t(confirmUser.action === 'disable' ? 'disable' : 'resetPassword')}
          destructive={confirmUser.action === 'disable'}
          onConfirm={() => act(confirmUser.user, confirmUser.action)}
        />
      )}

      <Dialog open={!!temp} onOpenChange={(o) => !o && setTemp(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('tempTitle')}</DialogTitle>
            <DialogDescription>{t('tempDesc', { email: temp?.email ?? '' })}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded-md border bg-muted px-3 py-2 font-mono text-base tracking-wider select-all" data-testid="temp-password">
              {temp?.password}
            </code>
            <Button
              variant="outline"
              size="icon"
              aria-label={t('copy')}
              onClick={async () => {
                await navigator.clipboard.writeText(temp?.password ?? '').catch(() => undefined)
                toast.success(t('copied'))
              }}
            >
              <CopyIcon />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setTemp(null)}>{t('done')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
