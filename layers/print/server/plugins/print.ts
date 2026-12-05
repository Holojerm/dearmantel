import { registerPrintExtensions } from '../utils/print-extensions'
import { printStore } from '../utils/print-runtime'

export default defineNitroPlugin(() => {
  registerPrintExtensions(printStore)
})
