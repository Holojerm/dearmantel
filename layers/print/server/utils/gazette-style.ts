// The printed gazette's stylesheet and its three drawings. Print has no
// colour modes and no token layer: these are the light-mode inks of
// DESIGN.md (stone for the pen, clay for the solid) written out, because the
// document is rendered far from the app's CSS. Sizes are in inches and
// points, and gazette-layout.ts counts in the same numbers: change a size
// here and its estimate there together.

export const GAZETTE_CSS = `
@page { size: 8.5in 11in; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Inter', 'Noto Sans', sans-serif; font-size: 11.5pt; line-height: 1.45; color: #292524; }
.page { width: 8.5in; height: 11in; padding: 0.6in 0.7in 0.75in; position: relative; overflow: hidden; break-after: page; }
.page:last-child { break-after: auto; }
.display { font-family: 'Instrument Serif', 'Noto Serif', serif; font-weight: 400; }
.mono { font-family: 'JetBrains Mono', monospace; font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: #78716c; }
.panel { height: 3.25in; position: relative; }
.panel .aside { position: absolute; right: 0; top: 0.05in; width: 2.7in; text-align: right; }
.panel .aside svg.mark { width: 0.42in; height: 0.42in; }
.panel .aside .name { font-size: 20pt; line-height: 1.1; margin-top: 0.06in; }
.panel .aside p { margin-top: 0.08in; font-size: 9.5pt; color: #57534e; }
.panel .stamp { position: absolute; right: 0.05in; bottom: 0.35in; width: 1.05in; transform: rotate(4deg); }
.masthead { border-top: 2.5pt solid #292524; border-bottom: 2.5pt solid #292524; text-align: center; padding: 0.16in 0 0.2in; }
.masthead h1 { font-size: 58pt; line-height: 1; margin-top: 0.03in; }
.masthead .when { font-family: 'Instrument Serif', 'Noto Serif', serif; font-size: 15pt; color: #57534e; margin-top: 0.06in; }
h2 { font-family: 'Instrument Serif', 'Noto Serif', serif; font-weight: 400; font-size: 22pt; line-height: 1.1; margin-bottom: 0.14in; }
h2.gap, .cols + h2, .more + h2, .places + h2, .afterword + h2 { margin-top: 0.7in; }
.page > h2.gap:first-child { margin-top: 0; }
figure { margin-bottom: 0.26in; }
figure img { display: block; height: auto; margin: 0 auto; border: 0.75pt solid #d6d3d1; }
figcaption { margin-top: 0.09in; overflow-wrap: anywhere; }
figcaption .said { font-size: 11.5pt; }
figcaption .by { font-size: 9pt; color: #78716c; margin-top: 0.02in; }
.lead { margin-top: 0.24in; margin-bottom: 0; }
.lead figcaption .said { font-family: 'Instrument Serif', 'Noto Serif', serif; font-size: 17pt; line-height: 1.2; }
.lead.long figcaption .said { font-family: inherit; font-size: 11.5pt; line-height: 1.45; }
.greeting { margin-top: 0.24in; font-size: 14pt; line-height: 1.3; text-align: center; white-space: pre-line; overflow-wrap: anywhere; }
.afterword { font-size: 14pt; line-height: 1.3; white-space: pre-line; overflow-wrap: anywhere; }
.cols { display: flex; gap: 0.32in; align-items: flex-start; }
.col { width: 3.39in; flex: none; }
.places li { list-style: none; padding: 0.12in 0; border-bottom: 0.75pt solid #d6d3d1; overflow-wrap: anywhere; }
.places li:first-child { border-top: 0.75pt solid #d6d3d1; }
.places .who { font-weight: 600; }
.places .stops { font-size: 10.5pt; color: #57534e; }
.more { font-size: 10.5pt; color: #57534e; margin-top: 0.1in; }
.closing { margin-top: 0.1in; display: flex; gap: 0.35in; align-items: flex-end; }
.closing svg { width: 2.3in; flex: none; }
.closing p { font-family: 'Instrument Serif', 'Noto Serif', serif; font-size: 16pt; line-height: 1.25; }
.closing p + p { font-family: 'Inter', 'Noto Sans', sans-serif; font-size: 9.5pt; color: #78716c; margin-top: 0.1in; }
.colophon { margin-top: 0.3in; padding-top: 0.1in; border-top: 0.75pt solid #d6d3d1; text-align: center; font-size: 9.5pt; color: #57534e; }
.colophon .address { font-family: 'JetBrains Mono', monospace; font-size: 9pt; color: #292524; }
.foot { position: absolute; left: 0.7in; right: 0.7in; bottom: 0.4in; display: flex; justify-content: space-between; }
.c { fill: #db6a4b; } .b { fill: #f8d5cb; } .k { fill: #292524; } .p { fill: #fdfbf6; }
.l { fill: none; stroke: #292524; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.po { fill: #fdfbf6; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
.co { fill: #db6a4b; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
`

export const GAZETTE_ART = {
  mark: `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#c74f2f"/><g fill="#fdf5f3" transform="translate(4.8 4.8) scale(0.7)"><rect x="7" y="6" width="18" height="13" rx="1.5" opacity=".55"/><path d="M8.2 6.6h15.6L16 13.4z"/><rect x="3" y="22" width="26" height="4.5" rx="1.5"/></g></svg>`,

  /** `text` is made by the server from the issue's month ("NOV 26"), never typed by anyone. */
  stamp: (text: string) =>
    `<svg class="stamp" viewBox="0 0 120 140" aria-hidden="true"><rect x="4" y="4" width="112" height="132" class="po" stroke-dasharray="1 7" stroke-linecap="round"/><rect x="16" y="16" width="88" height="108" class="b"/><rect x="34" y="78" width="52" height="8" rx="2" class="k"/><rect x="44" y="50" width="32" height="24" rx="2" class="c"/><path d="M45 51h30L60 64z" class="p"/><text x="60" y="112" text-anchor="middle" font-family="JetBrains Mono" font-size="11" class="k">${text}</text></svg>`,

  mantel: `<svg viewBox="0 70 300 100" aria-hidden="true"><rect x="10" y="150" width="280" height="16" rx="4" class="k"/><rect x="40" y="96" width="74" height="54" rx="3" class="po"/><path d="M42 98l35 28l35-28" class="l"/><rect x="120" y="84" width="74" height="66" rx="3" class="b" stroke="#292524" stroke-width="3" transform="rotate(5 157 117)"/><path d="M222 150l6-34h34l6 34z" class="co"/><g class="l"><path d="M245 116V78M245 96q-20-4-22-22M245 90q18-6 20-24"/></g></svg>`,
}
