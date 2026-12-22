// Writing down a long recording takes an hour, and a page typed by someone of
// 85 longer still. Nothing typed is lost to a wrong press without being asked.

/** `unsaved` says whether something typed would be lost. Returns the question, for a button that drops it. */
export function useUnsaved(unsaved: () => boolean) {
  const mayLeave = () => !unsaved() || confirm('What you typed is not saved. Leave without it?')
  if (import.meta.client) {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved()) event.preventDefault()
    }
    const stop = useRouter().beforeEach((to, from) => to.path === from.path || mayLeave())
    onMounted(() => window.addEventListener('beforeunload', warn))
    onBeforeUnmount(() => {
      window.removeEventListener('beforeunload', warn)
      stop()
    })
  }
  return mayLeave
}
