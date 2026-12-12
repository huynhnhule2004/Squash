import { handler } from '@/lib/api'
import * as posts from '@/lib/services/posts'
import { postInput, postListQuery } from '@/lib/validators/posts'

type P = { key: string }

/** GET danh sách bài tri thức (D50) — ?type=&q= */
export const GET = handler<P>(async ({ user, params, searchParams }) => {
  const q = postListQuery.parse(searchParams)
  return { items: await posts.listPosts(user, params.key, q) }
})

/** POST tạo bài — mọi thành viên. */
export const POST = handler<P>(
  async ({ user, params, json }) => posts.createPost(user, params.key, postInput.parse(await json())),
  {
    status: 201,
  },
)
