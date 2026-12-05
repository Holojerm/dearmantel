<!-- Sent by the room layer (layers/room) when the person who pays for a
     household's gazette by post asks another member of the family to pay for
     it instead. Fixed wording: who asks, the day paying would change hands,
     and that doing nothing changes nothing. The price is on the page, where
     it is worked out for whoever is signed in. -->
<template>
  <EmailLayout heading="{{from}} asks you to pay for a gazette by post">
    <EmailParagraph>
      <Raw>{{name}}</Raw>, <Raw>{{from}}</Raw> pays for the gazette posted to
      <Raw>{{recipient}}</Raw><Raw>{{#familyName}}</Raw> from the room of
      <Raw>{{familyName}}</Raw><Raw>{{/familyName}}</Raw>, and asks whether you would pay for it
      from now on.
    </EmailParagraph>
    <EmailParagraph>
      If you say yes, you pay from <Raw>{{day}}</Raw>, the day what <Raw>{{from}}</Raw> has paid for
      runs out. Nothing is charged before that day, and nobody pays twice. It is still posted to
      <Raw>{{recipient}}</Raw>'s own address. The page says what it costs before you pay.
    </EmailParagraph>
    <EmailParagraph>
      If you would rather not, do nothing. <Raw>{{from}}</Raw> keeps paying.
    </EmailParagraph>
    <EmailButton href="{{url}}">Pay for this myself</EmailButton>
    <template #footnote>
      Button not working? Paste this into your browser: <Raw>{{url}}</Raw>
      <br /><br />
      We send this only when the person who pays asks us to.
    </template>
  </EmailLayout>
</template>
