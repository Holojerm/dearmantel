# layers/letters

Invites, correspondences, letters, the mantel page, writing desk, stationery, seals, families,
news of a child and guest letters. Read [AGENTS.md](../../AGENTS.md) › Rules the code must
never break first; this file is the detail. Keys and custody are in
[`layers/keys/README.md`](../keys/README.md); mail settings and account deletion in
[`layers/post/README.md`](../post/README.md).

## Invitations

Invitations (`layers/letters`): `/people` invites by email and lists correspondents; the link
lands on `/invite/<token>`. The email has fixed wording, names the sender and carries no letter
or note. Only a hash of the token is stored, the address is deleted on acceptance or expiry
(30 days), and the token travels to the API in a request body, never a URL. Whoever holds the
link may accept it once; accepting needs a chosen display name (`people` table) and a city.
Display names go into email to strangers, so `displayNameSchema` refuses anything that reads
as a link or an address: do not loosen it. Sign-up ends on `/people`, which is also where an
invitation opened before sign-up is picked up again. Someone who pressed "accept" before they
had an account has said yes: the invitation is then accepted for them. Finishing sign-up in a
browser that never opened the link loses nothing: `/people` and the mantel list invitations
sent to the account's own address (`GET /api/letters/invites/mine`), accepted by id, which the
server allows only for that address. Accepting leads to the thing accepted (a sheet of paper
for a person or a kept mantel, the room for a family, the mantel for news), with one sentence
said once (`useWelcomeNote`, `<WelcomeNote>`). The invitation page never names the invitee, so
do not pre-fill their address anywhere.

## Writing

Writing (`layers/letters`): `/write` is the desk for one letter, `/desk` lists drafts and sent
letters. A letter is a `LetterDoc` (rich text, stationery, the signed name) encrypted in the
browser under its own random key; that key is wrapped once per reader to their public key
(`layers/letters/app/utils/letter-crypto.ts`). The server validates the envelope's shape and
stores it. A draft has only its author's key row. Sealing (`sealLetter`) adds the recipient's
key and a delivery whose pickup, postmark and dates are fixed in one transaction; recall
before pickup undoes exactly that. What a sender sees afterwards comes only from
`senderView`: never read `deliveries.state`, `deliveredAt` or `openedAt` on the sender's side.
Times are shown in the sender's profile time zone, not the device's.

Letter text is rich text: the editor's document held to the node and mark list in
`layers/letters/shared/utils/rich-text.ts` (no links, images or HTML). A letter comes from
another person's browser, so it is parsed with `parseLetterDoc` and drawn node by node by
`LetterRichText`: never `v-html`, and never widen the list without widening the renderer and
its test. The editor is NuxtUI's `UEditor` wrapped in `LetterEditor`. Faces and the paper's
type are plain CSS in `layers/letters/app/assets/css/letter.css` (DESIGN.md › Letter faces).

## Photos

Photos (`layers/letters`): a letter carries at most one. The browser redraws it at 2560 px on
the long edge as a JPEG (which drops the camera's metadata), encrypts it under the letter's
content key (`photo-crypto.ts`, bound to the letter id and to a photo id kept inside the
`LetterDoc`), and uploads the sealed file to R2 at `letters/<letter>/<photo>`. `photos.ts`
holds the rules: only the author changes it, only on a draft, and `readPhoto` serves the
recipient nothing before delivery and never touches `openedAt`. Code that deletes a draft
must delete its file too (`discardDraft`, `removeDraftPhotos`). Photos are shown from
`data:` addresses: the content policy has no `blob:` in `img-src`, on purpose.

## Reading

Reading (`layers/letters`): `/mantel` is home (a signed-in visit to `/dashboard` goes there) and
lists what has been delivered; `/letter/<id>` opens one. `listMantel` and `openLetter` return
only deliveries in state `delivered` to the caller, so nothing shows before its release, and
they are the only code that reads `openedAt`. A returned letter arrives as a `return` delivery
to its author. A reply is an ordinary letter with `inReplyTo` set when its draft is first
saved; it can answer only a letter that has arrived for its writer. `LetterNav` is the
product's navigation: the template's layout is not edited.

## Families

Families (`layers/letters/server/utils/families.ts`): a family is a name on a correspondence
with more than two members, so a letter to it is an ordinary letter with several readers.
`planSeal` returns every reader with their own posting; `sealLetter` takes the letter's key
wrapped once per reader and refuses if the readers are not exactly the ones planned
(`readers-changed`). Each reader has their own delivery, on their own post, and reads on their
own mantel; nothing tells one reader about another's copy. The writer's desk shows one letter,
in transit until the last copy's promised day. Only the organiser invites and removes; anyone
may leave. Leaving, removal and account deletion end one member's place and never close the
family (`closeCorrespondence` refuses a family). A new member reads only what is sealed after
they join.

## Letters to a kept mantel

Letters to a kept mantel (`layers/letters`): the mantel is a postal recipient under its own id.
It has a `postal_profiles` row, it is a member of a correspondence whose `mantelId` is set, and
deliveries and the mantel's `letter_keys` row use that id, so sealing, transit, release and
returns treat it as a person. `recipientIdentity` is the one place that tells the two apart.
The release tells a mantel's keepers through `registerNoticeAudience` (never a notice for the
mantel id). Keepers read through `kept-mantel.ts` only, which holds both gates: nothing before
delivery, and for a letter with `opensOn` nothing (text, photo, key) before that day on the
mantel's calendar, to keepers too. The one other reader of a mantel's `letter_keys` is a
re-key's plan (`kept-rekey.ts`), which hands over wrapped keys and nothing else. Opening is not
post: no release, no notice, any weekday. Any new way to read a mantel's letters (export,
print) must go through the same gate. How a letter to a kept mantel may open is its keepers'
choice (`layers/letters/server/utils/openings.ts`): on arrival, sealed until one of the days
they list, or both, and `sealLetter` refuses anything else; writers never pick a day of their
own. Any one keeper changes it, with no vote, because it applies only to letters sealed
afterwards. Keepers write from the mantel's page.

## A child's mantel writes back

A child's mantel writes back (`layers/letters/server/utils/mantel-author.ts`): a keeper writes
as the mantel, so the letter's `authorId` is the mantel's id and the post treats it as any
letter, collected on the mantel's calendar and carried from its city. Every route that acts on
an author's letter takes an optional `mantelId` and resolves the author with `requireAuthor`;
nothing else may write as a mantel. The author's copy of the key is wrapped in the keeper's
browser to the mantel's key (`useLetterAuthor`, which works the public key out of the opened
private key and refuses a server key that is not its pair), and `saveDraft` guards that key
like any wrap to a mantel. The mantel writes only in correspondences it is already a member of,
never in its news, and only a child's mantel writes. Never call `readPhoto` as the mantel,
which would serve what it received past the seal: `ownPhoto` and `ownLetter` are author-only.
A reply from the mantel may answer only a letter whose day has come (`saveDraft`). A letter
the mantel wrote that comes back is a `return` delivery to the mantel's id; keepers see and open
it on the mantel's page through `kept-mantel.ts`, and a keeper's copy (`kept-archive.ts`) holds
everything the mantel sealed (`kept-sent.ts`), once each. All of it stays keyed by the mantel's
id, which is what handover moves to the child (`closeHandover`).

Anyone else writes after a keeper invites them: the same invitation as between two people,
with `invites.mantelId` set, its own email (`mantel-invite`), and acceptance making a
correspondence with the mantel rather than with the keeper. A writer who is not a keeper reads
nothing on the mantel, and no writer sees another's letters. A mantel's name is printed in that
email only when it would pass as a display name (`mailableMantelName`).

## News of a child

News of a child (`layers/letters/server/utils/news.ts`): each child's mantel can have one
news correspondence (`mantel_news`), named in no other table. Its members are the keepers, whom
`seatKeepers` adds before anything is planned, and the readers, who join by accepting an
invitation with `invites.news` set. `planSeal` and `saveDraft` refuse anyone who is not a
keeper, so a reader's membership is no way to write, and `openLetter` gives news no reply. The
mantel is not a member: `planSeal(…, withChild)` adds it as a reader for one letter, and
`sealLetter` must be passed the same choice the browser wrapped keys for. `listNewsReaders` is
the only place the readers are listed and it is keeper-gated. A reader who stops or is stopped
has their copies in transit deleted (`endReading`), not returned. Keepers manage it from the
mantel's page (`LettersMantelNews`); a reader sees "News you get" on `/people` (`PeopleNews`).

## Guest letters

Guest letters (`layers/letters/server/utils/guest-letters.ts`): an anniversary mantel can
have one write link, `/w/<id>#<fingerprint>.<secret>`. The fragment never reaches the server
with the page. Its first part is a fingerprint of the mantel's public key, which the guest's
page checks before it shows a form (`keyFingerprintToken`). Its second is a secret a keeper's
browser derives from the mantel's private key and the link's id (`guestLinkSecret`); the
server stores only its hash, and all three guest routes answer "unknown" without it, so the
path alone opens nothing. A keeper's device shows the address only where it can open the
mantel. A guest letter has no author, `origin` 'guest', no
transit, and is sealed until the link's `opensOn`. The routes under
`/api/letters/guest/` are the only letter routes that work signed out: the two that post sit behind
`requireTurnstile` and rate limits per sender and per link, and the link has a closing day
and a cap. Never add the guest's name, or anything else from inside the letter, to a row.

## The data export

The data export (`/api/account/export`) gets its letters, post and keys sections from each
layer's `exportSection`. `exportLetters` obeys the same rules as the screens: received letters
only in state `delivered`, and nothing from `deliveries` on the sender's side. Letter text is
exported as ciphertext. A readable copy is built in the browser, never on the server: `/archive`
(`layers/letters/app/utils/archive-build.ts`) opens each letter with the device's key and hands
the person a zip.
