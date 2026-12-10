import type { NextFunction, Request, Response } from "express";

// Last line of defence: never leak internal error details to the client.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const code = (err as { code?: string })?.code;
  if (code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "File is too large" });
  }
  if (["LIMIT_UNEXPECTED_FILE", "LIMIT_FILE_COUNT"].includes(code ?? "")) {
    return res.status(400).json({ error: "Only one file may be uploaded in the file field" });
  }
  const status = (err as { status?: number })?.status;
  if (status && status >= 400 && status < 500) {
    return res.status(status).json({ error: "Bad request" });
  }
  console.error(err);
  return res.status(500).json({ error: "Something went wrong" });
}
