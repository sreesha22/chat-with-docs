import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { config } from "../config.js";
import { pool } from "../db.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/requireAuth.js";

export const authRouter = Router();

const BCRYPT_COST = 12;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// Used when the email is unknown, so "no such user" takes as long as "wrong password".
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);

// Slows down password guessing. Switched off in tests.
authRouter.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.NODE_ENV === "test",
  }),
);

const email = z.string().trim().toLowerCase().email().max(254);

// 72 is bcrypt's limit: it silently ignores anything longer.
const signupSchema = z.object({ email, password: z.string().min(8).max(72) });
const loginSchema = z.object({ email, password: z.string().min(1).max(72) });

function setAuthCookie(res: Response, userId: string) {
  const token = jwt.sign({}, config.JWT_SECRET, {
    subject: userId,
    expiresIn: "7d",
    algorithm: "HS256",
  });
  res.cookie("token", token, {
    httpOnly: true, // JavaScript in the browser cannot read it (protects against XSS theft)
    sameSite: "lax", // not sent on cross-site POSTs (protects against CSRF)
    secure: config.NODE_ENV === "production",
    path: "/",
    maxAge: WEEK_MS,
  });
}

authRouter.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten().fieldErrors });
    }
    const hash = await bcrypt.hash(parsed.data.password, BCRYPT_COST);
    try {
      const { rows } = await pool.query(
        "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email",
        [parsed.data.email, hash],
      );
      setAuthCookie(res, rows[0].id);
      return res.status(201).json({ user: rows[0] });
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        return res.status(409).json({ error: "Email already registered" });
      }
      throw err;
    }
  }),
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid input" });

    const { rows } = await pool.query("SELECT id, email, password_hash FROM users WHERE email = $1", [
      parsed.data.email,
    ]);
    const user = rows[0];
    const ok = await bcrypt.compare(parsed.data.password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ error: "Invalid email or password" });

    setAuthCookie(res, user.id);
    return res.json({ user: { id: user.id, email: user.email } });
  }),
);

authRouter.post("/logout", (_req, res) => {
  res.clearCookie("token");
  res.json({ ok: true });
});

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query("SELECT id, email FROM users WHERE id = $1", [req.userId]);
    if (!rows[0]) return res.status(401).json({ error: "Not signed in" });
    return res.json({ user: rows[0] });
  }),
);
