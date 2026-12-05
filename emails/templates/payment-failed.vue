<template>
  <EmailLayout heading="A payment did not go through">
    <EmailParagraph>
      <Raw>{{name}}</Raw>, the last payment for the gazette by post was declined.
    </EmailParagraph>
    <EmailParagraph>
      Stripe will try the card again over the next few days. If it keeps failing, the gazette stops
      being posted. Nothing else in your family room changes, and your letters are not affected.
    </EmailParagraph>
    <EmailButton href="{{appUrl}}/rooms">Go to your family rooms</EmailButton>
    <template #footnote>If you meant to stop it, you can ignore this. It ends on its own.</template>
  </EmailLayout>
</template>
