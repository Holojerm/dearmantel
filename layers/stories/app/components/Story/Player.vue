<script setup lang="ts">
// Plays one answer: all its parts, one after another, as one recording. Its own
// controls, since a browser's are small, and cannot tell how long a recording
// from a phone is until it has played.
import { clockTime } from '../../utils/story-time'

const props = defineProps<{
  parts: readonly { id: string; seconds: number }[]
  /** Where the parts are: '<base>/<answer>/parts'. */
  src: string
  /** For the page where somebody tells something. */
  big?: boolean
}>()
/** Where it is: which part, and how many seconds into it. Null while it is not playing. */
const emit = defineEmits<{ at: [place: { part: number; seconds: number } | null] }>()

const audio = useTemplateRef<HTMLAudioElement>('audio')
const part = ref(0)
const inPart = ref(0)
const playing = ref(false)
const waiting = ref(false)
const failed = ref(false)
let target: number | null = null

const total = computed(() => props.parts.reduce((sum, one) => sum + one.seconds, 0))
const before = (index: number) =>
  props.parts.slice(0, index).reduce((sum, one) => sum + one.seconds, 0)
const place = computed(() => Math.min(total.value, before(part.value) + inPart.value))
const url = computed(() => `${props.src}/${props.parts[part.value]?.id}`)

async function play() {
  const element = audio.value
  if (!element) return
  failed.value = false
  waiting.value = true
  try {
    await element.play()
  } catch (error) {
    // Pressed again before it began: not a failure.
    if ((error as { name?: string }).name !== 'AbortError') failed.value = true
    playing.value = false
  } finally {
    waiting.value = false
  }
}
const pause = () => audio.value?.pause()

async function playFrom(index: number, seconds: number, start = true) {
  if (!props.parts[index]) return
  target = seconds
  inPart.value = seconds
  if (index === part.value) seek()
  else {
    part.value = index
    // The element has to have the other file before it is told to play it.
    await nextTick()
    audio.value?.load()
  }
  if (start) await play()
}
function seek() {
  const element = audio.value
  if (!element || target === null || element.readyState < 1) return
  element.currentTime = target
  target = null
}
function move(to: number | undefined) {
  let left = Math.max(0, Math.min(to ?? 0, total.value))
  let index = 0
  while (index < props.parts.length - 1 && left >= props.parts[index]!.seconds) {
    left -= props.parts[index]!.seconds
    index += 1
  }
  void playFrom(index, left, playing.value)
}
function onTime() {
  if (target !== null || !audio.value) return
  inPart.value = audio.value.currentTime
  if (playing.value) emit('at', { part: part.value, seconds: inPart.value })
}
function onEnded() {
  if (part.value < props.parts.length - 1) return void playFrom(part.value + 1, 0)
  playing.value = false
  emit('at', null)
  void playFrom(0, 0, false)
}
function onPause() {
  // Between two parts it only seems to stop.
  if (!audio.value?.ended) playing.value = false
}
onBeforeUnmount(pause)
defineExpose({ playFrom, pause })
</script>

<template>
  <div class="flex flex-col gap-2">
    <audio
      ref="audio"
      :src="url"
      preload="none"
      @loadedmetadata="seek"
      @timeupdate="onTime"
      @playing="playing = true"
      @pause="onPause"
      @ended="onEnded"
      @error="failed = true"
    />
    <StoryBigButton
      v-if="big"
      plain
      :icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
      :loading="waiting"
      @press="playing ? pause() : play()"
    >
      {{ playing ? 'Stop' : 'Hear it' }}
    </StoryBigButton>
    <div v-else class="flex items-center gap-4">
      <UButton
        color="neutral"
        variant="outline"
        size="lg"
        class="min-touch shrink-0"
        :icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
        :loading="waiting"
        :aria-label="playing ? 'Stop' : 'Hear it'"
        @click="playing ? pause() : play()"
      />
      <USlider
        :model-value="place"
        :min="0"
        :max="Math.max(1, total)"
        :step="1"
        color="neutral"
        aria-label="Where in the recording"
        class="grow"
        @update:model-value="move"
      />
      <span class="shrink-0 font-mono text-sm text-muted tabular-nums">
        {{ clockTime(place) }} / {{ clockTime(total) }}
      </span>
    </div>
    <p v-if="failed" role="alert" :class="big ? 'text-2xl' : 'text-sm text-error'">
      It could not be played just now. Try again.
    </p>
  </div>
</template>
