<!-- Sent by the keys layer (layers/keys) to an account's owner when the copy of
     their key locked under their password or recovery code is replaced. Fixed
     wording: which of the two it was, and a link that needs a session. -->
<template>
  <EmailLayout heading="Your {{secret}} was changed">
    <EmailParagraph>
      The key to your letters is kept locked under your <Raw>{{secret}}</Raw>. That locked copy was
      just replaced, so only the <Raw>{{secret}}</Raw> set now opens it.
    </EmailParagraph>
    <EmailParagraph>
      If this was you, there is nothing to do. If it was not, go to a device where you can still
      open your letters, and do not sign out of it: it holds the key. Change your password there,
      which signs out every other device, then make another recovery code.
    </EmailParagraph>
    <EmailButton href="{{url}}">Open password and passkeys</EmailButton>
    <template #footnote>
      Button not working? Paste this into your browser: <Raw>{{url}}</Raw>
      <br /><br />
      If you sign in without a password, remove any passkey there that you do not know.
    </template>
  </EmailLayout>
</template>
