<!-- Sent by the room layer (layers/room) when a takeover of a household's
     gazette by post is called off before its day, to whichever of the two
     people did not call it off. Exactly one of `stays`, `kept` and `ended` is
     true. `stays` goes to the person who was paying, with exactly one of
     `renews` and `ends`: whether their own subscription renews again or ends
     as they had chosen. -->
<template>
  <EmailLayout heading="{{heading}}">
    <EmailParagraph>
      <Raw>{{name}}</Raw>,
      <Raw>{{#stays}}</Raw><Raw>{{other}}</Raw> is no longer taking over paying for the gazette
      posted to <Raw>{{recipient}}</Raw>. It stays with you.<Raw>{{/stays}}</Raw>
      <Raw>{{#kept}}</Raw><Raw>{{other}}</Raw> keeps paying for the gazette posted to
      <Raw>{{recipient}}</Raw>, so you do not take it over. Your card is not
      charged.<Raw>{{/kept}}</Raw>
      <Raw>{{#ended}}</Raw>the gazette posted to <Raw>{{recipient}}</Raw> ended before
      <Raw>{{day}}</Raw>, so there is nothing to take over. Your card is not
      charged.<Raw>{{/ended}}</Raw>
      <Raw>{{#renews}}</Raw>It renews on <Raw>{{day}}</Raw> and your card is charged that day, as
      before. Cancelling is one button on the gazette page.<Raw>{{/renews}}</Raw>
      <Raw>{{#ends}}</Raw>It ends on <Raw>{{day}}</Raw>, as you had chosen, and nothing more is
      charged.<Raw>{{/ends}}</Raw>
    </EmailParagraph>
    <EmailButton href="{{url}}">Open the gazette page</EmailButton>
    <template #footnote>
      Button not working? Paste this into your browser: <Raw>{{url}}</Raw>
    </template>
  </EmailLayout>
</template>
