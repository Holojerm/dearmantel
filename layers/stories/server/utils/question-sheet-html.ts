// The question printed at the end of a gazette: one leaf. It is read by a
// person who may be 85 and see badly, in a chair, with nobody there to explain
// it. The question is as large as a headline and has the front to itself, with
// lines to write on. The other side says how to answer, in the order we believe
// in: to somebody, alone with a tablet, or on paper. It asks for no money and
// says so, because post that wants something is what they were warned about.
//
// It borrows the gazette's page, faces and inks (layers/print gazette-style.ts).

import { roomIssueLabel } from '#layers/room/shared/utils/room-issue'
import { escapeHtml } from '#layers/print/server/utils/print-faces'

import { squareCodeSvg } from '../../shared/utils/square-code'
import { printStoryCode } from '../../shared/utils/story-code'

export interface QuestionSheetContent {
  name: string
  familyName: string
  issueId: string
  question: string
  help: string | null
  askedBy: string | null
  code: string
  /** As it is typed: "dearmantel.com". */
  site: string
}

/** More than this is set smaller, so that there is still room to write. */
const LONG_QUESTION = 110
/** As many lines as could be needed. Those past the foot of the page are cut off. */
const LINES = 16

export const QUESTION_SHEET_CSS = `
.asks { height: 9.65in; display: flex; flex-direction: column; }
.asks .for { font-size: 24pt; line-height: 1.1; padding-bottom: 0.14in; border-bottom: 2.5pt solid #292524; }
.asks .question { font-size: 42pt; line-height: 1.1; margin-top: 0.3in; overflow-wrap: anywhere; }
.asks .question.long { font-size: 32pt; line-height: 1.14; }
.asks .help { font-size: 18pt; line-height: 1.35; margin-top: 0.16in; }
.asks .by { font-size: 15pt; margin-top: 0.1in; color: #57534e; }
.asks .lines { flex: 1; overflow: hidden; margin-top: 0.1in; }
.asks .lines i { display: block; height: 0.52in; border-bottom: 0.75pt solid #a8a29e; }
.asks .over { font-size: 15pt; margin-top: 0.2in; display: flex; justify-content: space-between; }
.ways h2 { font-size: 34pt; margin-bottom: 0.1in; }
.ways ol { list-style: none; }
.ways li { padding: 0.2in 0; border-top: 0.75pt solid #d6d3d1; font-size: 16pt; line-height: 1.4; }
.ways li strong { display: block; font-size: 20pt; font-weight: 600; line-height: 1.3; }
.ways .code { display: flex; gap: 0.35in; align-items: center; margin-top: 0.12in; }
.ways .code svg.square { width: 1.7in; height: 1.7in; flex: none; }
.ways .code .site { font-size: 22pt; font-weight: 600; line-height: 1.3; }
.ways .code .typed { font-family: 'JetBrains Mono', monospace; font-size: 32pt; line-height: 1.3; letter-spacing: 0.04em; white-space: nowrap; }
.ways .last { border-top: 2.5pt solid #292524; margin-top: 0.05in; padding-top: 0.18in; font-size: 15pt; line-height: 1.4; }
.ways .last p + p { margin-top: 0.1in; }
`

export function questionSheetPages(content: QuestionSheetContent): [string, string] {
  const name = escapeHtml(content.name)
  const family = escapeHtml(content.familyName)
  const month = roomIssueLabel(content.issueId)
  const long = content.question.length > LONG_QUESTION ? ' long' : ''
  const address = `https://${content.site}/tell#${content.code}.${content.issueId}`
  return [
    `<div class="asks"><p class="for display">A question for ${name}</p>
<p class="question display${long}">${escapeHtml(content.question)}</p>
${content.help ? `<p class="help">${escapeHtml(content.help)}</p>` : ''}
${content.askedBy ? `<p class="by">Asked by ${escapeHtml(content.askedBy)}</p>` : ''}
<div class="lines">${'<i></i>'.repeat(LINES)}</div>
<p class="over"><span>${month}</span><span>Three ways to answer are on the back.</span></p></div>`,
    `<div class="ways"><h2>Three ways to answer</h2><ol>
<li><strong>1. Tell somebody in the family.</strong>The next time one of them is with you, say you would like to answer. They can record you with their phone.</li>
<li><strong>2. Say it by yourself.</strong>Point the camera of a phone or tablet at the square. Or type the address, and then the code.
<div class="code">${squareCodeSvg(address, 'The way to the question')}<div><p>The address</p><p class="site">${escapeHtml(content.site)}/tell</p><p>The code</p><p class="typed">${printStoryCode(content.code)}</p></div></div></li>
<li><strong>3. Write it down.</strong>There is room on the other side. Use more paper if you like. Give it to one of the family, or post it to the address on the envelope.</li></ol>
<div class="last"><p>You can tell them about something else instead. If you would rather not answer, leave it. If you want no more questions, tell anyone in the family, and no more will come.</p>
<p>Everyone in ${family} can hear and read what you answer. It is not encrypted, so the people who run Dear Mantel could too. Nobody will ask you for money or a password.</p></div></div>`,
  ]
}
