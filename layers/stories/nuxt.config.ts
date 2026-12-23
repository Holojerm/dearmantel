// Stories: what someone in the family told the others, in their own voice or
// hand, and a printed book of it. A part of the family room, so it is not
// encrypted, and every page that shows it says so. Nothing here reads a letter.

import { securityHeaders } from '../../shared/security-headers'

// The rest of the site may never ask for a microphone. These pages may, and a
// link to them has to load the page afresh (`external`): a browser keeps the
// answer of the page the visit started on.
const recorder = {
  headers: {
    'Permissions-Policy': securityHeaders(false)['Permissions-Policy'].replace(
      'microphone=()',
      'microphone=(self)',
    ),
  },
}

export default defineNuxtConfig({
  $meta: { name: 'stories' },
  runtimeConfig: {
    stories: {
      /** NUXT_STORIES_OPEN: answer at all (server/utils/story-access.ts). */
      open: false,
      /** NUXT_STORIES_TRANSCRIBE: let a machine at Cloudflare write recordings down. Off. */
      transcribe: false,
      /** NUXT_STORIES_TRANSCRIBE_TOKEN: a Cloudflare token that may run Workers AI. */
      transcribeToken: '',
    },
  },
  routeRules: {
    // The page anyone with a printed code can open, and /tell/<family>/<book>,
    // where a member of the family records them.
    '/tell/**': recorder,
  },
})
