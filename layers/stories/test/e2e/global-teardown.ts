// Runs before core's teardown deletes the e2e-* users, while their ids can
// still be looked up: the stories the spec's members kept go first.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

import { DB_PATH } from '../../../print/test/e2e/helpers'

const BOOKS =
  "SELECT id FROM story_books WHERE caretaker_id IN (SELECT id FROM users WHERE email LIKE 'e2e-%')"
const ANSWERS = `SELECT id FROM story_answers WHERE book_id IN (${BOOKS})`

export default function globalTeardown(): void {
  if (!existsSync(DB_PATH)) return

  const db = new DatabaseSync(DB_PATH)
  try {
    db.exec(`DELETE FROM story_parts WHERE answer_id IN (${ANSWERS})`)
    db.exec(`DELETE FROM story_words WHERE answer_id IN (${ANSWERS})`)
    for (const table of ['story_answers', 'story_questions', 'story_editions']) {
      db.exec(`DELETE FROM ${table} WHERE book_id IN (${BOOKS})`)
    }
    db.exec(`DELETE FROM story_books WHERE id IN (${BOOKS})`)
  } finally {
    db.close()
  }
}
