// The print specs write rows into the dev database from the Playwright process
// while the dev server has it open. In SQLite's default rollback journal a write
// waits for every reader to finish, and holds off new readers while it waits.
// The server's libsql never finishes a statement that failed with SQLITE_BUSY:
// it keeps its read lock until the garbage collector frees it, seconds or
// minutes later. So one write that met a read could time out ("database is
// locked"), and every request the server took meanwhile failed and left
// another such lock (run 47670182277). In WAL mode a write waits only for
// another write, and a reader never blocks one.
//
// The mode is kept in the file: the local dev database stays in WAL after a run.

import { DatabaseSync } from 'node:sqlite'

import { DB_PATH } from './helpers'

export default function globalSetup(): void {
  const db = new DatabaseSync(DB_PATH)
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    const { journal_mode: mode } = db.prepare('PRAGMA journal_mode = WAL').get() as {
      journal_mode: string
    }
    if (mode !== 'wal') throw new Error(`The dev database stayed in ${mode} mode, not WAL.`)
  } finally {
    db.close()
  }
}
