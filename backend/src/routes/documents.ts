import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import path from "node:path";
import { z } from "zod";
import { ensureDocumentSchema, pool } from "../db.js";
import { ingestPdf, removeStoredDocument } from "../documentIngestion.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { findOwnedDocument } from "../ownership.js";

export const documentsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const uploadFilename = z.string().trim().min(1).max(255).refine((name) => path.extname(name).toLowerCase() === ".pdf", {
  message: "A .pdf filename is required",
});

function handleUpload(req: Request, res: Response, next: NextFunction) {
  upload.single("file")(req, res, (err: unknown) => {
    if (err) return next(err);
    next();
  });
}

// Every route below needs a signed-in user.
documentsRouter.use(requireAuth);
documentsRouter.use((req, res, next) => {
  ensureDocumentSchema().then(() => next()).catch(next);
});

documentsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, filename, version, status, page_count, created_at
         FROM documents
        WHERE user_id = $1
        ORDER BY created_at DESC`,
      [req.userId],
    );
    res.json({ documents: rows });
  }),
);

documentsRouter.post(
  "/upload",
  handleUpload,
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "A PDF file is required" });
    const filename = uploadFilename.safeParse(path.basename(req.file.originalname));
    if (!filename.success) return res.status(400).json({ error: "A .pdf filename is required" });

    const result = await ingestPdf({
      buffer: req.file.buffer,
      userId: req.userId!,
      filename: filename.data,
    });
    let oldStoragePath: string | null = null;
    const client = await pool.connect();
    let newVersion = 1;
    try {
      await client.query("BEGIN");
      const existing = await client.query(
        "SELECT version, storage_path FROM documents WHERE user_id = $1 AND filename = $2 FOR UPDATE",
        [req.userId, result.filename],
      );
      const old = existing.rows[0] as { version: number; storage_path: string | null } | undefined;
      oldStoragePath = old?.storage_path ?? null;
      newVersion = old ? old.version + 1 : 1;
      if (old) {
        await client.query("DELETE FROM documents WHERE user_id = $1 AND filename = $2", [req.userId, result.filename]);
      }
      await client.query(
        `INSERT INTO documents
          (id, user_id, filename, version, status, page_count, content_hash, storage_path)
         VALUES ($1, $2, $3, $4, 'ready', $5, $6, $7)`,
        [result.id, req.userId, result.filename, newVersion, result.pageCount, result.contentHash, result.storagePath],
      );
      for (let index = 0; index < result.chunks.length; index += 1) {
        const chunk = result.chunks[index];
        await client.query(
          `INSERT INTO chunks
            (document_id, user_id, chunk_index, page_start, page_end, kind, content, embedding)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [result.id, req.userId, index, chunk.pageStart, chunk.pageEnd, chunk.kind, chunk.content, `[${result.embeddings[index].join(",")}]`],
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      await removeStoredDocument(result.storagePath);
      throw err;
    } finally {
      client.release();
    }
    await removeStoredDocument(oldStoragePath);
    return res.status(201).json({
      document: { id: result.id, filename: result.filename, version: newVersion, status: "ready", page_count: result.pageCount },
    });
  }),
);

documentsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    // 404 (not 403) for someone else's document: do not even confirm it exists.
    if (!id.success) return res.status(404).json({ error: "Document not found" });
    const doc = await findOwnedDocument(req.userId!, id.data);
    if (!doc) return res.status(404).json({ error: "Document not found" });
    const { storage_path: _storagePath, ...publicDoc } = doc;
    return res.json({ document: publicDoc });
  }),
);

documentsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) return res.status(404).json({ error: "Document not found" });
    const doc = await findOwnedDocument(req.userId!, id.data);
    if (!doc) return res.status(404).json({ error: "Document not found" });
    await pool.query("DELETE FROM documents WHERE id = $1 AND user_id = $2", [id.data, req.userId]);
    await removeStoredDocument(doc.storage_path);
    return res.status(204).send();
  }),
);
