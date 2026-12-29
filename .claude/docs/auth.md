# Auth, sessions, rate limiting, bot protection

Sessions and their revocation, the public API allowlist, the `rateLimit()` contract, and Turnstile. Sign-in itself (password and passkey) is the vendored credentials layer: [credentials.md](credentials.md). Several rules here are load-bearing security invariants: breaking one is a login bypass or an account-enumeration oracle, not a style regression.

> **Load this when:** touching sessions, `server/middleware/auth.ts`, `server/utils/public-routes.ts`, `server/utils/rate-limit.ts` or `server/utils/turnstile.ts`, or adding a route that works signed out.
> Canonical index: [AGENTS.md](../../AGENTS.md).

---

## Sessions

```typescript
// Protect a page client-side (UX only — see the warning below)
definePageMeta({ middleware: 'auth' })

// Access session in a page
const { loggedIn, user } = useUserSession()

// Protect a server route — THIS is the real boundary
const { user } = await requireAccess(event) // 401 when signed out
```

**The client middleware is not a security boundary.** `app/middleware/auth.ts`
runs in the browser and exists so people see a sign-in page instead of an empty one. Every gated
API route must call `requireAccess(event)` (or `requireUserSession`) itself, or the gate is
decorative.

**One way in.** Every sign-in ends in `establishSession()` (`server/utils/auth.ts`), which
provisions the user and issues the sealed cookie. The credentials layer calls it with
`emailVerified: true` only after a mailed token came back (credentials.md › Rules the routes
keep), so an account is always an address its owner proved. There are no provider sign-ins and
no magic link: the `user_identities` and `magic_link_tokens` tables and
`server/utils/oauth-sign-in.ts` are the template's and stay idle, while the template's OAuth
callback helpers, link-intent cookie signing and magic-link minting are deleted
(`docs/template-divergence.md`).

**Sessions are revocable.** A sealed cookie has no server-side record, so
revocation needs both halves: every session carries `issuedAt`, and
`users.sessions_invalid_before` is the watermark that kills everything older.
`server/middleware/auth.ts` checks it on every `/api/*` request that carries a
session — one indexed read, deliberately uncached (`server/utils/session-guard.ts`
explains why a cache would reintroduce the bug). Deletion sets the watermark;
that is what makes "delete my account" end the session on the user's other
devices instead of only the one they clicked from. "Sign out everywhere" on
/account (`POST /api/account/sessions/revoke` → `revokeSessions()`) sets it too,
then re-issues the caller's own cookie from the same clock reading — the
watermark is stored in seconds and the guard is a strict less-than, so the
re-issued session survives and every other device's does not. Anything else
that must invalidate sessions sets the same column — do not add a second
mechanism.
The watermark is the per-user lever; `runtimeConfig.session.maxAge` in
`nuxt.config.ts` (30 days) is the ceiling on every session regardless, so a
leaked cookie cannot outlive it.

**Never put a secret in a URL a browser will keep.** Several flows hand someone a
credential in a link (the credentials layer's sign-up and reset links, an invitation, a guest
write link, the unsubscribe link), and three places will happily record it: Cloudflare Logs
(`event.path` includes the query; use `pathForLog()`), the `Referer` the `/ingest` proxy
forwards to PostHog, and PostHog autocapture, which attaches `location.href` to every event.
Put the token in the **fragment** where possible, send it to the API in a request body, and
scrub the rest through `app/utils/analytics-privacy.ts`. Analytics access is handed out far
more freely than database access, which is exactly why nothing secret may travel there.

## Writes from another origin

`SameSite=Lax` keeps the session cookie off requests from other sites, not from sibling
subdomains, which count as the same site. So `server/middleware/auth.ts` answers **403** to
any write under `/api/` that carries a session and was sent by another origin's page
(`isCrossOriginWrite()`, `server/utils/cross-origin.ts`): `Sec-Fetch-Site` decides, and
`Origin` against the request's host where a browser does not send it. Requests without a
session are untouched, which covers webhooks, a guest's letter and one-click unsubscribe, as
do clients that send neither header (native apps, scripts). An app served on several hosts
must call the API on the host the page came from. Refusals are logged as
`cross_origin_write_refused`.

## Public API surface

`server/middleware/auth.ts` 401s every `/api/*` request without a valid session
except the allowlist in `server/utils/public-routes.ts`. Core ships:

- `/api/health` — liveness, public.
- `/api/auth/*`, `/api/_auth/*` — the credentials layer's sign-up, sign-in and reset, and the
  session endpoint `useUserSession()` reads. No session exists yet on these.
- `/api/status`, `/api/fleet` — for the portfolio dashboard. Both run
  `requireFleetToken()`: **404** when `NUXT_FLEET_TOKEN` is unset, **401** on a
  bad bearer. `/api/status` carries the build sha, migration tags and cron
  schedules — a deployment fingerprint, hence the token.
- `GET /api/fleet/feedback` — the feedback queue for the dashboard, same bearer;
  registered by the feedback layer, so removing the layer removes it.
- `GET /api/ops/events` — the ops spool for the `ops-triage` routine, behind its own bearer
  (`NUXT_OPS_TOKEN`) through the same `requireFleetToken()`: 404 unset, 401 wrong.
- `/api/_nuxt_icon/*` — `@nuxt/icon`'s endpoint, called by the browser for any
  icon the client bundle missed; static icon JSON.
- `GET|POST /api/email/unsubscribe` — reached from a mail footer on a device
  that may not be signed in.
- `POST /api/email/updates`, `POST /api/email/updates/confirm`,
  `GET|POST /api/email/updates/unsubscribe` — the product-updates list for
  visitors with no account; registered by `server/plugins/subscribers.ts`. The
  first is behind Turnstile and two rate limits, the others behind a signed link.

Dear Mantel's layers add theirs: `POST /api/letters/invites/view` (an invitation opened
signed out) and `POST /api/letters/guest/*` (a guest's letter) from
`layers/letters/server/utils/letters-extensions.ts`, `POST /api/webhooks/resend` from
`layers/post/server/plugins/post.ts`, and `GET /api/gazette/prices` (what the gazette by post
costs, for the public `/gazette` page) from `layers/room/server/plugins/room.ts`.

Features add their own from a Nitro plugin; **never edit the middleware**:

```typescript
registerPublicApiRoutes([
  { path: '/api/letters/guest/', match: 'prefix', methods: ['POST'] },
])
registerSessionGatedPrefixes(['/posters/']) // private media served outside /api/
```

`methods` scopes a rule (omit for all methods), `match` is `exact` (default) or
`prefix` (`startsWith`; end a directory prefix with `/` so `/api/join/` does not
admit `/api/joinery`). The feedback layer registers `POST /api/feedback` this way
— signed-out visitors may leave feedback; the handler rate-limits by IP hash — so
removing the layer removes the route. `registerSessionGatedPrefixes` makes the
middleware require a session for a non-`/api/` prefix too.

Everything else is behind the session guard and then its own gate:
`requireAccess()` (signed-in only unless an app registers a stricter gate) or `requireAdmin()`.

## Rate Limiting

`rateLimit(event, { name, limit, windowSeconds })` counts every call in D1 and, for
a call site whose numbers match it, asks Cloudflare's **native Rate Limiting
binding** first. Applied per IP to the whole `/api/auth/` surface in
`server/middleware/auth.ts`, and by the credentials layer per route and per mailbox
(`CREDENTIALS_LIMITS`).

- **The count is exact.** One row per caller, endpoint and window in `rate_limits`,
  moved by a single `INSERT … ON CONFLICT DO UPDATE … RETURNING count`
  (`d1RateLimitStore`). Two requests can never read the same count, and it is one
  count across every Cloudflare location. The key is hashed. Don't replace it with
  read-then-write on any store: 75 simultaneous requests were once counted as 10.
- **A caller is an IPv4 address or an IPv6 /64** (`callerNetwork`), since one IPv6 customer
  holds every address in their /64. Audit rows still hash the whole address.
- **The native binding only refuses.** It is a first check that saves a D1 write on
  a flood down one connection. It must never be the only thing between a caller and
  an endpoint: on production it let through every request that opened its own
  connection. `nativeFor` gives it to a call site **only when both numbers match**
  `NATIVE_LIMITER`; `period` may only be **10 or 60**.
- **A second native budget** (a stricter first check for an expensive create endpoint) is a
  second `[[ratelimits]]` block (own `name`, own `namespace_id`, in `[env.preview]` too) plus
  one line in a Nitro plugin, never an edit to `rate-limit.ts`:
  `registerNativeLimiter({ binding: 'GAME_CREATE_LIMITER', limit: 5, windowSeconds: 60 })`.
  Two bindings with the same budget are refused. A layer's named budgets
  (`const INGEST_LIMITER = { name, limit, windowSeconds }`, passed straight to `rateLimit()`
  like `UNSUBSCRIBE_LIMITER`) belong in a file of the layer's own, not in `rate-limit.ts`.
- **Every call that needs a session is counted per account**: 1,500 in 10 minutes
  (`SIGNED_IN_LIMITER`, `server/utils/signed-in-limit.ts`), so a stolen cookie cannot copy an
  account at full speed from changing addresses. Public routes are not counted. A refusal
  spools a `signed_in_rate_limited` ops event, which fleet turns into a finding.
- **`/ingest/**`** (the PostHog relay) can be rate-limited: off by default, because the count
  costs a D1 write per relayed request. `configureIngestRelay({ rateLimit: true })` turns on
  300 requests per 120s per caller, keyed by a salted hash. An app that needs other
  numbers calls `configureIngestRelay({ limit, windowSeconds })` from a Nitro plugin
  (`server/utils/ingest-relay.ts`); don't edit the route. The relay also forwards an explicit
  header allowlist (`server/utils/ingest-headers.ts`), never `Cookie` or `Authorization`.
- **`cost`** makes one call spend several (a JSON-RPC batch passes its message count), so an
  over-budget batch is refused whole.
- **`exact: false`** is for a high-volume, low-stakes call site, such as a public read path,
  that must not pay a D1 write per request. Where its numbers match a native limiter, that
  limiter decides alone. The limit is then loose: a client opening a connection per request is
  never refused. Never in front of sign-in, a token, or anything that costs money.
- Changing the auth limit means changing `NATIVE_LIMITER` **and** `wrangler.toml`.
  `test/rate-limit.test.ts` fails when they drift.
- It **fails open** (an outage in abuse control must not take sign-in down), logged as
  `rate_limit_unavailable`. A native binding that throws is ignored; the count decides.
- This is abuse control, not metering. Anything you bill on needs a Durable Object.
- Finished windows are removed by the daily purge (`pruneRateLimits`).

## Bot Protection (Turnstile)

`requireTurnstile(event, token)` (`server/utils/turnstile.ts`) — throws 400 with a
`data.code` when a challenge fails. Wired on the endpoints a stranger can reach: the
credentials layer's sign-up, sign-in and reset request, a guest's letter
(`layers/letters/server/utils/guest-post.ts`), `POST /api/email/updates`, and anonymous
`POST /api/feedback`. Signed-in feedback skips it, because `useFeedback().submit()` is also
called programmatically with no widget on screen.

- **Unset `NUXT_TURNSTILE_SECRET_KEY` = skipped**, like Resend. Site key without
  secret key is the one bad state and logs `turnstile_half_configured`.
- Render `<NuxtTurnstile>` behind a `useRuntimeConfig().public.turnstile.siteKey`
  check, never unconditionally — an unconfigured environment must load nothing.
- Unlike the rate limiters it **fails closed**: a bot check that failed open is a
  bypass an attacker can trigger by making `siteverify` slow.
- **In front of a per-mailbox budget it runs first.** A challenge behind that limiter lets an
  unsolved bot burn a victim's budget and lock them out of their own sign-in — the limiter
  becomes the attack.
- `https://challenges.cloudflare.com` is already in `script-src` and `frame-src`.
