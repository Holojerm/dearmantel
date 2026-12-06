// A test key, so the address step reaches no printer, and no renderer: the
// spec stops where the proof would be made.
import type { LayerE2e } from '../../../../test/e2e/layers'

export default {
  env: { NUXT_PRINT_LOB_KEY: 'test_e2e', NUXT_PRINT_RENDER_TOKEN: '' },
  globalSetup: ['./global-setup.ts'],
  globalTeardown: ['./global-teardown.ts'],
} satisfies LayerE2e
