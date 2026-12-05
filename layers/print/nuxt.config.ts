// Print: a month's gazette from the family room, on paper, posted to one
// household. The room is not encrypted, so the server lays the pages out
// itself. A printing company receives the gazette and both addresses; every
// provider sits behind `PrintProvider` (server/utils/print-provider.ts).
// Nothing here reads a letter.
import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  $meta: { name: 'print' },

  runtimeConfig: {
    print: {
      // Lob's secret key (NUXT_PRINT_LOB_KEY). Empty = nothing can be posted.
      // A key that starts `test_` proofs a gazette and prints nothing.
      lobKey: '',
      // A Cloudflare API token that may use Browser Rendering
      // (NUXT_PRINT_RENDER_TOKEN), and the account it belongs to.
      renderToken: '',
      renderAccount: '',
      // Who may post a gazette until billing decides it: comma-separated
      // account emails (NUXT_PRINT_ALLOW_EMAILS). Admins always may.
      allowEmails: '',
    },
  },

  nitro: {
    // The gazette's three faces, the same files @fontsource ships (SIL Open
    // Font License), put inside the PDF so a printer needs nothing installed.
    serverAssets: [
      {
        baseName: 'print-fonts',
        dir: fileURLToPath(new URL('./server/assets/fonts', import.meta.url)),
      },
    ],
  },
})
