<!-- Sent by the keys layer (layers/keys) to every keeper of a mantel when its
     recovery code is replaced, by itself or with the mantel's key. Fixed
     wording. It names the mantel and nobody else. -->
<template>
  <EmailLayout heading="The recovery code for {{mantelName}} was replaced">
    <EmailParagraph>
      A keeper of <Raw>{{mantelName}}</Raw>'s mantel made another recovery code for it. The code
      printed before no longer opens anything. The letters are as they were, and you still keep the
      mantel.
    </EmailParagraph>
    <EmailParagraph>
      If you expected this, ask whoever made the code for a copy to print. If nobody you keep the
      mantel with made it, open the mantel and replace the code again: any keeper can.
    </EmailParagraph>
    <EmailButton href="{{url}}">Open the mantel</EmailButton>
    <template #footnote>
      Button not working? Paste this into your browser: <Raw>{{url}}</Raw>
    </template>
  </EmailLayout>
</template>
