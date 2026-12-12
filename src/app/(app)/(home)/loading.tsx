import { Skeleton } from '@/components/ui/skeleton'

export default function Loading() {
  return (
    <div className="mx-auto grid w-full max-w-[1400px] gap-5" aria-busy>
      <div className="grid gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="overflow-hidden rounded-lg border bg-card">
          <Skeleton className="h-8 rounded-none" />
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex h-14 items-center gap-3 border-t px-3">
              <Skeleton className="size-8 rounded-md" />
              <Skeleton className="h-3 w-48" />
              <Skeleton className="ml-auto h-3 w-12" />
            </div>
          ))}
        </div>
        <Skeleton className="hidden h-64 xl:block" />
      </div>
    </div>
  )
}
