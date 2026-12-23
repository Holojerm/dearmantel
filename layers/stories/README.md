# layers/stories

What one person told their family: a question printed with each month's gazette, their answers
out loud or on paper, and a printed book of them. A part of the family room. Read
[AGENTS.md](../../AGENTS.md) › Rules the code must never break first; this file is the detail.

One sentence decides every close call: **their words stay theirs.** Nobody, and no machine,
improves, shortens or adds to what somebody said.

## Who

- The person who tells (`teller_id`) is a member, or someone who only gets post
  (`room_post_people`), who is kept for as long as their stories are: not swept away, nor deleted
  with the member who added them, nor when they are taken off the post (`notNeeded`). When they
  join, they are told that a yes hands over their stories, and their book moves with them; one they
  already have as a member stays apart. The family sees which member the book now belongs to.
- A book is never started without "I have asked them, and it was a yes". One book for a person in
  a family.
- Whoever starts it **looks after** it: they alone are shown the code and what is left alone, and
  choose the latter. When they leave, any member may take it on. In the product they are never
  called a keeper, which is a word for a child's mantel.
- Anyone in the family may hear, read, record, add a page, change a question still to come, write
  one, put the words right, and say "Ask no more questions". That stops the printed code too. The
  page does not ask why.

Not encrypted, like the room, and said on every page and before every recording (`WhoReads`, and
the "Before you start" screen). It reads who is in a family and the room's photos, and never
imports from `layers/letters`.

## The questions

`layers/stories/shared/utils/questions.ts`: a set written for this, each marked with what it
touches, what it takes for granted, and whether it needs no memory (`gentle`).

- Every hard subject starts out left alone. One that is allowed is offered to the family, and
  `fillQuestions` still never puts such a question in by itself. No condition is named anywhere.
- One question for a month (`questionFor`), the same however often the month is printed, and only
  a printed one is ever shown at `/tell`. A question can be changed until it is printed.
- It is printed on a leaf at the end of the copy that goes to the person's address
  (`question-sheets.ts`, through print's `registerGazetteSheets`), and on another's when whoever
  posts it knows that they live there. Whoever posts a copy sees the leaf in its proof, code
  included. Only a copy that still says what the family's page says is posted, and a copy that is
  stopped gives its question back, unless it has been answered. The square code is drawn by
  `square-code.ts`, held to codes a camera has read.
- "Not this one" is final until somebody says it was a mistake. No reminders, to anyone, and no
  page says how many there are or how many are missing.

## Telling something

Two ways into the same screens (`Story/Telling.vue`), and paper:

| Way | Where | Who may |
| --- | --- | --- |
| Somebody in the family records them | `/tell/<family>/<book>` | A member. The phone is turned to the person, who presses "Yes, record me" |
| By themself, with no account | `/tell`, with the printed code | Whoever has the code, which opens the printed question and a way to answer and reads nothing of the family's |
| On paper | `/room/<family>/stories/<book>/add` | A member adds the photograph, or types it |

- **Nothing said is lost.** An answer is a list of parts, one for each time the recorder starts. A
  part is sent in pieces of five seconds and kept in the browser until each arrives
  (`piece-sender.ts`, `piece-store.ts`); closing it joins them into one file that plays by itself.
  The server takes pieces in order and never joins around a hole. A phone that rings, a page put
  away and a rest each end a part.
- **Nobody hears it before "Give it to the family".** One never given is deleted after
  `STORY_OPEN_DAYS`.
- The code travels after a `#` or in a body, never in an address a server logs. What was told on a
  device is known there by an `HttpOnly` key on `/api/tell` for `STORY_DEVICE_DAYS`, and we hold
  only its hash. A code can record `STORY_CODE_SECONDS_A_DAY` in a day, whoever has it, counted at
  every piece; the family, `STORY_FAMILY_SECONDS_A_DAY` of one person.
- **Changing the code, stopping the questions or closing the family ends it at once**, on a device
  that had begun too (`requireTelling`, `codeStands`). Hearing and taking back go on working.
- What was typed with the code is most likely the person, and nobody can be sure: it is kept as it
  was typed and is not printed until a member says that it was them.
- `/tell` has its own layout: one thing on a screen, large type, no menu, places or footer, a
  button that does nothing for its first 700 ms (a shaking hand presses twice). No analytics run
  there. It and `/tell/<family>/<book>` are the only pages that may use the microphone, so links to
  and from them load the page afresh.

## The words

- Kept as versions, the machine's included; a new one never replaces another (`story-words.ts`).
- A sentence the person put right themself is changed by nobody else (`nextSentences`).
- **Only what somebody has listened to and said is right goes in the book**, checked on the server
  (`gatherBook`). A page they wrote goes in as it is.
- A machine (Whisper at Cloudflare) writes a recording down only when a member asks, only if
  nobody has, and only with `NUXT_STORIES_TRANSCRIBE` and its token, which are off. It is told to
  write and nothing else, no language model touches its text, and a part in which nothing was
  heard is never sent to it: it invents words for silence.

## Taking it away, and how long it is kept

- The person, by their account or the device they used: at once, the family does not see that it
  was there, and only they can put it back. That lasts whatever happens to the code or to their
  place in the family: `/tell` lists what was told on a device with a code that is gone, and
  `/told` what an account told, in families it has left too.
- Any member: at once, and it says who. Any member can put it back.
- Either way it is deleted for good after `STORY_AWAY_DAYS`, and no book made with it is kept:
  `keepEdition` looks again once its row is there, for one taken away while the pages were made.
- Files are deleted by where they are (`removeUnder`), so one that no row names goes too.
- When a family has had nobody in it for `STORY_NOBODY_DAYS`, its stories are deleted
  (`purgeLeftBooks`): no page could reach them.
- Otherwise nothing is deleted by time or because nobody pays. When somebody has died nothing
  changes. Their voice is never used to make another, and nothing is ever written in their name.
- Deleting an account deletes what that person told as themself, with every file. What they
  recorded of someone else stays, without their name.
- "Keep a copy" is made on the device: every recording as it was, every page, every version of
  the words, and a page that plays them without us.

## The book

`gatherBook` puts together the family's choices (`plan`: which, in what order, with which photos),
`makeBook` lays out the pages and the cover and checks both files, and they are kept
`EDITION_DAYS`. `BookPrinter` (`book-printer.ts`) is to a book what `PrintProvider` is to a
gazette. Its only implementation checks the files and prints nothing: no company is chosen,
nothing is for sale, and no page asks for an address.

## Tables

`story_books`, `story_questions`, `story_answers`, `story_parts`, `story_words`,
`story_editions` (`layers/stories/server/db/schema.ts`), all with a family id; files under
`stories/<family>/<book>/`.
