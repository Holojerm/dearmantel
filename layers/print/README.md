# layers/print

A month's gazette on paper, posted to one household (`/room/<family>/post/<issue>`). Read
[AGENTS.md](../../AGENTS.md) › Rules the code must never break first; this file is the detail.
Who pays for a household is the room's ([`layers/room/README.md`](../room/README.md)).

- The `PrintProvider` interface (`layers/print/server/utils/print-provider.ts`) with Lob as its
  one provider (`layers/print/server/utils/lob.ts`).
- Postal addresses, seen only by whoever typed them and deleted ninety days after they were
  last used.
- The paginator the page and the server share (`layers/print/shared/utils/gazette-layout.ts`:
  US Letter, even page counts).
- The proof, a PDF laid out by Cloudflare Browser Rendering's REST endpoint
  (`layers/print/server/utils/pdf-renderer.ts`) and kept a day at most.
- Order records that name an issue and never hold a photo.

This month's gazette, as it stands before the month is over (`readRoomGazetteSoFar`), and last
month's can be posted, nothing older, whoever asks (`gazetteMayBePosted`, checked when the proof
is made and again at the hand-off; owner, 2026-12-05). One copy of an issue per address: a
unique index here and an idempotency key at Lob.

Someone who posts from several rooms does a month for all of them on one page (`/rooms/post`,
`layers/print/app/pages/rooms-post.vue`; `GET /api/print/rooms` names the rooms,
`postableRooms`): a proof for each room, then one step for every room whose proof was opened.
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
