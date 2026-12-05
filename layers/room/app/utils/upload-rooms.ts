// Which rooms a photo was last put in, kept in this browser so the next upload
// starts with the same boxes ticked. Family ids only, and never sent anywhere:
// the sheet drops any id that is not one of the person's open rooms.

const KEY = 'dearmantel:room-upload-rooms'

export function rememberUploadRooms(familyIds: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(familyIds))
  } catch {
    // Without storage the sheet starts from the room the person is in.
  }
}

export function rememberedUploadRooms(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(kept) ? kept.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** "The Lees", "The Lees and The Stones", "The Lees, The Stones and The Greens". */
export function listRoomNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}
