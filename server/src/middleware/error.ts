import type { ErrorRequestHandler } from 'express';
import type { ApiErrorBody } from '../types.js';

export class HttpError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    const body: ApiErrorBody = {
      error: { code: err.code, message: err.message, details: err.details },
    };
    res.status(err.status).json(body);
    return;
  }

  // Unknown errors propagate as 500 but never leak stack to client.
  const body: ApiErrorBody = {
    error: {
      code: 'INTERNAL',
      message: err instanceof Error ? err.message : 'Internal Server Error',
    },
  };
  console.error('[server] unhandled error:', err);
  res.status(500).json(body);
};
