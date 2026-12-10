import "dotenv/config";
import { z } from "zod";

// Fail fast: if a required setting is missing or weak, the server refuses to start.
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  FRONTEND_ORIGIN: z.string().default("http://localhost:3000"),
  BACKEND_PORT: z.coerce.number().default(4000),
  NODE_ENV: z.string().default("development"),
});

export const config = schema.parse(process.env);
