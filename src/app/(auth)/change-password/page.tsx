import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ChangePasswordForm } from '@/components/auth/change-password-form'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { currentUser } from '@/lib/session'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth')
  return { title: t('changePasswordTitle') }
}

// D60: trang đổi mật khẩu — bắt buộc khi super admin vừa đặt lại; không gọi requireUser (tránh vòng lặp redirect).
export default async function ChangePasswordPage() {
  const user = await currentUser()
  if (!user) redirect('/login?callbackUrl=/change-password')
  const t = await getTranslations('auth')
  return (
    <Card className="border-0 bg-transparent shadow-none ring-0 sm:border sm:bg-card sm:shadow-sm sm:ring-1">
      <CardHeader className="px-0 sm:px-6">
        <CardTitle className="text-2xl font-semibold tracking-tight">{t('changePasswordTitle')}</CardTitle>
        <CardDescription>{user.mustChangePassword ? t('changePasswordRequired') : t('changePasswordSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="px-0 sm:px-6">
        <ChangePasswordForm email={user.email} />
      </CardContent>
    </Card>
  )
}
