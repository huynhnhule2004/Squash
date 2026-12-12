import { Skeleton } from '@/components/ui/skeleton'

// D56: khung tải giống bố cục thật — tiêu đề, hàng lọc, bảng 14 dòng
export default function Loading() {
  return (
    <div className="mx-auto grid w-full max-w-[1600px] gap-3" aria-busy>
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-8 w-28" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="hidden h-8 w-48 sm:block" />
      </div>
      <div className="overflow-hidden rounded-lg border bg-card">
        <Skeleton className="h-8 rounded-none" />
        {Array.from({ length: 14 }, (_, i) => (
          <div key={i} className="flex h-[34px] items-center gap-4 border-t px-3">
            <Skeleton className="size-4" />
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-3 flex-1" style={{ maxWidth: `${50 + ((i * 37) % 40)}%` }} />
            <Skeleton className="hidden h-4 w-16 rounded-full md:block" />
            <Skeleton className="hidden h-3 w-24 md:block" />
          </div>
        ))}
      </div>
    </div>
  )
}
