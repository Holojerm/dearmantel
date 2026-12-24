// The emails that say a stored copy of a key was replaced: an account's own, to
// its owner, and a mantel's recovery copy, to every keeper. The server cannot
// tell a good copy from a bad one, so the people it matters to are told while
// a device that still holds the key can put it right. The copy is already
// stored by then: nothing here throws.

import { eq } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { mailableMantelName } from '#layers/letters/shared/utils/invites'
import { sendEmail } from '#server/utils/email'
import { composeEmail, emailBranding } from '#server/utils/email-templates'
import { logEvent } from '#server/utils/log'

import type { WrapKind } from '../../shared/utils/key-format'
import { addressesOf } from './handover-mail'
import type { KeysDb } from './keys'
import { keepersOf } from './mantels'

const SECRET: Record<WrapKind, string> = {
  password: 'password',
  recovery: 'recovery code',
  passkey: 'passkey',
}

async function quietly(kind: string, mail: () => Promise<void>): Promise<void> {
  try {
    await mail()
  } catch (error) {
    logEvent('error', 'key_copy_mail_failed', { kind, error: String(error) })
  }
}

/** To the account's owner, when the wrap under one of their secrets was replaced. */
export function mailWrapReplaced(db: KeysDb, userId: string, kind: WrapKind): Promise<void> {
  return quietly(kind, async () => {
    const brand = emailBranding()
    const secret = SECRET[kind]
    for (const to of await addressesOf(db, [userId])) {
      await sendEmail({
        to,
        ...composeEmail('key-copy-replaced', `Your ${secret} was changed`, brand, {
          secret,
          url: `${brand.appUrl}/settings/security`,
        }),
      })
    }
  })
}

/** To every keeper, whoever replaced it, when a mantel has another recovery code. */
export function mailMantelCodeReplaced(db: KeysDb, mantelId: string): Promise<void> {
  return quietly('mantel', async () => {
    const [mantel] = await db
      .select({ name: tables.mantels.name })
      .from(tables.mantels)
      .where(eq(tables.mantels.id, mantelId))
      .limit(1)
    if (!mantel) return
    const brand = emailBranding()
    const mantelName = mailableMantelName(mantel.name)
    const keepers = (await keepersOf(db, mantelId)).map((keeper) => keeper.userId)
    for (const to of await addressesOf(db, keepers)) {
      await sendEmail({
        to,
        ...composeEmail(
          'mantel-code-replaced',
          `The recovery code for ${mantelName} was replaced`,
          brand,
          { mantelName, url: `${brand.appUrl}/mantels/${mantelId}` },
        ),
      })
    }
  })
}
