<script setup lang="ts">
// The part of the privacy page that is about gazettes on paper: the one time
// something from a family room, and a postal address, goes to another company.
// Keep it true when print-extensions.ts or the printer changes.
import { GIFT_SETTLED_DAYS, GIFT_UNPAID_DAYS } from '../../../shared/utils/gift-types'
</script>

<template>
  <section class="flex flex-col gap-3">
    <h2 class="text-2xl text-highlighted">A gazette on paper</h2>
    <p>
      <strong class="text-highlighted">Who prints it.</strong> A month's gazette can be printed and
      posted to someone in the family. When you post one, the photos and captions you chose, where
      people said they were, their name and address and your own name and address go to Lob
      (lob.com), a printing company in the United States. Lob prints it and gives it to the US
      Postal Service, and keeps its own record under its own policy. Nothing goes to Lob before the
      step that says so. Before that, the pages are laid out for the proof by a browser run by
      Cloudflare, which hosts this app; it gets the gazette and not the addresses.
    </p>
    <p>
      <strong class="text-highlighted">Addresses.</strong> Each person keeps one address with us: it
      is where a gazette paid for them goes, and the return address on one they post. You may type
      yours, or someone in your family who pays for your gazette may, when you have none. You can
      change or remove one typed for you at any time. Until you save an address yourself, whoever
      pays can see the one they typed and correct it; from then on only you can see it or change it.
      The rest of the family sees only the state it is in. We check each one with the post office
      through Lob, and Lob gets it when a gazette is posted to you or from you. Your address is
      deleted when you remove it, when you delete your account, and ninety days after it was last
      saved or posted with, unless a gazette by post is paid for you and has not ended.
    </p>
    <p>
      <strong class="text-highlighted">The proof and the record.</strong> The proof is a file with
      the photos in it. It is deleted as soon as the gazette is posted, and after a day if it is
      not. What we keep of a posted gazette is which family and month it was, who in the family it
      went to, how many pages, when it went to the printer and the printer's reference for it, with
      a code made from the address so the same issue is not posted there twice. The address cannot
      be read back from the code. The record holds no photo, caption or address, and it stays,
      without your name, if you delete your account.
    </p>
    <p>
      <strong class="text-highlighted">Someone who has no account.</strong> You can have the gazette
      posted to someone who is not on Dear Mantel. We keep the name you give them and the address
      you type, and use both for that and nothing else. You and whoever pays for it see the address;
      the rest of the family sees the name and the state. If nobody pays, both are deleted within
      days, and otherwise when the gazette by post has ended and its record is deleted. Tell them
      you gave us their address. If they would rather have no post from us, they can write to us,
      and nothing more goes to that address from anyone: we keep a code made from it, not the
      address.
    </p>
    <p>
      <strong class="text-highlighted">A note ahead of the gazette.</strong> When you give someone
      the gazette you can have a note of your own printed and posted first. It is not one of your
      letters and it is not encrypted: we could read it, Cloudflare lays out its pages, and Lob
      prints it and gets both addresses. Nobody else in your family sees it here. Your words and the
      pages are deleted when the printer takes the note, {{ GIFT_UNPAID_DAYS }} days after you last
      touched it if the gazette is not paid for, and {{ GIFT_SETTLED_DAYS }} days after you stop it
      if it is. One you have paid for and never said yes to is kept until you do, or until the
      gazette has ended.
    </p>
  </section>
</template>
