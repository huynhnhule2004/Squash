import { redirect } from 'next/navigation'
import { signOut } from '@/lib/auth'
import { currentUser } from '@/lib/session'

// JWT còn hạn nhưng User không còn / sessionVersion đã đổi (D32) → xoá cookie session rồi về /login.
// Chỉ đăng xuất khi session thật sự không hợp lệ (tránh link GET bên ngoài đăng xuất người dùng hợp lệ).
export async function GET() {
  if (await currentUser()) redirect('/')
  await signOut({ redirectTo: '/login' })
}
