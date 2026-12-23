// The spec needs no environment; only its rows cleared afterwards. The database
// is put in WAL mode by layers/print's own setup.
import type { LayerE2e } from '../../../../test/e2e/layers'

export default {
  globalTeardown: ['./global-teardown.ts'],
} satisfies LayerE2e
