/**
 * A busy flag, a failure message and a runner, for an action whose failure is
 * said beside it (`<FailureAlert :message="failure" />`). The inline sibling
 * of `useAsyncAction`, which toasts. `run` clears the last failure, and
 * resolves true when `work` finished and false when it threw, so a caller
 * needs no try/catch of its own.
 */
export function useInlineAction() {
  const busy = ref(false)
  const failure = ref<string | null>(null)

  async function run(
    work: () => Promise<unknown>,
    fallback = 'That did not work. Try again.',
  ): Promise<boolean> {
    busy.value = true
    failure.value = null
    try {
      await work()
      return true
    } catch (error) {
      failure.value = apiErrorMessage(error, fallback)
      return false
    } finally {
      busy.value = false
    }
  }

  return { busy, failure, run }
}
