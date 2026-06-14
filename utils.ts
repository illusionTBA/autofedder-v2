import { Database } from "@db/sqlite";

class DatabaseWrapper {
  db: Database;
  constructor() {
    this.db = new Database(Deno.env.get("DB_FILE_NAME") || "data.db");
    this.db.prepare(`
            CREATE TABLE IF NOT EXISTS messages (
              id TEXT PRIMARY KEY,
              forwarded_id TEXT
            )
          `).run();
  }
  save(id: string, forwardedId: string) {
    const stmt = this.db.prepare(
      `INSERT OR REPLACE INTO messages (id, forwarded_id) VALUES (?, ?)`,
    );
    stmt.run(id, forwardedId);
  }

  get(id: string): string | undefined {
    const stmt = this.db.prepare(
      `SELECT forwarded_id FROM messages WHERE id = ?`,
    );
    const row = stmt.get(id) as Record<string, string>;

    return row ? row.forwarded_id : undefined;
  }

  getHookId(id: string): string | undefined {
    const stmt = this.db.prepare(
      `SELECT id FROM messages WHERE forwarded_id = ?`,
    );

    const row = stmt.get(id) as Record<string, string>;

    return row ? row.id : undefined;
  }

  delete(id: string) {
    const stmt = this.db.prepare(`DELETE FROM messages WHERE id = ?`);
    stmt.run(id);
  }
}

function cleanMessage(message: string): string {
  return message
    .replaceAll("@everyone", "@\u200Beveryone")
    .replaceAll("@here", "@\u200Bhere");
}
export { cleanMessage, DatabaseWrapper };
