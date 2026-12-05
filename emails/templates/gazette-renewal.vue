<!-- Sent by the room layer (layers/room) to the person who pays for a yearly
     gazette by post, once, about two weeks before it renews. Fixed wording:
     the day, the amount, and how to stop it. Monthly plans get none. -->
<template>
  <EmailLayout heading="The gazette by post renews on {{day}}">
    <EmailParagraph>
      <Raw>{{name}}</Raw>, the yearly gazette by post you pay
      for<Raw>{{#familyName}}</Raw> in <Raw>{{familyName}}</Raw><Raw>{{/familyName}}</Raw> renews on
      <Raw>{{day}}</Raw>. Your card is charged <Raw>{{amount}}</Raw> that day, plus tax where it
      applies, and the gazette is posted for another year.
    </EmailParagraph>
    <EmailParagraph>
      If you would rather it stopped, cancelling is one button on the gazette page of your family
      room. It then ends on <Raw>{{day}}</Raw> and nothing more is charged. There are no questions
      and no offers.
    </EmailParagraph>
    <EmailButton href="{{url}}">Open the gazette page</EmailButton>
    <template #footnote>
      Button not working? Paste this into your browser: <Raw>{{url}}</Raw>
      <br /><br />
      We send this once before each yearly renewal, and nothing before a monthly one.
    </template>
  </EmailLayout>
</template>
