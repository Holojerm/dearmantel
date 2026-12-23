<script setup lang="ts">
// The part of the privacy page about somebody's stories. The person it matters
// to most may have no account and never read another page here, so it says what
// happens to a voice in the order she would ask.
import {
  STORY_AWAY_DAYS,
  STORY_DEVICE_DAYS,
  STORY_NOBODY_DAYS,
  STORY_OPEN_DAYS,
} from '../../../shared/utils/story-types'
</script>

<template>
  <section class="flex flex-col gap-3">
    <h2 class="text-2xl text-highlighted">Stories somebody tells</h2>
    <p>
      <strong class="text-highlighted">They are not encrypted like your letters.</strong> A family
      can have a question printed each month for one of them, and keep the answers: a recording of
      their voice, a photo of a page they wrote, or typed words. Everyone in that family can hear
      and read them, and our servers could too. The page says so before every recording.
    </p>
    <p>
      <strong class="text-highlighted">Answering without an account.</strong> The code printed with
      the question opens that question and a way to answer it, and nothing the family has said or
      shown. We ask for no name, email address or phone number there, and nothing on that page is
      measured. The phone or tablet keeps a key for {{ STORY_DEVICE_DAYS }} days, so that whoever
      answered on it can hear it and take it back.
    </p>
    <p>
      <strong class="text-highlighted">Before it is given.</strong> Nobody in the family hears a
      recording until the person has pressed “Give it to the family”. One that is never given is
      deleted after {{ STORY_OPEN_DAYS }} days.
    </p>
    <p>
      <strong class="text-highlighted">Taking it back.</strong> The person who told it can take it
      back, and then the family cannot see that it was there. Anyone in the family can take an
      answer away too. Either can be undone for {{ STORY_AWAY_DAYS }} days, and then it is deleted
      for good. Someone with an account finds what they told at
      <ULink to="/told" class="text-primary underline underline-offset-2">their own stories</ULink>,
      after leaving a family too. Without one, it is done on the phone or tablet they used, within
      {{ STORY_DEVICE_DAYS }} days, or by anyone in the family.
    </p>
    <p>
      <strong class="text-highlighted">What a voice is used for.</strong> To be heard by the family.
      It is never used to make another voice, and never given to anyone to train a machine on. The
      words are written down by people in the family. If that ever changes, this page changes first.
    </p>
    <p>
      <strong class="text-highlighted">How long.</strong> Answers are kept until someone takes them
      away, whether or not anybody still pays for a gazette. If the person who told them dies,
      nothing changes for the family. If they have an account and delete it, everything they told as
      themself is deleted. If everybody leaves a family, its stories are deleted
      {{ STORY_NOBODY_DAYS }} days later. Anyone in the family can keep a copy of every recording,
      page and word on their own device.
    </p>
    <p>
      <strong class="text-highlighted">On paper.</strong> The question, the person's first name and
      their code are printed at the end of the gazette by Lob, the company that prints it. Whoever
      posts the gazette sees that page first. A book of the answers can be laid out here and saved.
      No printer is given one.
    </p>
  </section>
</template>
