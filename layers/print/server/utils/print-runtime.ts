// Print's ties to the running app: storage, the printer and the renderer as
// configured, and the check every print route starts with. Kept out of the
// rule files so those can be tested with stand-ins.

import { blob } from '@nuxthub/blob'
import { db } from '@nuxthub/db'
import type { H3Event } from 'nitro/h3'

import { requireRoom } from '#layers/room/server/utils/room-access'

import type { PrintMode } from '../../shared/utils/print-types'
import type { PrintStore } from './gazette-proof'
import { lobProvider } from './lob'
import { renderPdf, toBase64 } from './pdf-renderer'
import {
  PRINT_HOUSEHOLDS_OPEN,
  familyLimit,
  parseAllowList,
  postsWithoutPaying,
} from './print-entitlement'
import { PRINT_FONT_FILES } from './print-faces'
import type { PrintProvider } from './print-provider'

export const printStore: PrintStore = {
  async get(key) {
    const found = await blob.get(key)
    return found ? new Uint8Array(await found.arrayBuffer()) : null
  },
  async put(key, bytes, contentType) {
    await blob.put(key, bytes, { contentType })
  },
  async remove(keys) {
    if (keys.length) await blob.del(keys)
  },
}

export function printProvider(): PrintProvider | null {
  const key = useRuntimeConfig().print.lobKey
  return key ? lobProvider(key) : null
}

export const printMode = (): PrintMode => printProvider()?.mode ?? 'off'

export function renderPrintPdf(html: string): Promise<Uint8Array> {
  const { renderAccount, renderToken } = useRuntimeConfig().print
  return renderPdf(html, { account: renderAccount, token: renderToken })
}

let fonts: Record<string, string> | null = null
export async function printFonts(): Promise<Record<string, string>> {
  if (fonts) return fonts
  const storage = useStorage('assets:print-fonts')
  const loaded: Record<string, string> = {}
  for (const file of PRINT_FONT_FILES) {
    const bytes = await storage.getItemRaw<Uint8Array | ArrayBuffer>(file)
    if (!bytes) throw new Error(`print font missing: ${file}`)
    loaded[file] = toBase64(new Uint8Array(bytes))
  }
  fonts = loaded
  return loaded
}

/**
 * A signed-in member of the family in the address, how many households they
 * may post an issue to, and whether they may post without a subscription. With
 * no issue, only what is paid for now counts.
 */
export async function requirePrintRoom(event: H3Event, issueId?: string) {
  const { user, family } = await requireRoom(event)
  const open = await postsWithoutPaying(
    db,
    user,
    parseAllowList(useRuntimeConfig().print.allowEmails),
  )
  const limit = open ? PRINT_HOUSEHOLDS_OPEN : await familyLimit(db, family.id, issueId)
  return { user, family, limit, open }
}

/** The printer, which checks every address before it is kept. */
export function requirePrinter(): PrintProvider {
  const provider = printProvider()
  if (!provider) {
    throw createError({ statusCode: 503, message: 'The printer is not set up yet.' })
  }
  return provider
}

/** The same, refusing anyone who may not post, and any step with no printer set up. */
export async function requirePoster(event: H3Event, issueId: string) {
  const { user, family, limit, open } = await requirePrintRoom(event, issueId)
  if (limit === 0) {
    throw createError({ statusCode: 403, message: 'Posting a gazette is not open to you yet.' })
  }
  return { user, family, provider: requirePrinter(), limit, open }
}
