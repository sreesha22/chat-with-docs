import { pool } from "./db.js";

// THE rule of this app: a document is only ever looked up together with its owner.
// If the document exists but belongs to someone else, this returns null,
// exactly as if it did not exist. Every route that touches a document id uses this.
export async function findOwnedDocument(userId: string, documentId: string) {
  const { rows } = await pool.query(
    `SELECT id, filename, version, status, error, page_count, created_at, storage_path
       FROM documents
      WHERE id = $1 AND user_id = $2`,
    [documentId, userId],
  );
  return rows[0] ?? null;
}
