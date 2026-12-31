import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { logger } from '../config/logger';

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
export const notFound = (what = 'RESOURCE') => new AppError(404, `${what}_NOT_FOUND`, 'Not found');
export const forbidden = (code = 'FORBIDDEN', message = 'You are not allowed to do this') => new AppError(403, code, message);
export const conflict = (code: string, message: string, details?: unknown) => new AppError(409, code, message, details);
export const invalid = (code: string, message: string, details?: unknown) => new AppError(400, code, message, details);

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let e: AppError;
  if (err instanceof AppError) e = err;
  else if (err instanceof multer.MulterError) e = invalid(err.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'BAD_UPLOAD', 'Upload rejected');
  else if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) e = conflict('ALREADY_EXISTS', 'This already exists');
  else if (err?.type === 'entity.too.large') e = new AppError(413, 'BODY_TOO_LARGE', 'Request too large');
  else if (err instanceof URIError || err?.status === 404) e = notFound('PAGE');
  else if (err?.type === 'entity.parse.failed') e = invalid('BAD_JSON', 'Malformed request');
  else {
    e = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
    (req.log ?? logger).error({ err }, 'Unhandled error');
  }
  if (res.headersSent) { res.end(); return; }
  res.status(e.status).json({ error: { code: e.code, message: e.message, details: e.details, requestId: req.id } });
};
