# layers/keys

Account and mantel keys, wrapping, recovery codes, browser crypto, and every change to who
keeps a child's or anniversary mantel. Read [AGENTS.md](../../AGENTS.md) › Rules the code must
never break first; this file is the detail.

## Account keys

Sign-in is password and passkeys only (`layers/credentials`, vendored; see
`.claude/docs/credentials.md`). Keys (`layers/keys`): each account has one ECDH P-256 key pair,
made in the browser at sign-up. The server stores the public key and the private key only as
wraps under secrets it never holds (the password's unlock key, each passkey's PRF output, the
recovery code). Every unlock path is one function, `layers/keys/app/utils/key-unlock.ts`; change
it there and in its test, not in the composable. A public key is never replaced. The device
keeps the private key in IndexedDB until sign-out. Pages that open letters use
`middleware: ['auth', 'keys']`. Sign-up offers Face ID (a passkey with PRF) before a password:
such an account's first wrap is the passkey's, it has no password until it sets one, and it
cannot remove its last passkey. `SecondWayIn` on the mantel offers the other way in once per
person per device: a password to a Face ID account, Face ID to a password account.

Adding a way in takes the one the account has, asked for again (`useSignInConfirmation`,
`.claude/docs/credentials.md` › Adding a way to sign in). The key is wrapped for the new one
after the server has accepted it, from this device's copy, and no wrap that exists is touched, so
a dismissed or refused prompt leaves the account opening its letters as before. Someone signed in
whose passkey is gone sets a password by email instead, in the browser that still holds the key:
anywhere else the new password opens nothing until the recovery code is typed.
`app/components/Credentials/ConfirmFields.vue` says so where the layer's own sentence does not.

A session adds a wrap but does not replace one (`putKeyWrap`): a replaced wrap is gone, and the
server cannot tell a good one from a bad one. Replacing takes the account's password (`proof` on
`PUT /api/keys/wraps`) or one of its passkeys (`/api/keys/recovery/passkey`), given now; both are
in `useKeyProof`. The exception is the password's wrap after the password itself was changed: the
change took the old password and ended every other session, and the `credentials:unlock` hook that
saves the new wrap carries no proof. The owner is mailed whenever a wrap is replaced
(`key-copy-replaced`).

Script injected into a page could read that private key, so every rendered page names a script
nonce in place of `'unsafe-inline'` (pentest DP-15). That is core's job, not this layer's:
`server/plugins/script-nonce.ts` and `shared/script-nonce.ts`, tested by
`test/script-nonce.test.ts` and in a browser by `test/csp/csp.spec.ts`.

## Custodial mantels

Custodial mantels (`layers/keys`): a child's or anniversary mantel has its own key pair, made
in a keeper's browser (`mantel-crypto.ts`). The server holds the public key and wrapped copies
of the private key: one per keeper, wrapped to that keeper's account key, and one under the
mantel's recovery code. It never holds the key itself, and the key is never kept on a device.
The key changes only by a re-key (below).
Who keeps a mantel changes only through `custody.ts`: a proposal takes effect when more than
half of the keepers have voted (`carries`), so two keepers must both agree. Seating a keeper
also needs that person's acceptance and a wrapped copy from a keeper's browser, which the
server cannot make. A mantel's last keeper can delete their account only after proving they
hold its recovery code (`sole-keeper.ts`: the proof each code derives, checked against the
mantel's hash, passed to the deletion guard as `mantelRecoveryProofs`); the mantel and its
letters stay with no keeper until someone uses the code. The recovery code
(`recovery.ts`) is the one way around the vote: it never reaches the server, which keeps only
the hash of a proof the code derives (`recoveryProof`). A keeper who uses it replaces their
own copy of the key at once. Anyone else waits `RECOVERY_WAIT_DAYS` while every keeper is
emailed (`mantel-recovery`) and any of them can cancel. Do not add a path that writes
`mantel_keepers` or `mantel_key_wraps` outside `custody.ts`, `mantels.ts`, `recovery.ts`,
`recovery-code.ts`, `rekey.ts` and `handover.ts`.

## Handing a child's mantel over

Handing a child's mantel over (`layers/keys/server/utils/handover.ts`, `handover-date.ts`, and
`layers/letters/server/utils/handover-letters.ts` for the letters): `mantels.handoverOn` is set
when the mantel is opened, so the handover needs no vote and keepers who never agree cannot
hold it back; moving the day (or setting it on a mantel opened before there was one) is a
`handover_date` proposal carried like any custody change, refused once the day has come. Any one
keeper names the child's address (`nameChild`), never a keeper's, and every other keeper is
emailed (`mantel-handover-named`). From the day, on the mantel's calendar, the address is
invited (`mantel-handover`, by the daily `mantel-handover` task or at once when named late),
the child accepts from that address with keys, and a keeper's browser wraps the mantel's key to
the child after the fingerprint check (`giveHandoverKey`, guarded on `keyVersion`). The child's
browser wraps every letter key the mantel holds again to their own key (`useHandover`,
`wrapLetterKeysForChild`, which opens each new copy again before it is sent) and stores them in
`handover_keys`, which nothing reads, a batch at a time, so a closed browser resumes. The last
step (`closeHandover`) is one batch that cannot be undone: a guard refuses it while any of the
mantel's letter keys has no copy waiting or the handover is no longer ready, then it files the
copies as the child's `letter_keys`, moves every delivery, letter author and correspondence
membership from the mantel's id to the child's, closes the news, and (`handoverCloseStatements`)
deletes every copy of the mantel's key, ends every keeper, and sets `handedOverAt`,
`handedOverTo` and `closedAt`. Run twice it answers the same. A sealed letter keeps `opensOn`,
and a person's own mantel withholds it until then (`seal-gate.ts`: `listMantel`, `openLetter`,
`readPhoto`, the export's keys). `mantelKeyIs` refuses a closed mantel, so nothing more is filed
under its id.

## Closing a kept mantel

Closing a kept mantel (`layers/keys/server/utils/close-mantel.ts`, and
`layers/letters/server/utils/mantel-closed.ts` through the `onMantelClosed` seam) is a `close`
proposal carried like any custody change; a mantel's only keeper closes it alone. It ends
writing, not keeping: one batch sets `mantels.closedAt`, withdraws the proposals about who keeps
it, closes every correspondence with the mantel and its news (`closedBy` is the mantel's id),
expires its invitations and revokes its write link; then letters in transit to it go back to
their senders and each writer and each other keeper is emailed (`mantel-closed`,
`mantel-closed-keepers`). Keepers, their copies of the key, the recovery code and every letter
stay. So `closedAt` gates writing and who keeps it, and `handedOverAt` gates what guards the
letters: a closed mantel still recovers (`recovery.ts`), still asks its last keeper for the code
(`sole-keeper.ts`), still re-keys, and a closed child's mantel is still handed over on its day.

## A new recovery code

A new recovery code without a new key (`recovery-code.ts`, `MantelRecoveryCode` on the
mantel's page): for a printed code that was lost or seen. There is one code a mantel, so the
'recovery' copy and `recoveryProofHash` are replaced in one guarded batch, open claims on the
old code are cancelled, every other keeper is told once on the mantel's page
(`recoveryCodeReplacedAt`), and every keeper is mailed (`mantel-code-replaced`, sent after a
re-key too). It is refused while a re-key is due, which makes a new code anyway. It cannot take
back a key that already got out; the page says so.

## Re-keying a mantel

Re-keying a mantel (`rekey.ts`, and `layers/letters/server/utils/kept-rekey.ts` for the letter
keys): a keeper who leaves, by a vote or by deleting their account, may still hold the
mantel's key, so `mantels.rekeyDueAt` is set and the keepers who remain are asked to change it
(`LettersMantelRekey` on the mantel's page). The keepers can also ask for one when nobody has
left, if they think the key got out: a `rekey` proposal (`rekey-vote.ts`, `MantelProposal`)
carried like any custody change, which only sets `rekeyDueAt` (a mantel's only keeper carries it
alone); every re-key settles any `rekey` proposal still open. A keeper leaving still asks with no
vote (decision D5). One keeper's browser makes a new key pair and
recovery code and wraps every `letter_keys` row held for the mantel again to the new key
(`useMantelRekey`, `rewrapLetterKeys`). `rekeyMantel` stores all of it in one batch: the new
public key and `keyVersion`, the keeper's copy, the recovery copy and proof, the letter keys,
and the write link revoked (its fragment is a fingerprint of the old key). Each other keeper
gets a `handover` copy locked under both their account key and the mantel's key from before
(`wrapMantelKeyForHandover`), so neither the server nor whoever left can open it; their old
copy becomes `previous`, and `useMantelKeys.open` settles the two into an ordinary copy on
their next visit, after checking the key it opened is the mantel's public key's pair. A keeper
who misses more than one re-key holds a chain: each re-key appends a link to their `handover`
row (`HANDOVER_SEPARATOR`, `openHandoverChain`), so nothing about the letters is lost and no
keeper is shut out. The new recovery code is kept on the re-keying device until its keeper
confirms it (`unconfirmedCode`), because once the batch lands it cannot be made again. Limits,
all deliberate: the server cannot check the wrapped keys it is handed, so the keeper doing a
re-key is trusted with the letters as they already are with the key; the other keepers'
account keys come from the server, so the server together with whoever left could open a
hand-over (neither can alone); and the plan hands a keeper the wrapped keys of letters still
sealed or on their way, which opens nothing but shows that they exist.

## Batch guards, and the pages

A batch that writes something a browser wrapped to a mantel's key must carry a guard
(`batch-guard.ts`): the handler's check and its write are not one step, and a re-key can land
between them. `batchGuard(db, condition)` is a statement that fails, rolling the batch back,
unless the condition holds when it runs; `isGuardFailure` tells that from a fault. Sealing to
a mantel (`sealLetter` takes `readerKeys`, the public key each copy was wrapped to), a guest's
letter, seating a keeper (`grantSeat` takes `keyVersion`) and the recovery code all carry
one. Build guards and other raw statements for a batch with the query builder, not `db.run`:
Drizzle's D1 batch cannot bind a raw statement's values. Pages: `/mantels`
(kept mantels and offered seats), `/mantels/new` (keys made here, recovery code shown once)
and `/mantels/<id>` (keepers, proposals, and the fingerprint check before a keeper's browser
wraps the key to a new one). The person being seated reads their own key's fingerprint from
their screen; the keeper compares it with the one computed from the key the server handed
over, so a key swapped by the server shows as a mismatch.
