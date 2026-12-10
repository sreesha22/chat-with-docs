import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

// Runs before any protected route. The user id comes ONLY from the signed cookie,
// never from the request body, URL or headers the client controls.
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.token;
  if (!token) return res.status(401).json({ error: "Not signed in" });
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof payload === "string" || !payload.sub) throw new Error("bad token");
    req.userId = payload.sub;
    return next();
  } catch {
    return res.status(401).json({ error: "Not signed in" });
  }
}
