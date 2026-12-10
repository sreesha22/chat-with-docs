import "dotenv/config";
import { z } from "zod";

// Fail fast: if a required setting is missing or weak, the server refuses to start.
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  FRONTEND_ORIGIN: z.string().default("http://localhost:3000"),
  BACKEND_PORT: z.coerce.number().default(4000),
  NODE_ENV: z.string().default("development"),
  DOCUMENT_STORAGE_DIR: z.string().default("./storage"),

  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required (see .env.example)"),
  GEMINI_CHAT_MODEL: z.string().min(1, "GEMINI_CHAT_MODEL is required (see .env.example)"),
  GEMINI_EMBED_MODEL: z.string().min(1, "GEMINI_EMBED_MODEL is required (see .env.example)"),
  // Optional second model, used only if the main one keeps failing (for example, overloaded).
  GEMINI_FALLBACK_MODEL: z.string().optional(),
  // Must equal the vector(768) column in db/init.sql, otherwise inserts would fail.
  EMBED_DIM: z.coerce
    .number()
    .default(768)
    .refine((n) => n === 768, "EMBED_DIM must be 768 to match the database column"),
  // Wait before the first retry; doubles each time. Tests make it tiny.
  GEMINI_RETRY_BASE_MS: z.coerce.number().default(1000),
});

export const config = schema.parse(process.env);
