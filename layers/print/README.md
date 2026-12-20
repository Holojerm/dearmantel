# layers/print

A month's gazette on paper, posted to a member of the family (`/room/<family>/post/<issue>`). Read
[AGENTS.md](../../AGENTS.md) › Rules the code must never break first; this file is the detail.
Who pays for a household is the room's ([`layers/room/README.md`](../room/README.md)).

- The `PrintProvider` interface (`layers/print/server/utils/print-provider.ts`) with Lob as its
  one provider (`layers/print/server/utils/lob.ts`).
- Each person's one postal address (`print-addresses.ts`), shared across their families: where
  a gazette paid for them goes, and the return address on one they post. The person types it,
  or a family member about to pay for them does while they have none (`saveAddressFor`; a
  partial unique index decides a race). "The payer should be able to set the address until the
  member saves their own" (owner, 2026-12-19): `typed_by` names who typed it until then, and
  whoever pays for that member may replace it, seeing it whole only if they typed it
  (`typedAddresses`). Someone who posts without paying may add one from the posting page's
  "Who it goes to" (`PrintTypeAddresses`), and sees and corrects the ones they typed on the same
  terms (`addressesTypedBy`). Once the member saves one, only they see it whole or change it. Everyone else is told the state (`gazetteAddressNote`), and Lob gets it to post. It is
  deleted ninety days after it was last saved or posted with, unless a gazette is paid for
  them (`gazetteRecipientsKept`): the one retention rule for addresses. The room reads states,
  a person's own address and a payer's typed ones through `registerGazetteAddressBook`, which this layer fills.
- The paginator the page and the server share (`layers/print/shared/utils/gazette-layout.ts`:
  US Letter, even page counts).
- The proof, a PDF laid out by Cloudflare Browser Rendering's REST endpoint
  (`layers/print/server/utils/pdf-renderer.ts`) and kept a day at most.
- Order records that name an issue and never hold a photo.

This month's gazette, as it stands before the month is over (`readRoomGazetteSoFar`), and last
month's can be posted, nothing older, whoever asks (`gazetteMayBePosted`, checked when the proof
is made and again at the hand-off; owner, 2026-12-05). It is posted to a member
(`print-recipients.ts`: those with a running household, or anyone in the family for admins and
the allow-list), at their address as it is at the hand-off, so a changed address is used for
the next gazette. One copy of an issue per address and per member: a unique index here and an
idempotency key at Lob.

Posting is ticking households, never typing an address (owner, 2026-12-19): everyone the issue
can still go to starts ticked, as far as the family's allowance goes, and someone with no
address on file, or whom the issue has gone to (`recipientsPosted`, whoever posted it), cannot
be. Each household ticked is its own copy, with its own words, proof and order row; a copy is
posted only once its proof was opened, one confirmation posts them all, and one that fails
says so and holds up no other.

Someone who posts from several rooms does a month for all of them on one page (`/rooms/post`,
`layers/print/app/pages/rooms-post.vue`; `GET /api/print/rooms` names the rooms,
`postableRooms`): a proof of each copy, then one step for every copy whose proof was opened.
It is no second way to post: both pages run on `usePrintRoom`
(`layers/print/app/composables/usePrintRoom.ts`), which calls each room's own routes, so a rule
changed there changes both.

`gazetteHouseholdsAllowed` (`layers/print/server/utils/print-entitlement.ts`) says how many
households a family may post one issue to, zero meaning not at all: the households the family
pays for (`familyGazetteHouseholds` in the room), or a fixed number for admins and an
allow-list. The return address is the sender's own, never a company's.

Secrets: `NUXT_PRINT_LOB_KEY` (a `test_` key prints nothing; the owner sets the live one),
`NUXT_PRINT_RENDER_TOKEN`, `NUXT_PRINT_ALLOW_EMAILS`.

Reads the room through `readRoomIssue` and `requireRoom`, and never imports from
`layers/letters`. Letters in print and books are still planned, with the consent step they need.
