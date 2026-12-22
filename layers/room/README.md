# layers/room

The family room, and the gazette by post: the one thing this app sells. Read
[AGENTS.md](../../AGENTS.md) › Rules the code must never break first; this file is the detail.

## The room

The family room: a family's photo album, and where each person says they are, with a map drawn
on the server (`layers/room/server/utils/room-map.ts`), a copy of the room a member builds in
their browser (`/room/<family>/keep`), and the gazette and almanac
(`layers/room/server/utils/room-issues.ts`): each finished month and year laid out to read,
built when it is read and never stored, so a deleted photo or a check-in taken back is in no
issue. Not end-to-end encrypted, and every room page says so. Never imports from or joins to
`layers/letters`: who is in a family reaches it through
`layers/room/server/utils/room-families.ts`, which the letters plugin registers with. Every row
and file carries a family id, and every route starts with `requireRoom`.

`roomPhotoCapLifted(db, familyId)` is the entitlement the room reads (the photo cap itself is
not built).

## The gazette by post

Also the one thing this app sells, the gazette by post (`/room/<family>/gazette/post`,
`room-gazette-post.ts`): a printed gazette posted to a member of the family each month,
through ordinary Stripe Checkout with Stripe Tax (the vendored `layers/billing`,
`billing.managedPayments: false`). A household is a member at their own saved address in
`layers/print`, or someone with no account whom a member added by name (`room-post-people.ts`,
`room_post_people`): they get post and are in nothing else of the family's, are never listed as
a member, and go after `POST_PERSON_UNPAID_DAYS` when nobody has paid. `gazettePeople` and
`gazetteNames` read both kinds; anything about being in the family reads members only. Checkout asks for no shipping address,
so the payer is never shown the member's there, and Stripe Tax works from the payer's billing
address. One person pays for a household and a member never pays; one household per member per
family. `room_gazette_households` holds who pays, for which family and for whom (`for_user`),
keyed on the Stripe subscription, and no address (its old address columns are blank until
norandel runs this code, then dropped); whether it is running is read from billing's
`entitlements` row, never copied. Renewal starts on and one tick box turns it off before paying (the owner's exception
for the gazette, 2026-12-05); the page and Stripe's checkout both say what renews and when, and
cancelling is one button with no questions. A household is deleted 45 days after the
subscription ends and at once when the payer deletes their account; when the member it is for
deletes theirs it stays, naming nobody, for the payer to cancel. Nothing is for sale until `wrangler.toml` has price ids. Printing and posting an issue is
`layers/print`'s ([`layers/print/README.md`](../print/README.md)).

Two prices a plan (`room-gazette-plans.ts`): billed by who pays (`gazetteFurtherHousehold`): a
household started while its payer already pays for a running household in any family, or while
another household of the family has a running subscription, whoever pays, is charged the lower
`NUXT_PUBLIC_STRIPE_PRICE_{MONTHLY,YEARLY}_FURTHER` price, chosen by the server when the
checkout starts and kept for as long as that subscription runs; the row keeps the plan and the
price it was sold at.

Someone else in the family can take over paying (`room-gazette-takeover.ts`,
`room-gazette-handover.ts`; owner, 2026-12-05): a member presses "Pay for this myself", or the
payer asks one to by email. Nobody is refunded and nobody pays twice: the new payer's checkout
takes the card and first charges at the moment the old paid time ends (billing's `trialEnd`,
which Stripe refuses under 48 hours ahead, so it is offered only with
`GAZETTE_TAKEOVER_LEAD_DAYS` left), and the old subscription is set to end then. Until that
moment the household's row names the old payer, so it is counted and posted once;
`settleGazetteTakeovers`, run after every subscription event, then moves `paid_by` and
`billing_ref` and keeps the row, the member it is for and its id. Either of the two can call it off in
one step before the day, and the other is emailed. Of a household someone else pays for, a
member sees who it is posted to, the state their address is in and who pays, never the
address. A payer, or someone who posts without paying, sees and corrects one they typed until
the member saves their own
([`layers/print/README.md`](../print/README.md)).

The payer of a yearly household is emailed once, 18 days before it renews (`gazette-renewal`,
the daily task `layers/room/server/tasks/gazette-renewal.ts`): the day, the amount, and that
cancelling is one button. Stripe's own renewal email stays off: it is one setting for every app
on the account.
