// How a giver's words sit on the one page they have. The page that writes
// them and the page that prints them count the same way, so words that fit
// here fit on paper. The type is large on purpose: it is read at a kitchen
// table, often by someone in their eighties.

/** Characters the giver may write, and what the first and last lines may hold. */
export const GIFT_WORDS_MAX = 900
export const GIFT_GREETING_MAX = 60
export const GIFT_SIGNED_MAX = 60

/** Lines of the giver's words that fit, whatever they are. */
export const GIFT_LINES_MAX = 18
/** Characters to a line, counted short so that wide letters still fit. */
const LINE_CHARACTERS = 56
const LINE_INCHES = 0.315
/** From under the address panel to the bottom margin. */
const PAGE_INCHES = 6.7
/** The greeting, the signature and the space around them, in lines. */
const AROUND_LINES = 3.6
const PHOTO_GAP_INCHES = 0.3
/** Smaller than this and a photo goes on the back, where there is room. */
const PHOTO_MIN_INCHES = 2.3
export const GIFT_PHOTO_BACK_INCHES = 3.3

/** Lines these words take, blank ones included. */
export const giftLines = (words: string): number =>
  words
    .trim()
    .split('\n')
    .reduce((total, line) => total + Math.max(1, Math.ceil(line.length / LINE_CHARACTERS)), 0)

export const giftFits = (words: string): boolean =>
  words.trim().length <= GIFT_WORDS_MAX && giftLines(words) <= GIFT_LINES_MAX

/** How tall a photo under the words may be, or null when it belongs on the back. */
export function giftPhotoInches(words: string): number | null {
  const left = PAGE_INCHES - (giftLines(words) + AROUND_LINES) * LINE_INCHES - PHOTO_GAP_INCHES
  return left >= PHOTO_MIN_INCHES ? Math.min(left, 4.4) : null
}
