<!-- `ends` is a preformatted date or absent, so the sentence simply loses its clause. -->
<template>
  <EmailLayout heading="The gazette by post is paid for">
    <EmailParagraph>
      Thank you, <Raw>{{name}}</Raw>. Each month's gazette will be printed and posted to the address
      you gave at checkout<Raw>{{#ends}}</Raw>. It is paid until
      <Raw>{{ends}}</Raw><Raw>{{/ends}}</Raw>.
    </EmailParagraph>
    <EmailParagraph>
      The family room's gazette page shows whether it renews, and has one button to cancel it or to
      turn renewal on. Stripe sends the receipt in a separate email.
    </EmailParagraph>
    <EmailButton href="{{appUrl}}/rooms">Go to your family rooms</EmailButton>
    <template #footnote>Questions about the charge? Reply to this email.</template>
  </EmailLayout>
</template>
