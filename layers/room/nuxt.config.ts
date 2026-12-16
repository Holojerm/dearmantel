// The family room: a family's shared photo album (check-ins, the map and the
// screen come later). It is not end-to-end encrypted, and says so on every
// page. Its data is never mixed with letters: its own tables, its own storage
// prefix, and no import from layers/letters. Who is in a family is told to it
// through server/utils/room-families.ts.
export default defineNuxtConfig({
  $meta: { name: 'room' },
  runtimeConfig: {
    room: {
      // Who has quick upload (photos a few at a time, a caption box beside
      // each): comma-separated account emails, or * for everyone. Empty = no
      // one. A secret, so no address is written in this repository.
      // NUXT_ROOM_QUICK_UPLOAD_EMAILS; the rule is shared/utils/quick-upload.ts.
      quickUploadEmails: '',
    },
    public: {
      // The gazette by post for a further household (its payer already pays
      // for one, or its family already has one): its own, lower Stripe prices
      // (price_…), a month and a year.
      // Billing grants for them because of their names
      // (layers/billing/server/utils/stripe-prices.ts › PriceConfig). Empty =
      // a further household pays what the first one does.
      // NUXT_PUBLIC_STRIPE_PRICE_MONTHLY_FURTHER, NUXT_PUBLIC_STRIPE_PRICE_YEARLY_FURTHER.
      stripePriceMonthlyFurther: '',
      stripePriceYearlyFurther: '',
      // Show the day a photo was taken (read from the camera's record at
      // upload) in the photo viewer and the room's gazette. Off = only the
      // day it was added shows, as before; the day is still kept, so turning
      // it on dates photos already added. NUXT_PUBLIC_ROOM_PHOTO_DATES=true.
      roomPhotoDates: false,
    },
  },
})
