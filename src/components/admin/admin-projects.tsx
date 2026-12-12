'use client'

import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { LogInIcon, SearchIcon, UserCogIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import type { AdminProjectsQuery } from '@/lib/validators/admin'
import { AdminPager } from './admin-pager'

type Project = {
  id: string
  key: string
  name: string
  archived: boolean
  createdAt: string
  owners: { id: string; name: string; email: string; disabled: boolean }[]
  noActiveOwner: boolean
  memberCount: number
  issueCount: number
  isMember: boolean
}

/** D60 — dự án: Owner, số thành viên / bug; chỉ định Owner mới; super admin tự vào dự án (ghi nhật ký). */
export function AdminProjects({ query, data }: { query: AdminProjectsQuery; data: { total: number; page: number; pageSize: number; items: Project[] } }) {
  const t = useTranslations('admin')
  const tAll = useTranslations()
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [q, setQ] = useState(query.q ?? '')
  const [assign, setAssign] = useState<Project | null>(null)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    next.delete('page')
    router.push(`${pathname}?${next.toString()}`)
  }

  async function join(p: Project) {
    try {
      await api(`/api/admin/projects/${p.key}`, { method: 'PATCH', body: { action: 'join' } })
      router.push(`/p/${p.key}`)
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  async function submitOwner() {
    if (!assign) return
    setBusy(true)
    setEmailError(null)
    try {
      await api(`/api/admin/projects/${assign.key}`, { method: 'PATCH', body: { action: 'assignOwner', email } })
      toast.success(t('ownerAssigned', { email, project: assign.key }))
      setAssign(null)
      router.refresh()
    } catch (e) {
      if (e instanceof ApiError && e.fields?.email) setEmailError(e.fields.email)
      else toast.error(errorMessage(e, tAll))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <form
          className="relative min-w-0 flex-1 sm:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault()
            update({ q: q.trim() || null })
          }}
        >
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchProjects')} aria-label={t('searchProjects')} className="pl-8" />
        </form>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={!!query.noOwner} onCheckedChange={(v) => update({ noOwner: v ? '1' : null })} />
          {t('filterNoOwner')}
        </label>
        <span className="ml-auto text-sm text-muted-foreground">{t('projectCount', { count: data.total })}</span>
      </div>

      {data.items.length === 0 ? (
        <p className="rounded-lg border bg-card px-4 py-10 text-center text-sm text-muted-foreground">{t('noProjects')}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{t('colProject')}</th>
                <th className="px-3 py-2 font-medium">{t('colOwners')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('colMembers')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('colBugs')}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id} className="border-b last:border-0" data-testid="admin-project-row">
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                      <span className="font-medium">{p.name}</span>
                      {p.archived && <Badge variant="outline">{t('badgeArchived')}</Badge>}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {p.noActiveOwner && <Badge variant="destructive" className="mr-1.5">{t('badgeNoOwner')}</Badge>}
                    <span className="text-muted-foreground">
                      {p.owners.map((o) => (o.disabled ? `${o.name} (${t('badgeDisabled').toLowerCase()})` : o.name)).join(', ') || '—'}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.memberCount}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.issueCount}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAssign(p)
                          setEmail('')
                          setEmailError(null)
                        }}
                      >
                        <UserCogIcon /> {t('assignOwner')}
                      </Button>
                      {p.isMember ? (
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`/p/${p.key}`}>{t('open')}</Link>
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => void join(p)} title={t('joinHint')}>
                          <LogInIcon /> {t('join')}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AdminPager total={data.total} page={data.page} pageSize={data.pageSize} />

      <Dialog open={!!assign} onOpenChange={(o) => !o && setAssign(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('assignOwnerTitle', { project: assign?.key ?? '' })}</DialogTitle>
            <DialogDescription>{t('assignOwnerDesc')}</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              void submitOwner()
            }}
          >
            <Label htmlFor="owner-email">{t('ownerEmail')}</Label>
            <Input id="owner-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!emailError} autoFocus />
            {emailError && <p className="text-sm text-destructive">{emailError}</p>}
          </form>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAssign(null)}>
              {tAll('common.cancel')}
            </Button>
            <Button onClick={() => void submitOwner()} disabled={busy || !email.trim()}>
              {t('assignOwner')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
