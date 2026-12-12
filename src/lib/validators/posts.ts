import { z } from './zod-i18n'

export const POST_TYPES = ['ANNOUNCEMENT', 'DECISION', 'QA'] as const
export type PostTypeValue = (typeof POST_TYPES)[number]

export const postInput = z.object({
  type: z.enum(POST_TYPES),
  title: z.string().trim().min(1).max(200),
  body: z.string().max(20000).default(''),
  images: z.array(z.string().min(1).max(64)).max(20).default([]),
})
export type PostInput = z.infer<typeof postInput>

export const postListQuery = z.object({
  type: z.enum(POST_TYPES).optional(),
  q: z.string().max(200).optional(),
})

export const pinInput = z.object({ pinned: z.boolean() })

export const postCommentInput = z.object({ body: z.string().trim().min(1).max(10000) })

export const postIdSchema = z.string().min(1).max(64)
