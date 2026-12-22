// What every printed document starts from: the faces it is set in, inlined
// because the page is rendered with nothing to fetch, and the one escape every
// word a person wrote goes through.

type Face = [family: string, file: string, weight: number, style: string]

const FACES: Face[] = [
  ['Instrument Serif', 'instrument-serif-latin-400-normal.woff2', 400, 'normal'],
  ['Instrument Serif', 'instrument-serif-latin-400-italic.woff2', 400, 'italic'],
  ['Inter', 'inter-latin-400-normal.woff2', 400, 'normal'],
  ['Inter', 'inter-latin-600-normal.woff2', 600, 'normal'],
  ['JetBrains Mono', 'jetbrains-mono-latin-400-normal.woff2', 400, 'normal'],
  ['Lora', 'lora-latin-400-normal.woff2', 400, 'normal'],
  ['Lora', 'lora-latin-400-italic.woff2', 400, 'italic'],
]
/** The files under server/assets/fonts, which the runtime loads once. */
export const PRINT_FONT_FILES = FACES.map(([, file]) => file)

export type PrintFamily = 'Instrument Serif' | 'Inter' | 'JetBrains Mono' | 'Lora'

/** `@font-face` rules for the families a document uses, from base64 woff2 by file name. */
export const fontFaces = (fonts: Record<string, string>, families: PrintFamily[]): string =>
  FACES.filter(([family]) => (families as string[]).includes(family))
    .map(
      ([family, file, weight, style]) =>
        `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${fonts[file] ?? ''}) format('woff2');font-weight:${weight};font-style:${style}}`,
    )
    .join('\n')

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]!)

export const inches = (value: number) => `${value.toFixed(3)}in`
