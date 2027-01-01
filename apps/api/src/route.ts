import type { RequestHandler, Request, Response, NextFunction } from 'express';
// Express 4 does not forward rejected handler promises by itself.
export function route(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void fn(req, res, next).catch(next);
  };
}
