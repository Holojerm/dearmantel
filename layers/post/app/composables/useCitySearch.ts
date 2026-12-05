// Finding a city in the list as someone types (`/api/post/cities`). Only the
// answer to the latest query is shown, however the requests come back.
import type { CityOption } from './usePostalProfile'

/** A city as the list shows it: "Portland, Oregon, United States". */
export const cityPlace = (city: Pick<CityOption, 'name' | 'region' | 'country'>) =>
  [city.name, city.region, city.country].filter(Boolean).join(', ')

/**
 * `chosen`, when given, is a city picked into the box itself: typing anything
 * else drops it, and while it stands nothing is searched.
 */
export function useCitySearch(chosen?: Ref<CityOption | null>) {
  const query = ref('')
  const options = ref<CityOption[]>([])

  let latest = 0
  watch(query, async (text) => {
    const request = (latest += 1)
    if (chosen?.value && text !== cityPlace(chosen.value)) chosen.value = null
    if (chosen?.value || text.trim().length < 2) {
      options.value = []
      return
    }
    const found = await $fetch<{ cities: CityOption[] }>('/api/post/cities', {
      query: { q: text },
    })
    if (request === latest) options.value = found.cities
  })

  function clear() {
    query.value = ''
    options.value = []
  }

  return { query, options, clear }
}
