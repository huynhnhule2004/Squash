'use client'

import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, errorMessage } from '@/lib/client/api'

/** D64: hộp xoá vĩnh viễn dự án — gõ lại đúng mã dự án mới bật nút xoá. Dùng ở Cài đặt → Chung và menu dự án ở thanh bên. */
export function DeleteProjectDialog({
  projectKey,
  name,
  open,
  onOpenChange,
}: {
  projectKey: string
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations('projects')
  const tAll = useTranslations()
  const router = useRouter()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const matches = typed.trim().toUpperCase() === projectKey

  async function remove() {
    setBusy(true)
    try {
      await api(`/api/projects/${projectKey}/delete`, { method: 'POST', body: { confirmKey: typed } })
      toast.success(t('deletedDone', { key: projectKey }))
      onOpenChange(false)
      router.replace('/')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err, tAll))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return
        onOpenChange(o)
        if (!o) setTyped('')
      }}
    >
      <AlertDialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (matches && !busy) void remove()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteConfirmTitle', { name })}</AlertDialogTitle>
            <AlertDialogDescription>{t('deleteDescription')}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor={`p-delete-key-${projectKey}`} className="block font-normal">
              {t.rich('deleteConfirmHint', { key: projectKey, b: (c) => <b className="font-mono font-semibold">{c}</b> })}
            </Label>
            <Input
              id={`p-delete-key-${projectKey}`}
              value={typed}
              autoComplete="off"
              autoFocus
              className="font-mono"
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={busy}>
              {tAll('common.cancel')}
            </AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={!matches || busy}>
              {busy ? t('deleting') : t('deleteConfirmButton')}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}
