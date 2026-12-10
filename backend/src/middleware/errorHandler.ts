import type { NextFunction, Request, Response } from "express";

// Last line of defence: never leak internal error details to the client.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const status = (err as { status?: number })?.status;
  if (status && status >= 400 && status < 500) {
    return res.status(status).json({ error: "Bad request" });
  }
  console.error(err);
  return res.status(500).json({ error: "Something went wrong" });
}
