# Template divergence

Dear Mantel is a fork of [nuxt-cf-template](https://github.com/Holojerm/nuxt-cf-template). Every template-owned file under `app/`, `server/`, `shared/`, `scripts/` and `.github/workflows/` (fleet's core set, less `server/db/migrations/`, `layers/` and the template's `app-owned.json`) is either byte-identical to the template or listed in `fleet.json` › `template.customized`, with its reason here. Fleet reports anything else as `core_undeclared`, and a missing file nobody declared as `core_missing_undeclared`. An entry ending in `/` declares a whole directory, including template files removed on purpose.

Keep the two in step: a path added to `template.customized` gets a row here in the same commit.

Most rows trace to the teardown: referrals, the MCP worker, the blog and the template's sign-in providers are gone. Sign-in comes from the vendored `credentials` layer (password and passkey) instead. Billing went too, then came back as the vendored `billing` layer to sell one thing, the gazette by post, from the family room (`layers/room/README.md`); an account has no plan, so the template's plan, pricing and cancellation UI stays out.

| Path | Why it differs |
| --- | --- |
| `.github/workflows/browser-suites.yml` | Only the `browser-suites` job: `bun run ci` runs as `gate` in `deploy.yml`, and `forkless` is template-only (see `scripts/check-forkless.ts`). |
| `.github/workflows/deploy.yml` | Runs on GitHub-hosted runners, not the owner's Mac mini: the repo is public, so hosted minutes cost nothing, and the mini never takes a public repo's jobs. |
| `.github/workflows/mcp-publish.yml` | No MCP worker to publish. |
| `app/components/Account/SignInMethods.vue` | No provider sign-in to link: sign-in is the credentials layer's (TEARDOWN › Credentials only). |
| `app/components/Auth/UserMenu.vue` | Dashboard is shown to everyone signed in (no subscription gates it), and there is no Pricing link: the gazette by post is bought from its family room. |
| `app/pages/account.vue` | Dear Mantel's account page: a sign-in section linking to the credentials layer's settings, no plan or cancellation panel (an account has no plan; the gazette by post is managed from its family room), no MCP connect code, and no email preferences (the only optional mail is the welcome email, gone before this page is reachable; Dear Mantel sends no tips or product mail). |
| `app/pages/admin/users/[id].vue` | Support view without the billing section, comps or referral panels: an account has no plan to show or grant. |
| `app/pages/auth/mcp.vue` | No MCP worker. |
| `app/pages/auth/verify.vue` | Sign-in is the credentials layer's (`layers/credentials/app/pages/auth/`); no magic-link verify page. |
| `app/pages/blog/` | No blog: @nuxt/content and the blog were torn down. |
| `app/pages/dashboard.vue` | No subscription gate: the page needs a session only, and its copy says so. |
| `app/pages/glossary/` | The template's sample glossary is removed: its terms are the template's, not Dear Mantel's (TEARDOWN › Glossary). The page-collection engine stays, with an empty list. |
| `app/pages/login.vue` | Sign-in is the credentials layer's `/auth/sign-in`. |
| `app/pages/privacy.vue` | Dear Mantel's privacy policy: encrypted letters, the family room, and Stripe and Lob only for whoever pays for or posts a gazette. |
| `app/pages/terms.vue` | Dear Mantel's terms, with its own content section. The template's Payment and Cancellation sections went with billing and have not come back, so the terms do not yet cover the gazette by post. |
| `app/plugins/attribution.client.ts` | No referral codes, so the first-touch exception for them is gone. Nothing is recorded on `/tell`, where somebody answers a printed question. |
| `app/plugins/posthog.client.ts` | Not started on `/tell`: nothing is measured where somebody records their voice (`layers/stories/README.md`). |
| `app/utils/admin.ts` | No plan badge: an account has no plan. |
| `app/utils/changelog.ts` | Template changelog entries about billing removed. |
| `app/utils/faq.ts` | The billing layer's `/pricing`, which reads it, is removed from this app's routes; the gazette by post is sold from the family room. |
| `scripts/check-forkless.ts` | Template-only gate that proves a teardown works on a temp copy; this fork is that teardown, so its own `bun run ci` is the proof. |
| `scripts/check-mirrors.ts` | No MCP worker, so no mirrored rules and no access-predicate pins (they pin the billing layer against the MCP worker's SQL). The gate stays, empty, for a future second Worker. |
| `scripts/ci.ts` | No `forkless:check` step (see `scripts/check-forkless.ts`). |
| `scripts/lib/mcp-build.ts` | No MCP worker, so no Workers Build for one. |
| `scripts/mcp-build-setup.ts` | No MCP worker, so no Workers Build for one. |
| `server/api/account/delete.post.ts` | Takes `mantelRecoveryProofs`, the proof a kept mantel's only keeper gives that they hold its recovery code, passes it to `deleteAccount`, and rate-limits the route (`layers/keys/README.md` › Custodial mantels). |
| `server/api/account/export.get.ts` | Comment only: no MCP connect-code limiter to name. |
| `server/api/account/identities/` | No provider sign-in to link (TEARDOWN › Credentials only). The `user_identities` table and `user-identities.ts` stay, idle. |
| `server/api/admin/users/[id].get.ts` | No referral columns. |
| `server/api/auth/apple.ts` | Sign-in is the credentials layer's; no Apple sign-in. |
| `server/api/auth/github.get.ts` | Sign-in is the credentials layer's; no GitHub sign-in. |
| `server/api/auth/google.get.ts` | Sign-in is the credentials layer's; no Google sign-in. |
| `server/api/auth/magic-link.post.ts` | Sign-in is the credentials layer's; no magic-link sign-in. |
| `server/api/auth/magic-link/` | Sign-in is the credentials layer's; no magic-link sign-in. |
| `server/api/auth/providers.get.ts` | No provider list: one sign-in method. |
| `server/api/auth/review.post.ts` | No app review sign-in: a reviewer signs up with a password like anyone else. |
| `server/api/blog/` | No blog. |
| `server/api/mcp/` | No MCP worker, so no connect codes. |
| `server/plugins/blog-routes.ts` | No blog. |
| `server/plugins/content-assets.ts` | No @nuxt/content, so no content dump to serve. |
| `server/routes/llms.txt.get.ts` | No blog posts to append. |
| `server/routes/sitemap.xml.get.ts` | No blog posts to list. |
| `server/tasks/lifecycle-email.ts` | Comment only: no billing step (`pass_expiring`) in the lifecycle sequence. |
| `server/tasks/purge-expired-tokens.ts` | Description only: no MCP connect codes or billing event ids to purge. |
| `server/utils/account.ts` | Deletion and export without MCP connect codes or referral codes. |
| `server/utils/audit.ts` | Two more actions, `print.post_refused` and `print.post_allowed`: an admin stopped post to an address, or allowed it again. |
| `server/utils/auth-providers.ts` | No provider list: one sign-in method. |
| `server/utils/auth.ts` | No OAuth callback to finish, so `completeOAuthSignIn` and its redirect helpers (`popRedirectTarget`, `redirectToLoginError`, `REDIRECT_COOKIE`) are deleted; `establishSession` stays for the credentials layer. |
| `server/utils/blog-routes.ts` | No blog. |
| `server/utils/blog.ts` | No blog. |
| `server/utils/email-templates.ts` | The purchase and payment-failed emails speak of the gazette by post, and `gazetteRenewalEmail` is its yearly renewal reminder. No magic-link email, as there is no magic-link sign-in. |
| `server/utils/identity-link.ts` | No provider sign-in to link, so the signed link intent and the callback half are deleted. Only the cookie's name and `hasLinkIntentCookie`/`clearLinkIntentCookie` stay, for sign-out. |
| `server/utils/link-grant.ts` | No provider sign-in to link, so nothing spends a proof for one. `link-proof.ts` stays: the credentials layer registers on it. |
| `server/utils/magic-link.ts` | Removed: sign-in is the credentials layer's, and no route mints a link. The `magic_link_tokens` table stays until a migration drops it from the D1 norandel shares. |
| `server/utils/mcp-connect.ts` | No MCP worker, so no connect codes. |
| `server/utils/oauth-callback.ts` | No OAuth provider routes to finish (TEARDOWN › Credentials only). |
| `server/utils/public-routes.ts` | Comment only: no blog routes to register. |
| `server/utils/purge.ts` | One single-use credential table to sweep (magic links, which nothing mints now); no MCP connect codes. |
| `server/utils/review-login.ts` | No app review sign-in (see `server/api/auth/review.post.ts`). |
| `shared/page-collections/` | The template's sample glossary is removed (see `app/pages/glossary/`). |
| `shared/utils/analytics-events.ts` | No subscription or referral events. |
| `shared/utils/attribution.ts` | No referral code in the attribution cookie. |
| `shared/utils/blog.ts` | No blog. |
| `shared/utils/fleet-manifest.ts` | Comment only: no MCP worker. |
| `shared/utils/notifications.ts` | No `referral` notification type. |
| `shared/utils/onboarding-steps.ts` | No "Pick a plan" step: an account has no plan. |
| `shared/utils/referral-code.ts` | No referrals. |
