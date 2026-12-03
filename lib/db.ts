import "server-only";
import { createClient } from "@libsql/client";

const client = createClient({ url: "file:somnolence.db" });

let ready: Promise<unknown> | null = null;

// Crée les tables au premier appel, puis renvoie le client
export async function getDb() {
  if (!ready) {
    ready = (async () => {
      await client.batch(
        [
          `CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            ntfy_topic TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`,
          `CREATE TABLE IF NOT EXISTS settings (
            user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            data TEXT NOT NULL
          )`,
        ],
        "write",
      );
      // Migration : date de la dernière calibration (NULL = jamais calibré)
      try {
        await client.execute(
          "ALTER TABLE settings ADD COLUMN calibrated_at TEXT",
        );
      } catch {
        // la colonne existe déjà
      }
    })();
  }
  await ready;
  return client;
}