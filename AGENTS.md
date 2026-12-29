# Project Standards & AI Development Guide

This file is the **index**, deliberately kept small: it loads into every session, so anything
not needed on every task lives in a layer's `README.md` or in [`.claude/docs/`](.claude/docs/)
and is read on demand.

---

## What this is

**Dear Mantel** (dearmantel.com): "Letters for family and friends, slowly." Letters that arrive
on a postal rhythm, so people can write less often without it feeling rude. One product with
several kinds of mantel, all sharing invites, the postal calendar, end-to-end encryption,
notices and print:

| Kind | What it is | State |
| --- | --- | --- |
| Pair | Letters between two friends. The free tier | Built |
| Family mantel | Letters to a whole family, plus an optional family room (photos, check-ins, map, e-ink screen) that is **not** encrypted | Built; the e-ink screen is planned |
| Child's mantel | Letters to someone who cannot read yet, sealed until a date, and letters back that a guardian writes as the child; two guardians hold the key until the handover day, when the letters become the child's own | Built |
| Anniversary letters | Wedding guests write to a couple from a QR card; the letters open on the first anniversary | Built |

A fork of `Holojerm/nuxt-cf-template`. Licence is FSL-1.1-MIT (see `NOTICE.md`); do not accept
outside contributions. Read the full plan, with every product decision and the build order,
before any product work. It lives outside the repo:

- `~/code/dearmantel-plan.md` <!-- refs-check-ignore -->

**Brand and naming.**

- "Dear Mantel" is the product: brand, wordmark, app name, page titles, the legal name in terms
  and privacy.
- "mantel", lowercase and possessive, is a person's place for letters: "your mantel", "the
  family mantel", "Leo's mantel opens in 2044".
- Nothing a user sees says "inbox" or "mailbox": pages, emails, errors, alt text. Identifiers in
  code are not user-facing, but new ones say `mantel`.
- The notice reads "Something arrived on your mantel."
- Technical names are `dearmantel`.

**Rules the code must never break.** They are the product, not preferences:

- No delivery confirmation, read receipt, typing indicator or "opened" status reaches anyone
  but the recipient. The sender sees "In transit, arrives Thursday", then only the postmark.
- A recipient sees nothing about a letter before its release.
- The notice says only that mail has arrived: no sender names, no count, no content. Its link
  carries no token and needs a signed-in session.
- Letter text, stationery and photos are end-to-end encrypted. Nothing derived from them goes
  into logs, error reports, analytics, session replay, `ops_events` or the email queue, and
  there is no admin view of letters.
- Sunday is never a postal day. At most one release and one notice per person per local day.
- A letter belongs to its recipient and survives the sender deleting their account.
- Not gamified: no streaks, couriers, tracking maps or nudges to write.

These hold for every kind of mantel. The other kinds add more:

- Family room data is never mixed into letter data. The room has its own layer, tables and
  storage prefix; no room table refers to a letter, and no letter code reads the room. The room
  is not end-to-end encrypted, and every room page and upload step says so in plain words.
  Letters stay encrypted, within a family too.
- A sealed letter's ciphertext, photo and keys are served to no one before its opening date,
  guardians included. Opening is not post: it is no release and raises no notice.
- The private key of a child's or anniversary mantel exists only as copies wrapped to its
  keepers and to its recovery code. The server never holds it, and there is no escrow.
- A child's mantel belongs to the child. No guardian action or account deletion removes its
  letters. Custody changes (adding or removing a guardian, the seal, handover, closing) need
  more than half of the guardians to agree; no guardian can remove another alone.
- A guest writes without an account only by encrypting in the browser to the mantel's public
  key, checked against the fingerprint in the link's fragment. The guest's name is inside the
  ciphertext.
- Letter text leaves the browser unencrypted for one reason: the reader's own print order,
  after a consent step that names the print partner. The server never writes it to storage,
  logs or a queue in readable form: a print file is staged as ciphertext under a one-time key
  the server does not store. Print providers sit behind the `PrintProvider` interface.
  A gift note (`layers/print/README.md` › The gift note) is not a letter and not encrypted, and
  every page that touches it says so.
- A screen or any other integration reads at most one boolean per person ("something on your
  mantel"), never content, senders, counts or which mantel. It is off until that person turns
  it on for themself. It goes up at their release and down at their local midnight, and it
  never reacts to opening: the code behind it does not read `opened_at`.
- News of a child is written only by the mantel's current keepers and read only by people a
  keeper invited, one single-use invitation each. A reader cannot write in it or reply to it.
  Who reads it is served to keepers alone: no route, page, email or export tells one reader
  about another. The child's mantel gets a copy only when the letter's writer says so. It is
  never sealed until a day.
- The family map shows people's cities. It never shows a letter or anything in transit. The
  room sends no check-in reminders and has no way for one member to remind another.

## Where product code goes

Fork-owned layers, never template-owned paths. **Read a layer's `README.md` before touching
it**: each holds that layer's rules, word for word, and the files that enforce them.

| Layer | Holds |
| --- | --- |
| `layers/post` ([README](layers/post/README.md)) | Calendar, transit, the release task, notices, the `Notifier` interface, the dev clock, welcome pages, mail settings, the zip and save-file helpers |
| `layers/letters` ([README](layers/letters/README.md)) | Invites, correspondences, letters, the mantel page, writing desk, stationery, photos, families, letters to kept mantels, news of a child, guest letters, the export |
| `layers/keys` ([README](layers/keys/README.md)) | Account and mantel keys, wrapping, recovery codes, browser crypto, custody, handover, closing and re-keying a kept mantel |
| `layers/room` ([README](layers/room/README.md)) | The family room (album, check-ins, map, gazette and almanac; not encrypted) and the gazette by post, the one thing sold |
| `layers/print` ([README](layers/print/README.md)) | The gazette on paper: `PrintProvider`, Lob, addresses, proofs, orders, gift notes |
| `layers/stories` ([README](layers/stories/README.md)) | What one person told their family: the questions, recordings, words and printed book. Not encrypted |
| `layers/how` ([README](layers/how/README.md)) | The public explainer pages under `/how`: words and drawings only |
| `layers/credentials`, `layers/feedback`, `layers/pwa`, `layers/billing` | Vendored from the template (`bun run layers:pull`), pinned in `layers.lock.json`; `bun run layers:check` fails on a local edit |

**Choke points.** Each rule has one place that enforces it; never route around it:

- Postal time: `postNow()` (`layers/post/server/utils/clock.ts`), never `new Date()`;
  scheduling functions in `layers/post/shared/` take `now` as an argument.
- Unlocking an account key: `layers/keys/app/utils/key-unlock.ts` and its test only.
- Who keeps a mantel: `mantel_keepers` and `mantel_key_wraps` are written only by `custody.ts`,
  `mantels.ts`, `recovery.ts`, `recovery-code.ts`, `rekey.ts` and `handover.ts`.
- Keepers read a mantel's letters only through `kept-mantel.ts`, which holds the delivery and
  seal gates; any new way to read them (export, print) goes through it.
- The sender's side of a letter comes only from `senderView`: never read `deliveries.state`,
  `deliveredAt` or `openedAt` there. Only `listMantel` and `openLetter` read `openedAt`.
- Letter text is parsed with `parseLetterDoc` and drawn by `LetterRichText`: never `v-html`.
- Mail days change only through `changeMailSettings`: never write `mailDays` directly.
- Another layer asks for something at sign-up only through `registerWelcomeField`.
- Nothing is posted to an address without `mayPostTo` (`layers/print/server/utils/print-refusals.ts`).
- News readers are listed only by `listNewsReaders`, keeper-gated.
- Display names go into email to strangers: `displayNameSchema` is never loosened.
- Sign-in is password and passkeys only (`layers/credentials`; `.claude/docs/credentials.md`).

---

## Where things are documented

Read the row that matches what you are about to touch. Do not load them all.

| Doc | Covers | Load it when |
| --- | --- | --- |
| [`.claude/docs/gotchas.md`](.claude/docs/gotchas.md) | Silent failure modes — wrong-file databases, migrations that never run, empty sitemaps, rate limiters that quietly do nothing | Something "works" but produces no output; or you touch D1, migrations, deploy config, cron, `definePageMeta`, or a worktree |
| [`.claude/docs/patterns.md`](.claude/docs/patterns.md) | Worked examples: components, API routes, Drizzle queries, forms, error handling, feedback | Writing a new component, route, form, or query — especially your first change here |
| [`.claude/docs/credentials.md`](.claude/docs/credentials.md) | The vendored credentials layer: password and passkey sign-in, PRF, the unlock hook, the rules its routes keep | Sign-up, sign-in, passwords, passkeys, or how a key is unlocked |
| [`.claude/docs/auth.md`](.claude/docs/auth.md) | Sessions and revocation, the public API allowlist, `rateLimit()`, Turnstile | Sessions, a route that works signed out, rate limiting, or bot protection |
| [`.claude/docs/pwa.md`](.claude/docs/pwa.md) | The vendored pwa layer: the service worker, the offline page, what may be cached, Web Push (`sendPush`, VAPID keys), the install prompt | Anything that sends a notification, or a page that behaves differently once installed |
| [`.claude/docs/email.md`](.claude/docs/email.md) | Resend, the `EMAIL_QUEUE`, retry/dead-letter, notification decisions | Adding or changing any outbound email |
| [`.claude/docs/seo.md`](.claude/docs/seo.md) | `useSeo()`, `publicPage` meta, structured data | Adding or editing a page |
| [`.claude/docs/media.md`](.claude/docs/media.md) | `media.json`, `<MediaImage>` and `<MediaVideo>`, location data in photographs, how MP4s answer range requests | Putting a photograph, drawing, screenshot or video on a page |
| [`.claude/docs/demo.md`](.claude/docs/demo.md) | The vendored demo layer: recording videos and stills of the real product from a spec, `demo publish` | Making or changing a demo video or a product still |
| [`.claude/docs/content.md`](.claude/docs/content.md) | What marketing content to make and in what order, what to refuse, who may publish it | Planning or making a still, clip or post, or running `/content` |
| [`.claude/docs/films.md`](.claude/docs/films.md) | Launch films: motion graphics from the app's real interface, the storyboard, approval | Making a launch film, running `/launch-film`, or touching `layers/demo/scripts/film.ts` |
| [`.claude/docs/brand.md`](.claude/docs/brand.md) | How every icon is generated from one `Logo.vue` | Redesigning the mark or fixing `brand:check` |
| [`.claude/docs/agent-setup.md`](.claude/docs/agent-setup.md) | MCP servers, skills, slash commands, cloud routines | Configuring tooling |
| [`.claude/docs/fleet.md`](.claude/docs/fleet.md) | `fleet.json`, `/api/status`, `/api/fleet`, the `ops_events` spool and fleet alerts | Touching the manifest, the status/fleet endpoints, or ops alerting |
| [`docs/template-divergence.md`](docs/template-divergence.md) | Every template-owned file this fork changed, and why | Changing a template-owned file, or syncing from the template |
| [`DESIGN.md`](DESIGN.md) | The visual design system and the product's words — source of truth | Writing any UI or copy |

**Three gotchas are load-bearing enough to state here**, because each one fails with
no error at all: local D1 lives in two places and only `.data/db/sqlite.db` is real;
**production D1 is migrated only by the deploy command `bun run deploy:ci`** (run by
`deploy.yml` on `main`: migrate, then deploy; a manual `bun run deploy` skips it, so run
`bun run db:migrate:remote` after one); and `bun dev` caches its DB connection, so an external
write needs a restart. The rest are in [`.claude/docs/gotchas.md`](.claude/docs/gotchas.md).

---

## Stack

| Layer        | Technology                 | Notes                                                            |
| ------------ | -------------------------- | ---------------------------------------------------------------- |
| Framework    | **Nuxt 4** + **NuxtUI v4** | Tailwind CSS v4 via NuxtUI                                       |
| Backend      | **Cloudflare Workers**     | Via NuxtHub + Nitro                                              |
| Database     | **Cloudflare D1** (SQLite) | Via Drizzle ORM — `db` + `schema` auto-imported by NuxtHub; never instantiate Drizzle |
| KV Store     | **Cloudflare KV**          | Caching, sessions, config                                        |
| File Storage | **Cloudflare R2**          | `BLOB` binding: letter photos (encrypted in the browser), room photos, print proofs |
| Auth         | **nuxt-auth-utils**        | Sealed cookie sessions; sign-in is password and passkey (`layers/credentials`) |
| CI/CD        | **GitHub Actions**         | `.github/workflows/deploy.yml` on GitHub-hosted runners: `gate` runs `bun run ci` on every PR; on `main`, build, then `bun run deploy:ci`. Browser suites run in `browser-suites.yml` |
| Lint/format  | **oxlint**, **oxfmt**      | `.oxlintrc.json`, `.oxfmtrc.json`                                |
| Validation   | **Zod**                    | All user input + API I/O, client and server (`readValidatedBody`) |

**Cloudflare account.** Everything lives in the "Holojerm LLC" account, the `account_id` in
`wrangler.toml`: `cf` needs `CLOUDFLARE_ACCOUNT_ID` set to it, and takes the zone id
(`4fe31632a903335169fa20c9dff98e60`) rather than `-z dearmantel.com`. Workers Builds cannot
deploy there, hence `deploy.yml` (README › Deploy from GitHub Actions).

---

## Coding, design and product

- TypeScript, strict, no `any`, no `.js` except config. No `console.log` in committed code.
  Nuxt auto-imports Vue primitives and composables: never import them by hand.
- Ask before adding a dependency.
- Worked examples (component, Zod-validated route, Drizzle queries, forms, errors) are in
  [`.claude/docs/patterns.md`](.claude/docs/patterns.md). Copy those shapes.
- Comments that name a symbol, file or column are checked: `bun run mirror:check` resolves every
  backticked reference in code and in the root and `.claude/` docs, so a rename that leaves a
  stale pointer fails the build.
- **[DESIGN.md](DESIGN.md) is the source of truth for UI** — colour, type, space, motion,
  accessibility, voice. Read it before writing any UI. `app/assets/css/main.css` and
  `app/app.config.ts` are compiled from it by `/design-sync`; `bun run design:check` fails the
  build on anything that bypasses the token layer. The dev-only `/design-system` route shows
  every token in both colour modes.
- **Four places, one navigation**: Mantel, Desk, People, Room. The shell is
  `app/layouts/default.vue`; the places and the menu are in
  `layers/post/app/components/House/`. A new page belongs to one of the four or to the menu. It
  never adds a navigation of its own.
- **Who can read this**: every page that shows something a person made carries one `<WhoReads>`
  line. Encrypted and not encrypted are said in words, never by an icon or a colour.
- **Voice**: DESIGN.md › Voice lists the words this product uses and the ones it never does
  ("inbox", "unread", "new", "secure"). No counts, badges or nudges anywhere.
- The logo is drawn once, in `app/components/Brand/Logo.vue`; `bun run brand:generate` cuts
  every icon from it. Never hand-edit generated files in `public/`
  ([`.claude/docs/brand.md`](.claude/docs/brand.md)).
- NuxtUI components first; custom components go in `app/components/<Feature>/` or their layer.
- Errors: `<UAlert>`/`useToast()` on the client, `createError({ statusCode })` on the server,
  never a raw error message. Forms: `<UForm>` with a Zod schema, re-validated on the server.
- The client middleware is **not** a security boundary: every gated route calls
  `requireAccess(event)` (or `requireUserSession`) itself ([`auth.md`](.claude/docs/auth.md)).
- `sendEmail()` never throws and enqueues when `EMAIL_QUEUE` exists
  ([`email.md`](.claude/docs/email.md)). Every page calls `useSeo()` once and declares
  `publicPage` ([`seo.md`](.claude/docs/seo.md)). Every 5xx spools an `ops_events` row; fleet
  alone emails alerts ([`fleet.md`](.claude/docs/fleet.md)).

Branches, PRs and the merge queue follow `~/code/AGENTS.md`. <!-- refs-check-ignore -->
The required checks are `gate` (`deploy.yml`) and `browser-suites`.

---

## Common commands

```bash
bun dev               # Dev server at https://<portless-name>.localhost (per-worktree host, printed on start)
bun run build         # Build for Cloudflare (always `bun run`: bare `bun build`/`bun test`/`bun deploy` are Bun built-ins)
bun run test:a11y     # Playwright browser suites: axe (light + dark), the CSP spec, e2e
bun db:generate       # Drizzle migration after a schema change
bun run layers:pull <name> # Vendor a template layer, recorded in layers.lock.json
bun run deploy:preview # Build with [env.preview] and deploy the dearmantel-preview Worker
bun run media:check   # Fail when public/media and media.json disagree, or a file lacks alt text, a source, or carries GPS data
bun run ci            # Every gate but the browser suites: format, lint, the *:check gates, typecheck, test, build
bun run ci:fast       # While iterating: cheap gates + typecheck + tests touched since origin/main
```

`bun run ci` is the merge gate, and CI runs it on the pushed branch. Do not run it locally:
several agent sessions often share one machine, and a full gate from each overloads it. Push the
draft PR and read the gate's check. It runs every gate even after one fails and prints only the
failures, so fix them all in one push, never around them. While iterating, run only the check
you are fixing (one `vitest` file, `typecheck`, a single `*:check`), or `bun run ci:fast`.
`ci:fast` formats in write mode (commit what it rewrote); in CI the gate runs `format:check`.

---

## Agent tooling

MCP servers, skills, slash commands, and the cloud operations routines are
documented in [`.claude/docs/agent-setup.md`](.claude/docs/agent-setup.md).

**Skills: load the named one (Skill tool) at its moment**, before writing. `DESIGN.md` is the
brief and wins over every design skill, and this file wins over all of them.

| Moment | Load |
| --- | --- |
| Building or changing a page or component | `nuxt-ui`; plus `frontend-design` for a new page or a redesign |
| A form, wizard or other multi-step flow | `state-machine` |
| A view that fetches, submits or saves | `loading-states`, `error-handling-ux`, `feedback-patterns` |
| Interface copy (labels, errors, empty states) | `ux-writing` |
| Landing, pricing or marketing copy | `copywriting` |
| A new public content page, or an SEO fix | `seo-audit` |
| Writing or reviewing `server/` code or `wrangler.toml` | `workers-best-practices` |
| A bug or failing test, before proposing a fix | `systematic-debugging` |
| Before calling UI work done | `design-qa-checklist`, then `web-design-guidelines` on the changed files |
| Proposing or judging a growth bet | `a-b-test-design` (the `growth-review` routine's thresholds win) |
| Writing or fixing a browser test | no skill yet: follow `test/a11y/accessibility.spec.ts` and run `bun run test:a11y` |

Parallel agent worktrees under `.claude/worktrees/<name>` are supported and every gate in
`bun run ci` is scoped to its own checkout; the rules that keep it that way are in
[`.claude/docs/gotchas.md`](.claude/docs/gotchas.md).
