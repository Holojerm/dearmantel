import { registerPublicApiRoutes } from '#server/utils/public-routes'

import { registerStoryExtensions } from '../utils/story-extensions'
import { storyStore } from '../utils/story-runtime'

export default defineNitroPlugin(() => {
  registerStoryExtensions(storyStore)
  // The person who is asked has no account. The printed code, or the key of the
  // device they used, is checked by every route under here.
  registerPublicApiRoutes([
    { path: '/api/tell/', match: 'prefix', methods: ['GET', 'POST', 'PUT', 'DELETE'] },
  ])
})
