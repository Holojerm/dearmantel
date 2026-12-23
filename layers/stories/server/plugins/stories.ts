import { registerGazetteSheets } from '#layers/print/server/utils/gazette-sheets'
import { registerPublicApiRoutes } from '#server/utils/public-routes'

import { questionSheets } from '../utils/question-sheets'
import { registerStoryExtensions } from '../utils/story-extensions'
import { storyStore } from '../utils/story-runtime'

export default defineNitroPlugin(() => {
  registerStoryExtensions(storyStore)
  registerGazetteSheets(questionSheets(() => new URL(useRuntimeConfig().public.appUrl).host))
  // The person who is asked has no account. The printed code, or the key of the
  // device they used, is checked by every route under here.
  registerPublicApiRoutes([
    { path: '/api/tell/', match: 'prefix', methods: ['GET', 'POST', 'PUT', 'DELETE'] },
  ])
})
