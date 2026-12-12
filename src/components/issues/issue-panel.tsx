'use client'

// Panel chi tiết bên phải (SPEC §4.5): bấm dòng → mở, không rời danh sách. Số bug nằm trên URL (?issue=n).
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useState } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { IssueDetail, type IssueDetailData } from './issue-detail'

type ApiDetail = Omit<IssueDetailData, 'currentUserId'>

export function IssuePanel({
  projectKey,
  number,
  currentUserId,
  onClose,
  onChanged,
}: {
  projectKey: string
  number: number | null
  currentUserId: string
  onClose: () => void
  onChanged: () => void
}) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const [data, setData] = useState<IssueDetailData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!number) return
    try {
      const d = await api<ApiDetail>(`/api/projects/${projectKey}/issues/${number}`)
      setData({ ...d, currentUserId })
      setError(null)
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? t('notFound') : errorMessage(e, tAll))
    }
  }, [number, projectKey, currentUserId, t, tAll])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tải dữ liệu khi đổi bug đang mở
    setData(null)
    setError(null)
    void load()
  }, [load])

  return (
    <Sheet open={!!number} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto p-4 data-[side=right]:w-full data-[side=right]:sm:max-w-[680px] sm:p-5" closeLabel={tAll('common.close')}>
        <SheetTitle className="sr-only">{data?.issue.code ?? t('details')}</SheetTitle>
        <SheetDescription className="sr-only">{data?.issue.title ?? ''}</SheetDescription>
        {error ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{error}</p>
        ) : !data ? (
          <div className="grid gap-3 pt-6">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <div className="pt-6">
            <IssueDetail
              data={data}
              inPanel
              onChanged={() => {
                void load()
                onChanged()
              }}
              onDeleted={() => {
                onClose()
                onChanged()
              }}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
