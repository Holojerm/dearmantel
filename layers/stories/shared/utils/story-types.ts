// What the family's stories are made of, as the pages and the server share it.
// Nothing here is encrypted, and every page and sheet that shows one says so.

import { z } from 'zod'

import type { BookProblem } from './book-types'
import { STORY_HAD, STORY_SUBJECTS, type StoryCare } from './questions'

export const STORY_QUESTION_MAX = 200
export const STORY_TYPED_MAX = 20_000
export const STORY_NAME_MAX = 40
export const STORY_TITLE_MAX = 60
export const STORY_DEDICATION_MAX = 300

/** One answer at most, over all its parts. The recorder speaks up five minutes before. */
export const STORY_ANSWER_SECONDS_MAX = 40 * 60
/** What one book's code may record in a day, whoever holds it. */
export const STORY_CODE_SECONDS_A_DAY = 90 * 60
/** And what the family itself may record of one person: six hours, more than anyone will. */
export const STORY_FAMILY_SECONDS_A_DAY = 6 * 60 * 60
/**
 * The recorder hands over a piece this often. A battery that dies costs two at
 * most: Chrome puts no sound in the first piece of an MP4, and it comes with
 * the second.
 */
export const STORY_PIECE_SECONDS = 5
/** In one part: forty minutes of them, and the few a slow stop adds. */
export const STORY_PIECES_MAX = 520
export const STORY_PIECE_BYTES_MAX = 400_000
/** Less than this is the head of a file with no sound after it: a third of a second at most. */
export const STORY_SOUND_BYTES_MIN = 2_000
/** Every part of one answer together: forty minutes at the rate we ask for, and as much again half. */
export const STORY_ANSWER_BYTES_MAX = 22_000_000
/** Answers left by one book's code in a day, of any kind. */
export const STORY_CODE_ANSWERS_A_DAY = 20
export const STORY_PARTS_MAX = 60
/** Said and never given to the family: gone after this, on both sides. */
export const STORY_OPEN_DAYS = 7
/** Taken away: gone for good after this, and until then it can be put back. */
export const STORY_AWAY_DAYS = 30
/** Stories of a family that nobody is in any more are kept this long. */
export const STORY_NOBODY_DAYS = 30
/** Each saving of the words is kept, so there is an end to them. */
export const STORY_VERSIONS_MAX = 300
/** All the words of one answer: forty minutes of quick talk is about 40,000 letters. */
export const STORY_WORDS_MAX = 80_000
/** For how long the device something was told on can hear it and take it back. */
export const STORY_DEVICE_DAYS = 30
/** A page as a photograph, already made smaller by the browser. */
export const STORY_PAGE_BYTES_MAX = 4_000_000

/** What a recorder may call its sound. The first is what each browser really makes. */
export const STORY_AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'] as const
export type StoryAudioType = (typeof STORY_AUDIO_TYPES)[number]

export type StoryAnswerKind = 'voice' | 'typed' | 'page'
/** `alone`: by themself, with the code or their account. `with`: a member recorded them. `added`: a member put it in. */
export type StoryHow = 'alone' | 'with' | 'added'
/** `open`: being told, heard by nobody. `given`: the family has it. `away`: taken back. */
export type StoryState = 'open' | 'given' | 'away'

/** A sentence of the written words, and where it starts in the recording. */
export interface StorySentence {
  text: string
  /** Which part, and how many seconds into it. Null when nobody has said. */
  at: { part: number; seconds: number } | null
  /** Starts a new paragraph. */
  para?: true
  /** Put right by the person whose words they are: nobody else changes it back. */
  hers?: true
}

export interface StoryWordsView {
  version: number
  sentences: StorySentence[]
  source: 'machine' | 'person'
  /** Typed with the printed code, by whoever had it. */
  byCode: boolean
  /** Who wrote this version down, by name. Null for a machine, or an account that is gone. */
  by: string | null
  at: string
  /** Someone has listened and said that these are the words. */
  checkedBy: string | null
}

export interface StoryAnswerView {
  id: string
  /** The question as it was asked. Null when they told something else. */
  question: string | null
  askedBy: string | null
  kind: StoryAnswerKind
  how: StoryHow
  /** Who recorded or added it. Null when they did it alone, or that account is gone. */
  by: string | null
  toldOn: string
  parts: { id: string; seconds: number }[]
  /** There is a photograph of a page. */
  page: boolean
  words: StoryWordsView | null
  /** What the machine first heard, when a person has changed it since. */
  machine: string[] | null
  /** Set while it can still be put back. */
  away: { by: string | null; until: string } | null
}

export const storyCareSchema = z.object({
  open: z.array(z.enum(STORY_SUBJECTS)).max(STORY_SUBJECTS.length),
  without: z.array(z.enum(STORY_HAD)).max(STORY_HAD.length),
  gentleOnly: z.boolean(),
}) satisfies z.ZodType<StoryCare>

const oneLine = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(1).max(max))

export const storyStartSchema = z.object({
  /** A member, or someone who only gets post. */
  teller: z.string().min(1).max(128),
  name: oneLine(STORY_NAME_MAX),
  /** They were asked, and said yes. A book is never started without it. */
  agreed: z.literal(true),
  care: storyCareSchema,
})

export const storyQuestionSchema = z.union([
  z.object({ libraryId: z.string().max(64) }),
  z.object({ text: oneLine(STORY_QUESTION_MAX) }),
])

export const storySentencesSchema = z
  .array(
    z.object({
      text: z.string().trim().min(1).max(2_000),
      at: z
        .object({
          part: z.number().int().min(0).max(STORY_PARTS_MAX),
          seconds: z.number().min(0).max(STORY_ANSWER_SECONDS_MAX),
        })
        .nullable(),
      para: z.literal(true).optional(),
    }),
  )
  .min(1)
  .max(1_500)
  .refine((all) => all.reduce((sum, one) => sum + one.text.length, 0) <= STORY_WORDS_MAX)

export interface StoryQuestionView {
  id: string
  text: string
  help: string | null
  askedBy: string | null
  /** The gazette it was printed in, 'YYYY-MM'. Null: still to come, and still to change. */
  printedIn: string | null
  declined: boolean
  libraryId: string | null
}

export interface StoryBookView {
  id: string
  name: string
  /** The person themself is a member and is reading this. */
  mine: boolean
  /** The member they are, when the family calls them something else there. */
  memberName: string | null
  /** Whoever looks after it, by name. */
  lookedAfterBy: string | null
  lookAfter: boolean
  asking: boolean
  title: string
  dedication: string
  /** Only to whoever looks after it. */
  code: string | null
  care: StoryCare | null
}

/** What the family chose for the printed book. An answer in no list is printed, by its day. */
export interface StoryBookPlan {
  order: string[]
  leftOut: string[]
  /** Photographs from the family room, by answer. */
  photos: Record<string, string[]>
  frontispiece: string | null
}

export const STORY_PHOTOS_PER_ANSWER = 3
const answerId = z.string().uuid()
export const storyBookPlanSchema = z.object({
  order: z.array(answerId).max(200),
  leftOut: z.array(answerId).max(200),
  photos: z
    .record(answerId, z.array(z.string().uuid()).max(STORY_PHOTOS_PER_ANSWER))
    .refine((photos) => Object.keys(photos).length <= 200),
  frontispiece: z.string().uuid().nullable(),
}) satisfies z.ZodType<StoryBookPlan>

export interface StoryFamily {
  id: string
  name: string
  closed: boolean
}

export interface StoriesView {
  family: StoryFamily
  books: StoryBookView[]
  /** Who could still be asked for theirs. */
  people: { id: string; name: string; postOnly: boolean; me: boolean }[]
}

export interface StoryBookPage {
  family: StoryFamily
  book: StoryBookView
  answers: StoryAnswerView[]
  /** What this member began and has not given or thrown away. */
  unfinished: ToldView[]
  /** A machine can be asked to write a recording down. */
  machine: boolean
}

export interface StoryChoice {
  id: string
  theme: string
  ask: string
  help: string | null
}

export interface StoryQuestionsPage {
  family: StoryFamily
  book: StoryBookView
  questions: StoryQuestionView[]
  choices: StoryChoice[]
  /** Somebody pays for the gazette to be posted to them, and the question with it. */
  posted: boolean
}

export interface TellQuestion {
  id: string
  text: string
  help: string | null
  askedBy: string | null
  declined: boolean
}

/** Something told on this device: to go on with, hear, or take back. */
export interface ToldView {
  id: string
  question: string | null
  kind: StoryAnswerKind
  state: StoryState
  toldOn: string
  parts: { id: string; position: number; seconds: number; next: number; closed: boolean }[]
}

/** What somebody told as themself, for them alone, in families they have left too. */
export interface ToldByMe {
  /** The family's name, while they are in it. */
  family: string | null
  /** Where the family's own page of it is, while they are in it. */
  to: string | null
  answers: ToldView[]
}

export interface TellView {
  name: string
  family: string
  /** The one on the page, or the last two when the code does not say which. */
  questions: TellQuestion[]
  unfinished: ToldView[]
  told: ToldView[]
  machine: boolean
}

export interface StoryPrintPage {
  family: StoryFamily
  book: StoryBookView
  plan: StoryBookPlan
  /** In the order they would be printed. */
  answers: {
    id: string
    question: string | null
    toldOn: string
    kind: StoryAnswerKind
    /** It can be printed: a page they wrote, or words somebody has checked. */
    ready: boolean
    written: boolean
  }[]
  edition: {
    id: string
    pages: number
    problems: BookProblem[]
    madeAt: string
    until: string
  } | null
}
