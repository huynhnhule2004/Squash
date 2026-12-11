import { notFound } from 'next/navigation'
import { loadProjectContext } from '@/lib/services/project-context'

// Trang cài đặt chỉ Owner (Template / Trạng thái / Chung): kiểm tra quyền ở layout — nằm NGOÀI Suspense của
// loading.tsx cùng nhóm — để Member nhận HTTP 404 thật, không phải trang 404 trả mã 200 sau khi đã stream (D40).
export default async function OwnerSettingsLayout({ children, params }: LayoutProps<'/p/[key]/settings'>) {
  const { key } = await params
  const ctx = await loadProjectContext(key)
  if (!ctx.isOwner) notFound()
  return children
}
