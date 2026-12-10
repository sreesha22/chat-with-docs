import pg from "pg";
import { config } from "./config.js";

export const pool = new pg.Pool({ connectionString: config.DATABASE_URL });

let documentSchemaReady: Promise<void> | undefined;

// The initial schema contains this column, but existing development volumes may
// have been created before file storage was added. This migration is additive
// and keeps those databases usable without dropping any data.
export function ensureDocumentSchema() {
  documentSchemaReady ??= pool
    .query("ALTER TABLE documents ADD COLUMN IF NOT EXISTS storage_path TEXT")
    .then(() => undefined);
  return documentSchemaReady;
}
