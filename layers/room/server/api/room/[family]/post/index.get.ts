// GET /api/room/<family>/post — the gazette by post, as this member sees it:
// what it costs, the households they pay for, the running households others
// in the family pay for, which they can offer to pay for instead, and everyone
// a household could be started for. A household is a member of the family, or
// someone who only gets post (room-post-people.ts).
// Of every member but themself, a person is shown the name and the state
// their address is in. They see whole their own address, and one they typed for
// a member they pay for, until that member saves one themself.

import { db } from '@nuxthub/db'

import type { GazettePost } from '../../../../../shared/utils/room-gazette-post'
import { requireRoom } from '../../../../utils/room-access'
import {
  gazetteAddressStates,
  gazetteRecipientOf,
  ownGazetteAddress,
  typedGazetteAddresses,
} from '../../../../utils/room-gazette-addresses'
import { gazetteOffer, gazettePriceDetails } from '../../../../utils/room-gazette-plans'
import {
  gazetteFurtherHousehold,
  gazetteHouseholdsPaidBy,
  gazetteRecipients,
} from '../../../../utils/room-gazette-post'
import { gazetteTakeoverView } from '../../../../utils/room-gazette-takeover-view'
import { gazettePeople } from '../../../../utils/room-post-people'

export default defineEventHandler(async (event): Promise<GazettePost> => {
  const { user, family } = await requireRoom(event)
  const config = useRuntimeConfig(event)
  const stripe = { secretKey: config.stripe.secretKey, apiBase: config.stripe.apiBase }
  const offerFor = (further: boolean) =>
    family.closed
      ? Promise.resolve({ plans: [], further: false, furtherPlans: [] })
      : gazetteOffer({ ...stripe, prices: config.public, further })

  const { further, paysAlready } = await gazetteFurtherHousehold(db, family.id, user.id)
  const offer = await offerFor(further)
  const mine = await gazetteHouseholdsPaidBy(db, family.id, user.id)
  const people = await gazettePeople(db, family.id, user.id)
  const names = new Map(people.map((person) => [person.id, person.name]))
  const states = await gazetteAddressStates(db, [...names.keys()])
  const typed = await typedGazetteAddresses(db, { familyId: family.id, userId: user.id })
  const getting = new Set(await gazetteRecipients(db, family.id))
  const { others, waiting } = await gazetteTakeoverView(db, family.id, user.id, {
    now: Date.now(),
    names,
    states,
    offer: offerFor,
    price: async (priceId) => {
      if (!stripe.secretKey) return null
      try {
        const price = await gazettePriceDetails(priceId, stripe)
        return price.unitAmount === null
          ? null
          : { amount: price.unitAmount, currency: price.currency }
      } catch {
        return null
      }
    },
  })
  return {
    family,
    available: offer.plans.length > 0,
    ...offer,
    paysAlready,
    mine: mine.map(({ billingRef: _ref, forUser, ...household }) => ({
      ...household,
      for: gazetteRecipientOf(forUser, names, states),
      // Nothing is said of the address of someone who has left the family.
      typed:
        forUser && names.has(forUser) && household.state !== 'ended'
          ? (typed.get(forUser) ?? null)
          : null,
      takeover: waiting.get(household.id) ?? null,
    })),
    others,
    members: people
      .filter((person) => !person.postOnly && person.id !== user.id)
      .map(({ id, name }) => ({ id, name })),
    recipients: people
      .toSorted((a, b) => Number(b.id === user.id) - Number(a.id === user.id))
      .map(({ id, postOnly }) => ({
        ...gazetteRecipientOf(id, names, states),
        id,
        postOnly,
        gets: getting.has(id),
        you: id === user.id,
      })),
    myAddress: await ownGazetteAddress(db, user.id),
  }
})
