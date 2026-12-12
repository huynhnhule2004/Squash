import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { RegisterForm } from '@/components/auth/auth-forms'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { googleEnabled } from '@/lib/auth'
import { passwordAuthEnabled } from '@/lib/services/users'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth')
  return { title: t('registerTitle') }
}

export default async function RegisterPage() {
  if (!passwordAuthEnabled()) notFound() // D23
  const t = await getTranslations('auth')
  return (
    <Card className="border-0 bg-transparent shadow-none ring-0 sm:border sm:bg-card sm:shadow-sm sm:ring-1">
      <CardHeader className="px-0 sm:px-6">
        <CardTitle className="text-2xl font-semibold tracking-tight">{t('registerTitle')}</CardTitle>
        <CardDescription>{t('registerSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="px-0 sm:px-6">
        <RegisterForm googleEnabled={googleEnabled()} />
      </CardContent>
    </Card>
  )
}
