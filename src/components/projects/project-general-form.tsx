'use client'

import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArchiveIcon, ArchiveRestoreIcon, Trash2Icon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { DeleteProjectDialog } from '@/components/projects/delete-project-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api, errorMessage } from '@/lib/client/api'

export function ProjectGeneralForm({
  projectKey,
  initial,
  archived,
}: {
  projectKey: string
  initial: { name: string; description: string }
  archived: boolean
}) {
  const t = useTranslations('projects')
  const tAll = useTranslations()
  const router = useRouter()
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [busy, setBusy] = useState(false)
  const base = `/api/projects/${projectKey}`

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api(base, { method: 'PATCH', body: { name, description: description || null } })
      toast.success(tAll('common.saved'))
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err, tAll))
    } finally {
      setBusy(false)
    }
  }

  async function setArchived(value: boolean) {
    try {
      await api(base, { method: 'PATCH', body: { archived: value } })
      toast.success(value ? t('archivedDone') : t('unarchivedDone'))
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err, tAll))
    }
  }

  return (
    <div className="grid max-w-2xl gap-6">
      <form onSubmit={save} className="grid gap-4 rounded-lg border bg-card p-4">
        <h2 className="font-medium">{t('generalTitle')}</h2>
        <div className="grid gap-1.5">
          <Label htmlFor="p-name">{t('name')}</Label>
          <Input id="p-name" value={name} disabled={archived} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-key">{t('key')}</Label>
          <Input id="p-key" value={projectKey} disabled className="font-mono" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-desc">{t('description')}</Label>
          <Textarea id="p-desc" rows={3} value={description} disabled={archived} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || archived || !name.trim()}>
            {tAll('common.save')}
          </Button>
        </div>
      </form>

      <section className="grid gap-2 rounded-lg border bg-card p-4">
        <h2 className="font-medium">{t('archiveTitle')}</h2>
        <p className="text-sm text-muted-foreground">{t('archiveDescription')}</p>
        <div>
          {archived ? (
            <Button variant="outline" onClick={() => setArchived(false)}>
              <ArchiveRestoreIcon /> {t('unarchiveButton')}
            </Button>
          ) : (
            <Confirm
              title={t('archiveConfirm', { name })}
              description={t('archiveDescription')}
              confirmLabel={t('archiveButton')}
              onConfirm={() => setArchived(true)}
              trigger={
                <Button variant="destructive">
                  <ArchiveIcon /> {t('archiveButton')}
                </Button>
              }
            />
          )}
        </div>
      </section>

      <DeleteProjectSection projectKey={projectKey} name={name} />
    </div>
  )
}

/** D64: khối xoá vĩnh viễn ở cuối trang Cài đặt → Chung. */
function DeleteProjectSection({ projectKey, name }: { projectKey: string; name: string }) {
  const t = useTranslations('projects')
  const [open, setOpen] = useState(false)
  return (
    <section className="grid gap-2 rounded-lg border border-destructive/40 bg-card p-4">
      <h2 className="font-medium text-destructive">{t('deleteTitle')}</h2>
      <p className="text-sm text-muted-foreground">{t('deleteDescription')}</p>
      <p className="text-sm text-muted-foreground">{t('closedHint')}</p>
      <div>
        <Button variant="destructive" onClick={() => setOpen(true)}>
          <Trash2Icon /> {t('deleteButton')}
        </Button>
      </div>
      <DeleteProjectDialog projectKey={projectKey} name={name} open={open} onOpenChange={setOpen} />
    </section>
  )
}
