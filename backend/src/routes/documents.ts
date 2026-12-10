import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { findOwnedDocument } from "../ownership.js";

export const documentsRouter = Router();

// Every route below needs a signed-in user.
documentsRouter.use(requireAuth);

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

documentsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    // 404 (not 403) for someone else's document: do not even confirm it exists.
    if (!id.success) return res.status(404).json({ error: "Document not found" });
    const doc = await findOwnedDocument(req.userId!, id.data);
    if (!doc) return res.status(404).json({ error: "Document not found" });
    return res.json({ document: doc });
  }),
);
