# layers/post

Calendar, transit, the release task, notices, the `Notifier` interface, the dev clock, the
welcome pages and mail settings. Read [AGENTS.md](../../AGENTS.md) › Rules the code must never
break first; this file is the detail.

Also the two browser helpers every layer may use to hand a person a file made on their device:
`layers/post/app/utils/zip.ts` and `layers/post/app/utils/save-file.ts`.

And the UI pieces every layer shares, so a page says things the same way as the next:

- `useInlineAction` (`layers/post/app/composables/useInlineAction.ts`) runs an action and
  keeps its busy flag and failure; `<FailureAlert>` shows that failure. Pages that toast
  instead use the template's `useAsyncAction`. `apiErrorReason` reads the `reason` a route
  refused with.
- `useCitySearch` and `<CityPicker>`: finding a city in the list as someone types.
- `layers/post/app/utils/dates.ts`: `longDay` and `yearDay` for calendar days, `stampDay`
  and `stampYearDay` for timestamps.
- `MAIL_WEEKDAYS`, `DELIVERY_HOURS` and `mailRhythm` in
  `layers/post/shared/utils/mail-days.ts`, for any page that sets or shows mail days.

## The clock

Scheduling functions are pure, live in `layers/post/shared/`, and take `now` as an argument;
nothing in scheduling reads the system clock. Keep modules near 150–200 lines.

Server code that needs the current time for a postal decision calls `postNow()`
(`layers/post/server/utils/clock.ts`), never `new Date()`, so the dev clock can move it. The
dev clock is local only: a bar on every page and `/dev/post` (people, next deliveries, the
notice outbox, a button that seeds three people). Its routes end in `.dev.ts` and its page is
added in `$development`, so a production build contains none of it. Keep it that way.

## Welcome

A new account goes: recovery code (`/welcome/recovery-code`), then one page for a name and a
city (`/welcome`); mail days and the delivery hour start as every weekday at ten and sit behind
"Change". The post owns that page and knows nothing of names: another layer adds what it needs
asked there with `registerWelcomeField` (`layers/post/app/utils/welcome-fields.ts`), as the
letters layer does for the name. The layout shows "Step n of 4" over the four sign-up pages
(`LettersSignUpSteps`). Those guards cover the landing page and letter pages only; account and
security pages must stay reachable without them. Guards that decide in the browser redirect
after hydration, never during it. The city list is GeoNames data loaded by
`bun run cities:import` (add `--remote` for production); it is not a migration.

## Notices

Notices: the release queues one `notices` row per person per mail day, and `dispatchNotices`
sends them through a `Notifier` (`layers/post/server/notify/`; email is the only one). The notice
email ("Something arrived on your mantel") takes no data but the brand, so it cannot name a
sender or count letters. The same notice also goes as a notification to the devices a person
turned them on in (`pushNotice`, through the vendored `layers/pwa`): once per notice, beside the
email and never instead of it, with the same fixed wording. It is the only push in the product,
and the switch for it is on Your post (`/settings/post`). A send is at
most once; a failed one is retried on later runs, never repeated as a reminder. Resend reports
bounces to `POST /api/webhooks/resend` (404 until `NUXT_POST_RESEND_WEBHOOK_SECRET` is set): a
hard bounce of a notice returns that day's unopened letters to their senders.

## Settings and leaving

Settings and leaving: `/settings/post` changes mail days and the hour from tomorrow
(`changeMailSettings` writes a pending change; never write `mailDays` directly) and the city at
once. Closing a correspondence (`closeCorrespondence`) returns letters in transit to whoever
closed it; that person's own posted letters still arrive. Account deletion follows the paper
rule through the letters and post contributors: received letters, drafts, keys and settings
go; sent letters stay with their recipients with `authorId` null. The privacy page's letters
section is `LettersPrivacy`; keep it true when the encryption or what the server stores changes.
