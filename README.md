# Dear Mantel

Letters for family and friends, slowly. They arrive on a postal rhythm, so people can write
less often without it feeling rude.

- Letters take as long as the post would: two to nine postal days by distance, never on a Sunday.
- The sender sees "In transit, arrives Thursday" and nothing after. No read receipts, no delivery confirmation.
- The only notification says something arrived on your mantel. It never says from whom or how many.
- Letters are end-to-end encrypted. The server knows who writes to whom and when, never what.
- Invite-only, between people who already know each other. No discovery, no streaks, no couriers.

A mantel can be a pair of friends, a whole family (with a family room for photos and check-ins,
which is not encrypted), a child's mantel kept by two guardians until the child takes it over,
or a couple's anniversary letters written by their wedding guests. The one thing for sale is
the family room's monthly gazette, printed and posted to a household.

**Status:** in development, not yet open to sign-ups.

**Licence:** [FSL-1.1-MIT](LICENSE). The source is public so the privacy claims can be checked;
each release becomes MIT after two years. Dear Mantel is a product of Holojerm LLC. See
[NOTICE.md](NOTICE.md). Outside contributions are not accepted.

Built on [nuxt-cf-template](https://github.com/Holojerm/nuxt-cf-template); what this fork
changed in template-owned files, and why, is in
[`docs/template-divergence.md`](docs/template-divergence.md). Agents start at
[`AGENTS.md`](AGENTS.md).

| Layer | Technology |
|---|---|
| Framework | Nuxt 4, NuxtUI v4, Tailwind CSS v4 |
| Backend | Cloudflare Workers (via NuxtHub + Nitro) |
| Database | Cloudflare D1 (SQLite via Drizzle ORM) |
| KV / Cache | Cloudflare KV |
| File Storage | Cloudflare R2: letter photos (encrypted in the browser), room photos, print proofs |
| Auth | nuxt-auth-utils sessions; sign-in is password and passkey (`layers/credentials`) |
| Email | Resend over fetch, through Cloudflare Queues |
| Payments | Stripe Checkout with Stripe Tax, for the gazette by post only (`layers/billing`) |
| Print | Lob, behind the `PrintProvider` interface (`layers/print`) |
| Linting | oxlint + oxfmt |
| Validation | Zod |
| Testing | Vitest + `@cloudflare/vitest-plugin` (real `workerd` runtime, real bindings), Playwright |
| CI/CD | GitHub Actions: `deploy.yml` (PR gate, deploy on `main`), `browser-suites.yml` |

---

## Product decisions

**Single-user by design.** A consumer product: one person, one account. There are no teams,
seats, workspaces, or org switchers. A family is a set of people who each have their own
account.

**English-only, deliberately.** No i18n layer: half-translated UI is worse than honest
English. Revisit when a real market signal exists.

Every other product rule, and the reasoning behind it, is in `AGENTS.md` › Rules the code must
never break and in each layer's `README.md`.

---

## Run locally

```bash
bun install
bun dev            # https://dearmantel.localhost (via portless)
```

NuxtHub applies everything in `server/db/migrations/` to its local database
(`.data/db/sqlite.db`) when the dev server boots, so there is no local migrate step.
`bun db:migrate` targets wrangler's *separate* local sandbox, which the dev server does
not read — see `.claude/docs/gotchas.md`.

> **First-run note:** `bun dev` runs through [portless](https://portless.sh) so several
> projects (and agents) can run side by side without colliding on port 3000. The first run asks
> for `sudo` once to bind port 443 and trust a local CA. Each git worktree gets its own hostname
> (`<worktree-dir>.dearmantel.localhost`), printed on start. macOS / Linux only.

**Signing in during development.** `POST /api/auth/dev` signs in by email with no password; it
is dead code in a production build. `bun seed` ([`scripts/seed.ts`](./scripts/seed.ts)) writes
`demo@example.com` and `admin@example.com` (admin console access); it is idempotent. The city
list is loaded separately with `bun run cities:import`.

**The dev clock.** A bar on every page and `/dev/post` move the postal clock, list the next
deliveries and the notice outbox, and seed three people. None of it is
in a production build (`layers/post/README.md`).

---

## Deploy

Merging to `main` deploys. Workers Builds cannot build in the "Holojerm LLC" Cloudflare account
where this app lives (Cloudflare ties the GitHub app installation to one account), so both
triggers run from GitHub Actions instead.

### Deploy from GitHub Actions

`.github/workflows/deploy.yml` runs on GitHub-hosted runners (the repo is public, so they cost
nothing, and the owner's Mac mini runner never takes a public repo's jobs):

- `gate` runs `bun run ci` on every pull request, merge-queue drafts included. It is a required
  check, with `browser-suites` (`.github/workflows/browser-suites.yml`: axe, CSP and E2E in
  Chromium).
- `deploy` runs on every push to `main`: build (the merge queue already ran `bun run ci` on the
  tree that lands), then `bun run deploy:ci`, which
  holds the deploy while the Worker lacks a secret `fleet.json` names, applies pending D1
  migrations, deploys, and fails the run if `/` or `/api/health` is not serving 90 s later. A
  manual run (Actions › Deploy › Run workflow, on `main`) redeploys without a commit.

It is off unless the repository variable `DEPLOY_FROM_ACTIONS` is `true`. Setting it up: <!-- refs-check-ignore: a GitHub repository variable, read only in deploy.yml -->


1. A Cloudflare API token limited to the account and its zones, with Account › Workers Scripts ›
   Edit, Account › D1 › Edit, Zone › Workers Routes › Edit and Zone › Zone › Read.
2. The GitHub environment `production`, deployable from `main` only, holding that token as
   `CLOUDFLARE_API_TOKEN` (set it with `op read … | gh secret set CLOUDFLARE_API_TOKEN --env production`,
   so the value never appears in a command line).
3. `gh variable set DEPLOY_FROM_ACTIONS --body true`.

### The Cloudflare account

The Worker, D1, KV, R2, the email queues, the Turnstile widget, the dearmantel.com zone
(`4fe31632a903335169fa20c9dff98e60`, Email Routing for support@) and its registration live in
the "Holojerm LLC" account, the `account_id` in `wrangler.toml` (moved from the owner's personal
account on 2026-11-28). The owner's login sees both accounts: `cf` needs `CLOUDFLARE_ACCOUNT_ID`
set to that id, and takes the zone id rather than `-z dearmantel.com`.

### Manual deploys

```bash
bun run deploy     # NOT `bun deploy`, which is reserved by Bun
```

> **A manual deploy does not run migrations.** `wrangler deploy` doesn't apply them to the
> remote D1, and NuxtHub's build-time migration step writes to a local file on the build
> machine. After a manual deploy, run this, or the Worker will query tables that don't exist:
>
> ```bash
> bun run db:migrate:remote
> ```

`GET /api/status` lists every migration production has not applied as `migrations.pending`
(behind `NUXT_FLEET_TOKEN`; see `.claude/docs/fleet.md`).

---

## How the build works

`bun run deploy` does two things:

1. `nuxt build` — produces `.output/` with the Cloudflare Workers preset
   (`nitro.preset = 'cloudflare_module'` in `nuxt.config.ts`; NuxtHub does not detect it).
2. `wrangler --cwd .output deploy` — uploads the built worker.

### `wrangler.toml` is an input, not the deployed config

Nothing deploys `wrangler.toml`. The build generates `.output/server/wrangler.json` and
wrangler deploys **that**. Nitro copies your `wrangler.toml` into it — bindings, `[triggers]`,
`[[queues.*]]`, all of it — and then NuxtHub rewrites the result one last time on Nuxt's
`close` hook: **it deletes the `env` key from the generated config, always.** With
`CLOUDFLARE_ENV=<name>` set it first flattens `env.<name>` into the top level; without it, the
environments are simply dropped. So `wrangler --cwd .output deploy --env preview` **cannot
work**: the environment is chosen when you *build*, not when you deploy.

---

## Preview environment

`[env.preview]` in `wrangler.toml` is a separate Worker, `dearmantel-preview`, with its own D1
(`dearmantel-db-preview`), KV, R2 (`dearmantel-blob-preview`), email queue and rate-limit
namespace, so unreviewed code never touches production data.

```bash
bun run deploy:preview        # CLOUDFLARE_ENV=preview nuxt build && wrangler --cwd .output deploy
wrangler secret put NUXT_APP_SECRET --env preview
wrangler secret put NUXT_SESSION_PASSWORD --env preview
bun run db:migrate:preview    # nothing applies migrations for you
```

Secrets are per environment: the preview Worker starts with none of production's. Leaving
Resend unset there is a reasonable choice; emails become logged no-ops.

**Adding a binding means adding it twice.** `[env.preview]` repeats every binding and every
`var`, because bindings are non-inheritable. `[[env.preview.ratelimits]]` must keep its own
`namespace_id`: the namespace is scoped to the Cloudflare account, so sharing production's would
let a branch under test rate-limit real people out of signing in, and without the block preview
silently inherits production's counter.

---

## Project structure

```
/
├── app/                # Template-owned frontend: layouts, account, admin, legal pages
├── server/             # Template-owned backend: auth guard, email, ops, fleet, cron tasks
│   └── db/             # schema.ts (single source of truth) and drizzle-kit migrations
├── shared/             # Auto-imported in both app/ and server/
├── layers/
│   ├── post/           # The postal calendar, release, notices, dev clock, welcome
│   ├── letters/        # Invites, letters, the mantel, desk, families, news, guest letters
│   ├── keys/           # Account and mantel keys, custody, recovery, handover
│   ├── room/           # The family room and the gazette by post
│   ├── print/          # The gazette on paper (Lob)
│   ├── how/            # The public explainer pages under /how
│   └── credentials/, feedback/, pwa/, billing/   # Vendored from the template (layers.lock.json)
├── test/               # Vitest (workerd, real bindings), a11y/, csp/, e2e/
├── scripts/            # The ci gates, brand generation, seed, deploy helpers
├── docs/               # template-divergence.md, skills-audit.md
├── .claude/docs/       # Per-subsystem detail, loaded on demand by agents
├── .github/            # deploy.yml, browser-suites.yml, Dependabot
├── DESIGN.md           # Visual design system and the product's words — source of truth
├── fleet.json          # How this app describes itself to the portfolio dashboard
├── wrangler.toml
└── AGENTS.md           # Agent guide — the index, kept small
```

Each product layer has a `README.md` with its rules and the files that enforce them.

---

## Testing

```bash
bun run test          # Vitest in workerd (NOT `bun test`, Bun's own runner)
bun run test:a11y     # Playwright: axe (light + dark), the CSP spec, and E2E
bun run ci            # Every gate except the browser suites
```

Unit tests run inside the same `workerd` runtime that Cloudflare runs in production, via
[`@cloudflare/vitest-plugin`](https://developers.cloudflare.com/workers/testing/vitest-integration/).
D1, KV, and R2 bindings are real (in-memory, isolated per test file) and reached through the
`cloudflare:test` import. Each layer keeps its own under `layers/<name>/test/`.

`test/e2e/` and each layer's `layers/<name>/test/e2e/` drive the product's flows in a real
browser against a dev server. Specs sign in through `POST /api/auth/dev` with a fresh user per
run, never the seeded ones, so each proves its flow works from nothing. A layer adds its server
environment and warm-ups in `layers/<name>/test/e2e/e2e.config.ts` (see `test/e2e/layers.ts`).

The browser suites are not in `bun run ci`; `browser-suites.yml` runs them on the merge queue's
drafts. Run `bun run test:a11y` locally before queueing anything that touches pages, headers or
flows.

---

## Subsystems

Each has its full contract in `.claude/docs/` or a layer's `README.md`:

| Subsystem | Where |
| --- | --- |
| Sign-in (password, passkeys, PRF) | [`.claude/docs/credentials.md`](./.claude/docs/credentials.md) |
| Sessions, the public API allowlist, rate limiting, Turnstile | [`.claude/docs/auth.md`](./.claude/docs/auth.md) |
| Email: Resend, the queue, retries, the dead-letter queue | [`.claude/docs/email.md`](./.claude/docs/email.md) |
| Notifications, the service worker, install | [`.claude/docs/pwa.md`](./.claude/docs/pwa.md) |
| `fleet.json`, `/api/status`, `/api/fleet`, the `ops_events` spool | [`.claude/docs/fleet.md`](./.claude/docs/fleet.md) |
| `useSeo()`, sitemap, `llms.txt`, structured data | [`.claude/docs/seo.md`](./.claude/docs/seo.md) |
| The brand mark and generated icons | [`.claude/docs/brand.md`](./.claude/docs/brand.md) |
| Colour, type, space, motion, voice | [`DESIGN.md`](./DESIGN.md) |
| Silent failure modes | [`.claude/docs/gotchas.md`](./.claude/docs/gotchas.md) |
| MCP servers, skills, slash commands, routines | [`.claude/docs/agent-setup.md`](./.claude/docs/agent-setup.md) |

**Cron tasks.** `SCHEDULED_TASKS` at the top of `nuxt.config.ts` maps each cron expression to
its tasks, and `[triggers] crons` in `wrangler.toml` must carry the **same** strings: the lookup
is an exact string comparison, so a mismatch fires on schedule and runs nothing, with no error.
`bun run crons:check` (part of `bun run ci`) fails when they differ. Daily at 04:00 UTC: the
retention sweep (`purge-expired-tokens`, which also prunes the ops spool), the IndexNow ping,
child's mantels whose handover day has come (`mantel-handover`), and the reminder before a
yearly gazette by post renews (`gazette-renewal`). Every 15 minutes: the mail release
(`release-mail`), since each person takes delivery at their own local hour.

**Ops alerting.** The app sends no alerts. Every unhandled 5xx spools an `ops_events` row,
`GET /api/fleet` reports the last 24 hours as `ops.kinds`, and the fleet dashboard is the only
thing that emails.

**Feedback.** `<FeedbackWidget />` takes unsolicited feedback, signed out too, into the
`feedback` table (D1) and a PostHog event that never carries the message. Solicited feedback
uses PostHog Surveys.
