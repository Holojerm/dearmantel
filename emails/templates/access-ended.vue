<!-- One boolean per reason, exactly one true. The refund and chargeback wording is
     deliberate: never argumentative. -->
<template>
  <EmailLayout heading="The gazette by post has ended">
    <EmailParagraph>
      <Raw>{{name}}</Raw>,
      <Raw>{{#canceled}}</Raw>the gazette by post you paid for has ended. Nothing more is
      charged.<Raw>{{/canceled}}</Raw>
      <Raw>{{#refunded}}</Raw>your payment for the gazette by post was refunded, so it has
      ended.<Raw>{{/refunded}}</Raw>
      <Raw>{{#chargeback}}</Raw>a chargeback was filed on a payment for the gazette by post, so it
      is stopped while that is settled.<Raw>{{/chargeback}}</Raw>
      <Raw>{{#compRevoked}}</Raw>the gazette by post on your account has
      ended.<Raw>{{/compRevoked}}</Raw>
    </EmailParagraph>
    <EmailParagraph>
      The family room, its photos and every gazette to read there stay as they are. Your letters are
      not affected. We delete the address it was posted to 45 days from now.
    </EmailParagraph>
    <EmailButton href="{{appUrl}}/rooms">Go to your family rooms</EmailButton>
    <template #footnote>
      <Raw>{{#chargeback}}</Raw>If you did not file this chargeback, reply to this email and we will
      sort it out.<Raw>{{/chargeback}}</Raw>
      <Raw>{{^chargeback}}</Raw>If this was a mistake, reply to this email and we will
      help.<Raw>{{/chargeback}}</Raw>
    </template>
  </EmailLayout>
</template>
