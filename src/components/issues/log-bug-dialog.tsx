'use client'

// SPEC §5: "/p/[key]/new — form từ template (cũng mở được dạng modal từ danh sách)".
// Tải dữ liệu form khi mở; tạo xong → đóng modal, mở panel chi tiết của bug mới, làm mới bảng.
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { PlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api, errorMessage } from '@/lib/client/api'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { IssueForm } from './issue-form'

type Template = { fields: FieldLike[]; statuses: StatusLike[]; github?: { connected: boolean; repo: string | null } }

export function LogBugDialog({
  projectKey,
  members,
  currentUserId,
  onCreated,
}: {
  projectKey: string
  members: MemberLike[]
  currentUserId: string
  onCreated: (number: number) => void
}) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [tpl, setTpl] = useState<Template | null>(null)

  async function load() {
    try {
      const r = await api<Template>(`/api/projects/${projectKey}/template`)
      setTpl(r)
    } catch (e) {
      toast.error(errorMessage(e, tAll))
      setOpen(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) {
          setTpl(null)
          void load()
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <PlusIcon /> {t('logBug')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[760px]" closeLabel={tAll('common.close')}>
        <DialogHeader>
          <DialogTitle>{t('newTitle')}</DialogTitle>
          <DialogDescription>{t('newSubtitle')}</DialogDescription>
        </DialogHeader>
        {!tpl ? (
          <div className="grid gap-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : (
          <IssueForm
            projectKey={projectKey}
            fields={tpl.fields.filter((f) => !f.archivedAt)}
            statuses={tpl.statuses}
            github={tpl.github}
            members={members}
            currentUserId={currentUserId}
            modal
            onCancel={() => setOpen(false)}
            onCreated={(code, number) => {
              toast.success(t('created', { code }))
              setOpen(false)
              router.refresh()
              onCreated(number)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
