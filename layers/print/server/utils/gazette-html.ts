// The printed gazette as one HTML document: US Letter pages for a letter that
// is folded in three into a window envelope. The printer cannot print to the
// edge, so the paper stays white and colour is ink only. The top third of
// page one keeps its left side empty: the printer puts both addresses there.
// Everything stays 0.7in from the edges, which also clears the barcode the
// printer adds at the bottom left of every page.
//
// Every word a person wrote is escaped, and the document refers to nothing
// outside itself: fonts and photos are inlined by the caller.

import { roomIssueLabel } from '#layers/room/shared/utils/room-issue'

import { gazetteColophon } from '../../shared/utils/gazette-copy'
import { GAZETTE, type GazettePagePlan, type GazettePlan } from '../../shared/utils/gazette-layout'
import { GAZETTE_ART, GAZETTE_CSS } from './gazette-style'

export interface GazettePhoto {
  id: string
  /** A `data:` address. */
  src: string
  width: number
  height: number
  caption: string | null
  byline: string
}

export interface GazetteContent {
  familyName: string
  issueId: string
  /** Photos added in the month, printed or not. */
  total: number
  photos: Map<string, GazettePhoto>
  people: { name: string; stops: string }[]
  /** Where the room lives, as a reader would type it: "dearmantel.com". */
  site: string
  /** Base64 woff2 by file name, from server/assets/fonts. */
  fonts: Record<string, string>
  /** What the person posting wrote for this household: empty prints nothing. */
  greeting?: string
  afterword?: string
  /** Their name, over the afterword. */
  from?: string | null
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]!)

const FACES: [family: string, file: string, weight: number, style: string][] = [
  ['Instrument Serif', 'instrument-serif-latin-400-normal.woff2', 400, 'normal'],
  ['Instrument Serif', 'instrument-serif-latin-400-italic.woff2', 400, 'italic'],
  ['Inter', 'inter-latin-400-normal.woff2', 400, 'normal'],
  ['Inter', 'inter-latin-600-normal.woff2', 600, 'normal'],
  ['JetBrains Mono', 'jetbrains-mono-latin-400-normal.woff2', 400, 'normal'],
]
export const GAZETTE_FONT_FILES = FACES.map(([, file]) => file)

const fontFaces = (fonts: Record<string, string>) =>
  FACES.map(
    ([family, file, weight, style]) =>
      `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${fonts[file] ?? ''}) format('woff2');font-weight:${weight};font-style:${style}}`,
  ).join('\n')

const inches = (value: number) => `${value.toFixed(3)}in`

function figure(photo: GazettePhoto, maxWidth: number, maxHeight: number, lead = false): string {
  const width = Math.min(maxWidth, (maxHeight * photo.width) / photo.height)
  const long = lead && (photo.caption?.length ?? 0) > GAZETTE.leadLongAt
  return `<figure class="${lead ? `lead${long ? ' long' : ''}` : ''}">
<img src="${photo.src}" alt="" style="width:${inches(width)}">
<figcaption>${photo.caption ? `<p class="said">${escapeHtml(photo.caption)}</p>` : ''}<p class="by">${escapeHtml(photo.byline)}</p></figcaption>
</figure>`
}

export function gazetteHtml(content: GazetteContent, plan: GazettePlan): string {
  const label = roomIssueLabel(content.issueId)
  const month = label.split(' ')[0]!
  const family = escapeHtml(content.familyName)
  const stamp = `${month.slice(0, 3).toUpperCase()} ${content.issueId.slice(2, 4)}`
  const photo = (id: string) => content.photos.get(id)
  const foot = (index: number) =>
    `<footer class="foot mono"><span>${family} Gazette</span><span>${label} · ${index + 1}</span></footer>`

  const cover = () => {
    const lead = plan.leadId ? photo(plan.leadId) : undefined
    return `<div class="panel"><div class="aside">${GAZETTE_ART.mark}
<div class="display name">Dear Mantel</div><p>The month in your family's room, by post.</p></div>
${GAZETTE_ART.stamp(stamp)}</div>
<header class="masthead"><p class="mono">${family}</p><h1 class="display">Gazette</h1>
<p class="when">${label}${content.total ? ` · ${content.total} ${content.total === 1 ? 'photo' : 'photos'}` : ''}</p></header>
${content.greeting?.trim() ? `<p class="greeting display">${escapeHtml(content.greeting.trim())}</p>` : ''}
${lead ? figure(lead, 7.1, plan.leadMaxHeight, true) : ''}`
  }

  const places = () =>
    `<h2>Where people said they were</h2><ul class="places">${content.people
      .slice(0, plan.people)
      .map(
        (person) =>
          `<li><p class="who">${escapeHtml(person.name)}</p><p class="stops">${escapeHtml(person.stops)}</p></li>`,
      )
      .join('')}</ul>`

  const afterword = () =>
    `<h2 class="gap">${content.from ? `From ${escapeHtml(content.from)}` : 'A few words'}</h2><p class="afterword display">${escapeHtml(content.afterword?.trim() ?? '')}</p>`

  const colophon = gazetteColophon(content.site)
  const closing = () =>
    `<h2 class="gap">Kept on the mantel</h2><div class="closing">${GAZETTE_ART.mantel}<div>
<p>This is what the family put in the room in ${month}.</p>
<p>Made from the family room of ${family} at ${escapeHtml(content.site)}. Anyone in the family can add a photo or say where they are, and it will be in the next issue.</p>
</div></div>
<p class="colophon">${colophon.ask} <span class="address">${escapeHtml(colophon.address)}</span></p>`

  const body = (page: GazettePagePlan) =>
    [
      page.cover ? cover() : '',
      page.heading ? '<h2>Photos</h2>' : '',
      page.columns
        ? `<div class="cols">${page.columns
            .map(
              (column) =>
                `<div class="col">${column
                  .map((id) => photo(id))
                  .filter((found) => !!found)
                  .map((found) => figure(found, GAZETTE.columnWidth, GAZETTE.photoMaxHeight))
                  .join('')}</div>`,
            )
            .join('')}</div>`
        : '',
      page.more ? `<p class="more">And ${page.more} more in the album.</p>` : '',
      page.afterword && content.afterword?.trim() ? afterword() : '',
      page.places ? places() : '',
      page.closing ? closing() : '',
    ].join('\n')

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${family} Gazette, ${label}</title>
<style>${fontFaces(content.fonts)}
${GAZETTE_CSS}</style></head><body>
${plan.pages.map((page, index) => `<section class="page">${body(page)}${foot(index)}</section>`).join('\n')}
</body></html>`
}
