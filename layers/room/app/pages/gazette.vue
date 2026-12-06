<script setup lang="ts">
// The gazette by post, for someone who has never heard of Dear Mantel: the
// search page for it and the landing page its ads link to. A plain answer
// first, then who it is for, how it arrives, what it costs (only once it is
// for sale), and the questions, whose FAQPage JSON-LD is built from the list
// the page renders.
import {
  gazetteFaq,
  gazettePriceLine,
  gazetteProductSchema,
  type GazettePrices,
} from '../../shared/utils/gazette-page'

definePageMeta({
  publicPage: {
    changefreq: 'monthly',
    priority: '0.9',
    title: 'The gazette by post',
    summary:
      'A printed paper of the family’s photos, posted to a grandparent every month in an envelope from family: for the person who gathers the photos and the grandmother who would rather have post than an app.',
  },
})

const { loggedIn } = useUserSession()
const site = useSiteContext()

const { data } = await useFetch<GazettePrices>('/api/gazette/prices', {
  key: 'gazette-prices',
  default: () => ({ plans: [], furtherPlans: [] }),
})
const prices = computed<GazettePrices>(() => data.value ?? { plans: [], furtherPlans: [] })
const onSale = computed(() => prices.value.plans.length > 0)
const priceLine = computed(() => gazettePriceLine(prices.value.plans))
const furtherLine = computed(() => gazettePriceLine(prices.value.furtherPlans))
const faq = computed(() => gazetteFaq(prices.value))

const steps = [
  {
    title: 'The family puts photos in its room',
    description:
      'All month, from their phones. Each photo can carry a line saying what it is, and people can say where they are.',
  },
  {
    title: 'Someone puts the month together',
    description:
      'Usually whoever already sends the photos round. They choose the photos and their order, then read the exact pages before anything is printed.',
  },
  {
    title: 'It is printed and posted',
    description:
      'Lob prints it in colour, four pages of US Letter or more, folds it into an envelope and posts it First Class.',
  },
  {
    title: 'It arrives as post from family',
    description:
      'The return address is that of whoever posted it, never a company’s. A copy that cannot be delivered goes back to them.',
  },
]

const description =
  'A printed gazette of your family’s photos, posted to grandma every month in an envelope with your own return address. Nothing for her to install.'

useSeo({
  title: 'Printed family photo gazette, posted to grandma',
  description,
  breadcrumb: [{ name: 'The gazette by post', path: '/gazette' }],
  schema: [faqSchema(faq.value), gazetteProductSchema(site, { description, prices: prices.value })],
})
</script>

<template>
  <div class="mx-auto flex w-full max-w-2xl flex-col gap-16 pt-12 sm:gap-20 sm:pt-16">
    <header class="flex flex-col gap-6">
      <h1 class="text-4xl text-highlighted sm:text-5xl">The gazette by post</h1>
      <p class="font-serif text-xl text-default">
        A printed paper of your family’s photos, posted to Grandma every month.
      </p>
      <p class="font-serif text-lg text-toned">
        Everyone puts their photos in the family room. Once a month someone chooses the best of
        them, and the gazette goes out in an envelope with a family return address on it.
        Grandma opens her post, not an app.
      </p>
      <div class="flex flex-wrap items-center gap-3">
        <UButton :to="loggedIn ? '/rooms' : '/auth/sign-up'" size="lg">
          {{ loggedIn ? 'Open your family room' : 'Start with your family' }}
        </UButton>
        <UButton to="#questions" size="lg" color="neutral" variant="ghost">Questions</UButton>
      </div>
      <div class="flex items-end gap-6 pt-2" aria-hidden="true">
        <ArtPrint class="h-24 sm:h-32" />
        <ArtEnvelope class="play-sway w-24 -rotate-3 sm:w-32" />
        <ArtPlant class="h-20 sm:h-28" />
      </div>
    </header>

    <section class="flex flex-col gap-6">
      <h2 class="text-3xl text-highlighted">Who it is for</h2>
      <dl class="flex flex-col gap-6">
        <div class="flex flex-col gap-2 rounded-md border border-default bg-elevated p-6">
          <dt class="font-display text-xl text-highlighted">The one who sends the photos round</dt>
          <dd class="text-default">
            You already take them and pass them on. Here they go in one place, the family adds
            theirs, and once a month they leave the phone and go in the post.
          </dd>
        </div>
        <div class="flex flex-col gap-2 rounded-md border border-default bg-elevated p-6">
          <dt class="font-display text-xl text-highlighted">A grandmother who likes her post</dt>
          <dd class="text-default">
            The gazette is paper. It comes to her door, it can go on the fridge, and there is
            nothing to scroll, charge or update.
          </dd>
        </div>
      </dl>
    </section>

    <section class="flex flex-col gap-6">
      <h2 class="text-3xl text-highlighted">How it arrives</h2>
      <ol class="flex flex-col gap-6">
        <li v-for="(step, index) in steps" :key="step.title" class="flex gap-4">
          <span class="font-display text-3xl text-primary" aria-hidden="true">{{ index + 1 }}</span>
          <div class="flex flex-col gap-1">
            <h3 class="text-xl text-highlighted">{{ step.title }}</h3>
            <p class="text-default">{{ step.description }}</p>
          </div>
        </li>
      </ol>
    </section>

    <section class="band bg-muted px-4 py-12">
      <div class="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <h2 class="text-3xl text-highlighted">What it costs</h2>
        <template v-if="onSale">
          <p class="font-serif text-lg text-default">
            {{ priceLine }} for each household it is posted to.
            <template v-if="furtherLine">
              Each further household of the same family: {{ furtherLine }}.
            </template>
          </p>
          <p class="text-default">
            It renews until someone stops it, and stopping is one button with no questions. The
            family room itself is free, and so are letters.
          </p>
        </template>
        <p v-else class="font-serif text-lg text-default">
          The gazette by post is not on sale yet. The family room is free now, and its gazette can
          be read on screen every month.
        </p>
      </div>
    </section>

    <section id="questions" class="flex scroll-mt-24 flex-col gap-6">
      <h2 class="text-3xl text-highlighted">Questions</h2>
      <dl class="flex flex-col gap-6">
        <div v-for="item in faq" :key="item.question" class="flex flex-col gap-2">
          <dt class="font-display text-xl text-highlighted">{{ item.question }}</dt>
          <dd class="text-default">{{ item.answer }}</dd>
        </div>
      </dl>
      <WhoReads>
        The family room and its gazette are not end-to-end encrypted. Letters are.
        <ULink to="/how/who-reads" class="text-primary underline underline-offset-2">
          Who can read what
        </ULink>
      </WhoReads>
    </section>

    <section class="band bg-paper-cream px-4 py-16">
      <div class="mx-auto flex max-w-2xl flex-col items-center gap-6 text-center">
        <ArtPostbox class="h-24" />
        <h2 class="text-3xl text-highlighted">Start with your family</h2>
        <p class="font-serif text-lg text-default">
          Make a family, invite them, and put the first photos in the room.
          <ULink to="/how/family" class="text-primary underline underline-offset-2">
            How a family room works
          </ULink>
        </p>
        <UButton
          :to="loggedIn ? '/rooms' : '/auth/sign-up'"
          size="lg"
          color="neutral"
          variant="outline"
        >
          {{ loggedIn ? 'Open your family room' : 'Make an account' }}
        </UButton>
      </div>
    </section>
  </div>
</template>
