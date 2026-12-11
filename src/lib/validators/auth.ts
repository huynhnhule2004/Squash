import { z } from './zod-i18n'

// D15: email luôn trim + lowercase.
export const emailSchema = z.string().trim().min(1).max(254).pipe(z.email()).transform((e) => e.toLowerCase())

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
})

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  password: z.string().min(8).max(200),
})

export type LoginInput = z.infer<typeof loginSchema>
export type RegisterInput = z.infer<typeof registerSchema>
