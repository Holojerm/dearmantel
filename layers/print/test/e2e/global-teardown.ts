// Runs before core's teardown deletes the e2e-* users, while their ids can
// still be looked up: the addresses the spec typed for them go first.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DB_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../.data/db/sqlite.db')

const E2E_USERS = "SELECT id FROM users WHERE email LIKE 'e2e-%'"

export default function globalTeardown(): void {
  if (!existsSync(DB_PATH)) return

  const db = new DatabaseSync(DB_PATH)
  try {
    db.exec(`DELETE FROM print_orders WHERE user_id IN (${E2E_USERS})`)
    db.exec(`DELETE FROM gift_notes WHERE giver_id IN (${E2E_USERS})`)
    // Someone who only gets post has no account, so they are found by who added them.
    const postOnly = `SELECT id FROM room_post_people WHERE added_by IN (${E2E_USERS})`
    db.exec(`DELETE FROM print_addresses WHERE user_id IN (${E2E_USERS} UNION ${postOnly})`)
    db.exec(`DELETE FROM room_post_people WHERE added_by IN (${E2E_USERS})`)
  } finally {
    db.close()
  }
}
