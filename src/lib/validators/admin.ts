import { z } from './zod-i18n'

export const adminUsersQuery = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(['all', 'active', 'disabled']).default('all'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})
export type AdminUsersQuery = z.infer<typeof adminUsersQuery>

export const adminUserAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('disable') }),
  z.object({ action: z.literal('enable') }),
  z.object({ action: z.literal('resetPassword') }),
])

export const adminProjectsQuery = z.object({
  q: z.string().trim().max(200).optional(),
  noOwner: z.enum(['1']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})
export type AdminProjectsQuery = z.infer<typeof adminProjectsQuery>

export const adminProjectAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('assignOwner'), email: z.string().trim().toLowerCase().email().max(200) }),
  z.object({ action: z.literal('join') }),
])

export const changePasswordInput = z.object({
  current: z.string().min(1).max(200),
  next: z.string().min(8).max(200),
})
