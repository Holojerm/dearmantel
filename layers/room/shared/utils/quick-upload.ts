// The flag for quick upload in the family room: photos sent a few at a time,
// each with its own caption box while it goes up. Off until the owner names
// who has it, in the secret NUXT_ROOM_QUICK_UPLOAD_EMAILS (comma-separated
// account emails, or * for everyone), so no address is in this repository.
// Admins always have it (layers/room/server/api/room/[family]/index.get.ts).
// PostHog flags cannot decide it: the site sends nothing to PostHog.

/** Whether the person with this email has quick upload, given the flag's raw value. */
export function quickUploadFor(email: string | null | undefined, raw: string | undefined): boolean {
  const list = (raw ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
  if (list.includes('*')) return true
  const own = email?.trim().toLowerCase()
  return own ? list.includes(own) : false
}
