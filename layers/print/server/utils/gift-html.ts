// The gift note as one HTML document of two US Letter pages, one sheet: the
// giver's own words on the front, and on the back what the gazette is, for
// someone who may never have heard of us and is right to be wary of post that
// says it is a present. It asks her for nothing. It carries no code and no link
// into the family room, because post goes astray and the room is full of
// photographs of the family.
//
// The top left of page one stays empty: the printer puts both addresses there,
// and what is near them shows through the envelope.

import { GIFT_PHOTO_BACK_INCHES, giftPhotoInches } from '../../shared/utils/gift-layout'
import { GAZETTE_ART } from './gazette-style'
import { escapeHtml, fontFaces, inches } from './print-faces'

export interface GiftNoteContent {
  greeting: string
  words: string
  signed: string
  /** What the family calls the giver, for our side of the sheet. */
  giverName: string
  familyName: string
  /** A `data:` address, with the photo's own shape. */
  photo: { src: string; width: number; height: number } | null
  site: string
  support: string
  fonts: Record<string, string>
}

/** One sheet, both sides. */
export const GIFT_PAGES = 2

// Print has no colour modes and no token layer: the inks are DESIGN.md's
// light-mode ones, as in gazette-style.ts.
const CSS = `
@page { size: 8.5in 11in; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Inter', 'Noto Sans', sans-serif; font-size: 14pt; line-height: 1.5; color: #292524; }
.page { width: 8.5in; min-height: 10.99in; padding: 0.6in 1in 0.75in; position: relative; break-after: page; }
.page:last-child { break-after: auto; }
.panel { height: 3in; position: relative; }
.panel svg { position: absolute; right: -0.2in; top: 0.35in; width: 2.35in; }
.note { font-family: 'Lora', 'Noto Serif', serif; font-size: 14.5pt; line-height: 1.56; overflow-wrap: anywhere; }
.note .words { margin-top: 0.17in; white-space: pre-line; }
.note .signed { margin-top: 0.2in; font-style: italic; font-size: 17pt; line-height: 1.3; }
.photo { display: block; margin: 0.3in auto 0; border: 0.75pt solid #d6d3d1; }
.back .photo { margin: 0 auto 0.4in; }
.back { font-size: 17pt; }
.back.pictured { font-size: 15pt; }
.back h1 { font-family: 'Instrument Serif', 'Noto Serif', serif; font-weight: 400; font-size: 32pt; line-height: 1.1; }
.back .what { margin-top: 0.22in; }
.back .what p + p { margin-top: 0.17in; }
.back strong { font-weight: 600; }
.back .mark { width: 0.42in; height: 0.42in; display: block; margin-bottom: 0.2in; }
.made { position: absolute; left: 1in; right: 1in; bottom: 0.7in; padding-top: 0.12in; border-top: 0.75pt solid #d6d3d1; font-size: 10.5pt; line-height: 1.45; color: #57534e; }
.k { fill: #292524; } .b { fill: #f8d5cb; }
.l { fill: none; stroke: #292524; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.po { fill: #fdfbf6; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
.co { fill: #db6a4b; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
`

/** "the Lee Gazette", but "The Lees Gazette" for a family that brought its own article. */
function gazetteOf(familyName: string): string {
  const name = familyName.trim()
  return `${/^(the|our|my)\s/i.test(name) ? '' : 'the '}${escapeHtml(name)} Gazette`
}

/** What she reads as paragraphs, split where the giver left a line empty. */
function paragraphs(words: string): string {
  return words
    .trim()
    .split(/\n[^\S\n]*(?:\n[^\S\n]*)+/)
    .map((part) => `<p class="words">${escapeHtml(part)}</p>`)
    .join('\n')
}

export function giftHtml(content: GiftNoteContent): string {
  const giver = escapeHtml(content.giverName)
  const front = content.photo ? giftPhotoInches(content.words) : null
  const pictured = Boolean(content.photo) && !front

  const picture = (maxHeight: number) => {
    const { src, width, height } = content.photo!
    const wide = Math.min(6.5, (maxHeight * width) / height)
    return `<img class="photo" alt="" src="${src}" style="width:${inches(wide)};height:${inches((wide * height) / width)}">`
  }

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A note</title>
<style>${fontFaces(content.fonts, ['Instrument Serif', 'Inter', 'Lora'])}
${CSS}</style></head><body>
<section class="page"><div class="panel">${GAZETTE_ART.mantel}</div>
<div class="note"><p>${escapeHtml(content.greeting.trim())}</p>
${paragraphs(content.words)}
<p class="signed">${escapeHtml(content.signed.trim())}</p></div>
${front ? picture(front) : ''}</section>
<section class="page back${pictured ? ' pictured' : ''}">${pictured ? picture(GIFT_PHOTO_BACK_INCHES) : GAZETTE_ART.mark}
<h1>What you have been given</h1>
<div class="what"><p><strong>${giver} has given you ${gazetteOf(content.familyName)}, on paper.</strong> The family keeps its photographs in one place. When a month is over, they are printed and posted to you in an envelope like this one.</p>
<p>You do not need a computer or a phone. There is nothing to fill in and nothing to send back.</p>
<p>${giver} has paid for it. Nobody will ask you for money. If anyone does, it is not us.</p>
<p>If you would rather not have it, tell ${giver}, whose address is on the envelope, and it stops.</p></div>
<p class="made">${giver} wrote the other side of this page. Dear Mantel had it printed and posted. We are at ${escapeHtml(content.site)}, and a person reads what is sent to ${escapeHtml(content.support)}.</p></section>
</body></html>`
}
