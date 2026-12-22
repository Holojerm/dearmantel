// GET /api/print/<family>/gift — everything the gift page needs: who the
// gazette could be given to, whether it is paid for them, the notes this person
// is writing or has sent, and the days as they stand. A note is its giver's
// alone, so only theirs are here; of everyone's address, the state.

import { db } from '@nuxthub/db'

import { addDays } from '#layers/post/shared/utils/calendar'
import { gazetteOffer } from '#layers/room/server/utils/room-gazette-plans'
import {
  gazetteFurtherHousehold,
  gazetteRecipients,
} from '#layers/room/server/utils/room-gazette-post'
import { gazettePeople } from '#layers/room/server/utils/room-post-people'

import type { GiftView } from '../../../../../shared/utils/gift-types'
import {
  lastSafeDay,
  letterDayBounds,
  nextMothersDay,
} from '../../../../../shared/utils/letter-days'
import { giftNotesOf, giftNoteView } from '../../../../utils/gift-notes'
import {
  addressesTypedBy,
  addressStates,
  addressView,
  findAddress,
} from '../../../../utils/print-addresses'
import { printMode, requirePrintRoom } from '../../../../utils/print-runtime'

export default defineEventHandler(async (event): Promise<GiftView> => {
  const { user, family } = await requirePrintRoom(event)
  const config = useRuntimeConfig(event)
  const now = new Date()
  const others = (await gazettePeople(db, family.id, user.id)).filter((one) => one.id !== user.id)
  const ids = others.map((person) => person.id)
  const states = await addressStates(db, ids)
  const typed = await addressesTypedBy(db, user.id, ids)
  const getting = new Set(await gazetteRecipients(db, family.id))
  const mine = new Set(await gazetteRecipients(db, family.id, user.id))
  const { further } = await gazetteFurtherHousehold(db, family.id, user.id)
  const offer = family.closed
    ? null
    : await gazetteOffer({
        secretKey: config.stripe.secretKey,
        apiBase: config.stripe.apiBase,
        prices: config.public,
        further,
      })
  const notes = await giftNotesOf(db, user.id, family.id)
  const own = await findAddress(db, user.id)
  const mothersDay = nextMothersDay(now)
  return {
    family: { id: family.id, name: family.name },
    mode: printMode(),
    plans: offer?.plans ?? [],
    further,
    people: others.map((person) => ({
      ...person,
      addressState: states.get(person.id) ?? null,
      // What they typed is shown while it is theirs to correct (print-addresses.ts).
      typed:
        mine.has(person.id) || (person.postOnly && !getting.has(person.id))
          ? (typed.get(person.id) ?? null)
          : null,
      gazette: mine.has(person.id) ? 'mine' : getting.has(person.id) ? 'theirs' : 'none',
    })),
    notes: Object.fromEntries(
      notes.flatMap((note) =>
        note.recipientId ? [[note.recipientId, giftNoteView(note, now)]] : [],
      ),
    ),
    myAddress: own ? addressView(own) : null,
    myName: user.name ?? '',
    days: {
      ...letterDayBounds(now),
      mothersDay,
      // Nothing is delivered on a Sunday, so it has to come by the Saturday.
      mothersDaySafe: lastSafeDay(addDays(mothersDay, -1)),
    },
  }
})
