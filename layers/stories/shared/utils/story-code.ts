// The code printed on someone's sheet: eight letters and digits, without the
// ones that look alike in print or sound alike read out over a telephone.

const LETTERS = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const STORY_CODE_LENGTH = 8

export function newStoryCode(): string {
  let code = ''
  while (code.length < STORY_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      // 240 is the last multiple of 30 in a byte: past it some letters would come up more often.
      if (byte < 240 && code.length < STORY_CODE_LENGTH) code += LETTERS[byte % LETTERS.length]
    }
  }
  return code
}

/** As it is printed: "K7QM 2XPD". */
export const printStoryCode = (code: string): string => `${code.slice(0, 4)} ${code.slice(4)}`

/** What someone typed, as the code it was meant to be, or null when it cannot be one. */
export function readStoryCode(typed: string): string | null {
  const code = typed
    .toUpperCase()
    .replace(/[\s.\-–—]/g, '')
    .replace(/O/g, 'Q')
    .replace(/[IL]/g, 'J')
  return code.length === STORY_CODE_LENGTH && [...code].every((letter) => LETTERS.includes(letter))
    ? code
    : null
}
