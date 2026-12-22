<!-- Sent by the print layer (layers/print) to the person who gave someone the
     gazette by post, when the note they wrote to go ahead of it will not be
     posted as it stands, or came back. The wording for each case is in
     server/utils/email-templates-gift.ts. It never quotes the note, and it is
     never sent to say that the note arrived. -->
<template>
  <EmailLayout heading="{{heading}}">
    <EmailParagraph><Raw>{{name}}</Raw>, <Raw>{{what}}</Raw></EmailParagraph>
    <EmailParagraph><Raw>{{next}}</Raw></EmailParagraph>
    <EmailButton href="{{url}}"><Raw>{{button}}</Raw></EmailButton>
    <template #footnote>
      We write once about each thing that goes wrong with a note, and never to say it arrived.
      Button not working? Paste this into your browser: <Raw>{{url}}</Raw>
    </template>
  </EmailLayout>
</template>
