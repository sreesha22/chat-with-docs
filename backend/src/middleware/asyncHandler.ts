import type { NextFunction, Request, RequestHandler, Response } from "express";

// Express 4 does not catch errors from async functions by itself. This wrapper does.
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };
