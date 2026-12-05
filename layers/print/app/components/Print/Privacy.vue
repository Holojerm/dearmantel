<script setup lang="ts">
// The part of the privacy page that is about gazettes on paper: the one time
// something from a family room, and a postal address, goes to another company.
// Keep it true when print-extensions.ts or the printer changes.
</script>

<template>
  <section class="flex flex-col gap-3">
    <h2 class="text-2xl text-highlighted">A gazette on paper</h2>
    <p>
      <strong class="text-highlighted">Who prints it.</strong> A month's gazette can be printed and
      posted to a household. When you post one, the photos and captions you chose, where people said
      they were, the household's name and address and your own name and address go to Lob (lob.com),
      a printing company in the United States. Lob prints it and gives it to the US Postal Service,
      and keeps its own record under its own policy. Nothing goes to Lob before the step that says
      so. Before that, the pages are laid out for the proof by a browser run by Cloudflare, which
      hosts this app; it gets the gazette and not the addresses.
    </p>
    <p>
      <strong class="text-highlighted">Addresses.</strong> We keep the addresses you type: the
      households you post to and your own return address. Only you can see them, not the rest of the
      family. We check each one with the post office through Lob. An address is deleted when you
      remove it, ninety days after you last posted with it, and when you delete your account.
    </p>
    <p>
      <strong class="text-highlighted">The proof and the record.</strong> The proof is a file with
      the photos in it. It is deleted as soon as the gazette is posted, and after a day if it is
      not. What we keep of a posted gazette is which family and month it was, how many pages, when
      it went to the printer and the printer's reference for it, with a code made from the address
      so the same issue is not posted there twice. The address cannot be read back from the code.
      The record holds no photo, caption or address, and it stays, without your name, if you delete
      your account.
    </p>
  </section>
</template>
