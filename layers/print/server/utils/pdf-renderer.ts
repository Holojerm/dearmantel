// HTML in, PDF out, by Cloudflare Browser Rendering's PDF endpoint: a real
// Chromium prints the page, so the fonts are embedded and the photos keep
// their resolution. The document carries everything it needs and scripts are
// off, so the browser fetches nothing.

export interface PdfRenderConfig {
  account: string
  token: string
}

export class PdfRenderError extends Error {
  constructor(
    readonly code: 'unconfigured' | 'busy' | 'failed',
    detail = '',
  ) {
    super(`pdf render ${code}${detail ? `: ${detail}` : ''}`)
  }
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46] // %PDF

export async function renderPdf(
  html: string,
  config: PdfRenderConfig,
  fetcher: typeof fetch = fetch,
): Promise<Uint8Array> {
  if (!config.account || !config.token) throw new PdfRenderError('unconfigured')
  const response = await fetcher(
    `https://api.cloudflare.com/client/v4/accounts/${config.account}/browser-run/pdf`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        html,
        setJavaScriptEnabled: false,
        gotoOptions: { waitUntil: 'load' },
        pdfOptions: {
          format: 'letter',
          preferCSSPageSize: true,
          printBackground: true,
          margin: { top: '0', right: '0', bottom: '0', left: '0' },
        },
      }),
    },
  ).catch(() => null)
  if (!response) throw new PdfRenderError('failed', 'unreachable')
  if (response.status === 429) throw new PdfRenderError('busy')
  if (!response.ok) throw new PdfRenderError('failed', `http ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!PDF_MAGIC.every((byte, index) => bytes[index] === byte)) {
    throw new PdfRenderError('failed', 'not a pdf')
  }
  return bytes
}

const PAGE_MARK = [...'/Type /Page'].map((char) => char.charCodeAt(0))

/** Pages in a PDF as Chromium writes one: each page object says `/Type /Page`. */
export function pdfPageCount(bytes: Uint8Array): number {
  let count = 0
  for (let at = 0; at <= bytes.length - PAGE_MARK.length; at += 1) {
    if (bytes[at] !== PAGE_MARK[0]) continue
    if (!PAGE_MARK.every((byte, offset) => bytes[at + offset] === byte)) continue
    // `/Type /Pages` is the tree they hang from, not a page.
    if (bytes[at + PAGE_MARK.length] !== 0x73) count += 1
  }
  return count
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  }
  return btoa(binary)
}
