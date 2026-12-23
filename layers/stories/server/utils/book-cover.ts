// The cover as one sheet: back, spine, front, and the paper that folds round
// the boards. Clay from edge to edge, the title in the colour of paper, and one
// drawing: an armchair by a mantel, with nobody in it. No picture of a person
// is ever drawn.

import {
  bookCoverSize,
  bookSpineHasText,
  bookSpineWidth,
  type BookSpec,
} from '../../shared/utils/book-spec'
import type { BookContent } from '../../shared/utils/book-types'
import { bookFamily, bookQuotes, bookYears } from './book-html'

import { escapeHtml, fontFaces, inches } from '#layers/print/server/utils/print-faces'

// Two inks, clay and black, on paper: here the clay is the ground, so the
// lighter shapes are the paper showing through and the same clay printed thin.
const CHAIR = `<svg viewBox="0 0 640 392" aria-hidden="true">
<path d="M4 380H636" class="l"/>
<rect x="356" y="132" width="250" height="248" class="po"/>
<path d="M356 166H606" class="l"/>
<path d="M412 380V262q0-52 69-52t69 52V380z" class="k"/>
<path d="M452 362q-8-34 14-56q2 14 10 18q0-26 18-42q0 24 14 40q12 16 4 40z" class="c"/>
<path d="M472 362q-4-16 8-30q10 12 8 30z" class="b"/>
<path d="M436 366H528" class="s"/>
<path d="M446 374v-8M518 374v-8" class="s"/>
<rect x="334" y="114" width="294" height="18" rx="4" class="k"/>
<rect x="362" y="60" width="74" height="54" rx="3" class="po"/>
<path d="M364 62l35 28l35-28" class="l"/>
<rect x="444" y="48" width="74" height="64" rx="3" class="bo" transform="rotate(4 481 80)"/>
<path d="M554 114l6-34h34l6 34z" class="co"/>
<path d="M577 80V42M577 60q-20-4-22-22M577 54q18-6 20-24" class="l"/>
<path d="M66 372l5-26M264 372l-5-26" class="w"/>
<path d="M62 300V150q0-56 60-56h86q60 0 60 56V300z" class="bo"/>
<path d="M165 116V236" class="l"/>
<path d="M88 262q0-22 22-22h110q22 0 22 22v32H88z" class="po"/>
<rect x="66" y="288" width="198" height="62" class="bo"/>
<path d="M30 236q0-26 28-26t28 26V350H40q-10 0-10-10z" class="bo"/>
<path d="M244 236q0-26 28-26t28 26V340q0 10-10 10H244z" class="bo"/>
<path d="M46 238q0-11 12-11t12 11q0 10-10 10M284 238q0-11-12-11t-12 11q0 10 10 10" class="l"/>
<path d="M118 244l14-54q2-6 8-5l62 16q6 2 5 8l-10 38z" class="co"/>
<path d="M150 208l36 9M146 222l36 9" class="l"/>
<path d="M256 186h30v10q0 13-13 13h-4q-13 0-13-13z" class="po"/>
<path d="M286 190q11 0 9 8t-12 5" class="l"/>
</svg>`

export function coverHtml(
  content: BookContent,
  spec: BookSpec,
  fonts: Record<string, string>,
  pages: number,
): string {
  const { board, wrap, safe, hinge, spineText } = spec.cover
  const size = bookCoverSize(spec, pages)
  const spine = bookSpineWidth(spec, pages)
  const title = escapeHtml(bookQuotes(content.title))
  const front = wrap + board.width + spine
  const edge = Math.max(safe, 0.7)
  const room = board.width - hinge - edge - 0.2
  const long = content.title.length
  const points = long > 60 ? 44 : long > 40 ? 56 : long > 24 ? 78 : 104
  const spinePoints = Math.min(18, (spine - 2 * spineText.clear) * 72 * 0.72)

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>${fontFaces(fonts, ['Instrument Serif', 'Inter'])}
@page { size: ${inches(size.width)} ${inches(size.height)}; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Inter', 'Noto Sans', sans-serif; font-size: 11pt; line-height: 16pt; color: #fdfbf6; }
.sheet { position: relative; width: ${inches(size.width)}; height: ${inches(size.height)}; background: #c74f2f; overflow: hidden; }
.sheet > * { position: absolute; }
.display { font-family: 'Instrument Serif', 'Noto Serif', serif; font-weight: 400; letter-spacing: -0.015em; }
h1 { text-wrap: balance; overflow-wrap: anywhere; }
.spine { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center; transform-origin: 0 0; transform: rotate(90deg); }
.b { fill: #f8d5cb; } .c { fill: #db6a4b; } .k { fill: #292524; } 
.s { fill: none; stroke: #fdfbf6; stroke-width: 3; stroke-linecap: round; }
.w { fill: none; stroke: #292524; stroke-width: 9; stroke-linecap: round; }
.l { fill: none; stroke: #292524; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.po { fill: #fdfbf6; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
.bo { fill: #f8d5cb; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
.co { fill: #db6a4b; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
</style></head><body><div class="sheet">
<h1 class="display" style="left:${inches(front + hinge + 0.2)};top:${inches(wrap + 0.85)};width:${inches(room)};font-size:${points}pt;line-height:1">${title}</h1>
<div style="left:${inches(front + hinge)};bottom:${inches(wrap + Math.max(safe, 0.6))};width:${inches(board.width - hinge - Math.max(safe, 0.35))}">${CHAIR}</div>
${
  bookSpineHasText(spec, pages)
    ? `<div class="spine display" style="left:${inches(wrap + board.width + spine)};top:${inches(wrap + 0.9)};width:${inches(board.height - 1.8)};height:${inches(spine)};line-height:${inches(spine)};font-size:${spinePoints.toFixed(1)}pt;letter-spacing:0.01em">${title}</div>`
    : ''
}
<div style="left:${inches(wrap + edge)};bottom:${inches(wrap + edge)};width:${inches(room)}">
<p>Asked by ${escapeHtml(bookQuotes(bookFamily(content.familyName)))}, ${bookYears(content)}</p></div>
</div></body></html>`
}
