<!-- Sent by the room layer (layers/room) to the person who pays for a
     household's gazette by post when another member of the family has taken
     over paying. Fixed wording: who, from which day, that nothing more is
     charged and nothing refunded, and the one step that undoes it. -->
<template>
  <EmailLayout heading="{{by}} pays for the gazette by post from {{day}}">
    <EmailParagraph>
      <Raw>{{name}}</Raw>, <Raw>{{by}}</Raw> has taken over paying for the gazette posted to
      <Raw>{{recipient}}</Raw><Raw>{{#familyName}}</Raw> from the room of
      <Raw>{{familyName}}</Raw><Raw>{{/familyName}}</Raw>. It changes hands on <Raw>{{day}}</Raw>,
      the day what you have paid for runs out.
    </EmailParagraph>
    <EmailParagraph>
      Your card is not charged again, and nothing is refunded: the gazette comes on what you paid
      until <Raw>{{day}}</Raw>, and from then <Raw>{{by}}</Raw> pays. The household and its address
      stay as they are. From that day <Raw>{{by}}</Raw> can see the address, as whoever pays does.
    </EmailParagraph>
    <EmailParagraph>
      If this is not what you want, "Keep paying for it myself" on the gazette page undoes it in
      one step, any day before <Raw>{{day}}</Raw>.
    </EmailParagraph>
    <EmailButton href="{{url}}">Open the gazette page</EmailButton>
    <template #footnote>
      Button not working? Paste this into your browser: <Raw>{{url}}</Raw>
    </template>
  </EmailLayout>
</template>
