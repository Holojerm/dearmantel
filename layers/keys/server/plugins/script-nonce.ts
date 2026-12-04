// Every rendered page gets its own script nonce and a policy naming it, in
// place of 'unsafe-inline' (server/utils/script-nonce.ts says why).
//
// The header is set on the finished Response, not from `render:html`: Nitro 3
// applies the `/**` route-rule headers after the page renders, so a header set
// during render is overwritten by the un-nonced policy and the page falls back
// to 'unsafe-inline'.

import { contentSecurityPolicy } from '~~/shared/security-headers'

import { newNonce, nonceFrameworkScripts, noncedPolicy } from '../utils/script-nonce'

const NONCE_KEY = 'scriptNonce'

export default defineNitroPlugin((nitroApp) => {
  const policy = contentSecurityPolicy(import.meta.dev)
  nitroApp.hooks.hook('render:html', (html, { event }) => {
    const nonce = newNonce()
    nonceFrameworkScripts(html, nonce)
    event.context[NONCE_KEY] = nonce
  })
  nitroApp.hooks.hook('response', (res, event) => {
    // `response` hands over an HTTPEvent, whose context TypeScript sees as unknown.
    const context = 'context' in event ? (event.context as Record<string, unknown>) : undefined
    const nonce = context?.[NONCE_KEY]
    if (typeof nonce === 'string')
      res.headers.set('Content-Security-Policy', noncedPolicy(policy, nonce))
  })
})
