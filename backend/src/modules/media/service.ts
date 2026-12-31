import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import type { ClientSession } from 'mongoose';
import sharp from 'sharp';
import { env, isTest } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError, invalid } from '../../http/errors';
import { Media } from '../../models';

export const uploadsDir = isTest ? path.join(tmpdir(), 'taw3iya-test-uploads') : path.resolve(env.DEV_FILES_DIR, 'uploads');
if (env.CLOUDINARY_URL) cloudinary.config(true);
sharp.concurrency(1);

/** Decodes and re-encodes: proves the file really is an image, and drops hidden payloads and GPS metadata. */
export async function processImage(input: Buffer) {
  try {
    const img = sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' });
    const { format } = await img.metadata();
    if (!format || !['jpeg', 'png', 'webp', 'heif'].includes(format)) throw new Error('format');
    return await img.rotate().resize(2000, 2000, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  } catch { throw invalid('BAD_IMAGE', 'Use a JPEG, PNG or WebP image'); }
}
export async function storeImage(input: Buffer, uploadedBy: unknown) {
  const { data, info } = await processImage(input);
  const name = randomUUID();
  if (!env.CLOUDINARY_URL) {
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, `${name}.webp`), data);
    return Media.create({ publicId: name, url: `/uploads/${name}.webp`, width: info.width, height: info.height, storage: 'local', uploadedBy } as never);
  }
  const up = await new Promise<{ public_id: string; secure_url: string }>((resolve, reject) => {
    cloudinary.uploader.upload_stream({ folder: 'taw3iya', public_id: name, resource_type: 'image', timeout: 30_000 }, (e, r) => (r ? resolve(r) : reject(e))).end(data);
  }).catch((err) => { logger.error({ err }, 'Cloudinary upload failed'); throw new AppError(502, 'UPLOAD_FAILED', 'The image service is unavailable'); });
  return Media.create({ publicId: up.public_id, url: up.secure_url, width: info.width, height: info.height, storage: 'cloudinary', uploadedBy } as never);
}

/** Turns media ids into image records. Only files uploaded through this server are accepted. */
export async function attachImages(items: { mediaId: string; alt?: string }[], previous: { mediaId?: unknown }[], session?: ClientSession) {
  const found = await Media.find({ _id: { $in: items.map((i) => i.mediaId) } }).session(session ?? null).lean();
  const images = items.map((i) => {
    const m = found.find((f) => String(f._id) === i.mediaId);
    if (!m) throw invalid('UNKNOWN_IMAGE', 'An image is missing. Please upload it again.');
    return { mediaId: m._id, publicId: m.publicId, url: m.url, width: m.width, height: m.height, alt: i.alt ?? '' };
  });
  await Media.updateMany({ _id: { $in: images.map((i) => i.mediaId) } }, { attached: true }, { session });
  const dropped = previous.map((p) => String(p.mediaId)).filter((id) => !items.some((i) => i.mediaId === id));
  if (dropped.length) await Media.updateMany({ _id: { $in: dropped } }, { attached: false }, { session });
  return images;
}
export async function purgeOrphans() {
  for (const m of await Media.find({ attached: false, updatedAt: { $lt: new Date(Date.now() - 864e5) } }).limit(100)) {
    try {
      if (m.storage === 'cloudinary') await cloudinary.uploader.destroy(m.publicId);
      else await unlink(path.join(uploadsDir, `${m.publicId}.webp`)).catch((e) => { if (e.code !== 'ENOENT') throw e; });
      await m.deleteOne();
    } catch (err) { logger.warn({ err, media: m.id }, 'Image not deleted'); }
  }
}
