import { Router } from 'express';
import multer from 'multer';
import { LIMITS } from '@shared';
import { route } from '../../http/api';
import { invalid } from '../../http/errors';
import { storeImage } from './service';

export const mediaRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITS.imageBytes, files: 1, fields: 0 } });
route(mediaRouter, 'post', '/admin/media', { access: 'media:upload', status: 201, limit: { max: 60, windowMs: 60_000 }, before: [upload.single('image')] }, async ({ req, auth }) => {
  if (!req.file) throw invalid('BAD_UPLOAD', 'No image received');
  const m = await storeImage(req.file.buffer, auth.user._id);
  return { mediaId: m.id, url: m.url, width: m.width, height: m.height };
});
