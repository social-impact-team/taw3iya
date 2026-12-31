import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { env } from '../../config/env';
import { Post } from '../../models';
import { escapeHtml } from '../../utils/text';

const dist = ['frontend/dist', '../frontend/dist'].map((p) => path.resolve(p)).find((p) => existsSync(path.join(p, 'index.html')));

export function previewTags(p: { title: string; description: string; slug: string; lang: string; images: { url?: string | null }[] }) {
  const text = p.description.replace(/\s+/g, ' ').slice(0, 200);
  const img = p.images[0]?.url;
  const abs = img ? (img.startsWith('/') ? env.APP_URL + img : img.replace('/upload/', '/upload/c_fill,g_auto,w_1200,h_630,f_jpg,q_auto/')) : null;
  const tag = (k: string, v: string) => `<meta property="${k}" content="${escapeHtml(v)}">`;
  return [`<title>${escapeHtml(p.title)} · TAW3IYA</title>`, `<meta name="description" content="${escapeHtml(text)}">`,
    tag('og:type', 'article'), tag('og:site_name', 'TAW3IYA · توعية'), tag('og:title', p.title), tag('og:description', text), tag('og:url', `${env.APP_URL}/p/${encodeURIComponent(p.slug)}`),
    tag('og:locale', p.lang === 'ar' ? 'ar_AR' : 'fr_FR'), ...(abs ? [tag('og:image', abs)] : []), `<meta name="twitter:card" content="${abs ? 'summary_large_image' : 'summary'}">`].join('\n    ');
}
/** Serves the built React app. Shared post links get their own title, text and image for WhatsApp, Facebook, etc. */
export function siteRouter() {
  const r = Router();
  if (!dist) return r;
  const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
  r.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  r.use(express.static(dist, { index: false, maxAge: '1h' }));
  const send = (res: express.Response, body: string, status = 200) => res.status(status).set('Cache-Control', 'no-cache').type('html').send(body);
  r.get('/p/:slug', async (req, res) => {
    const p = await Post.findOne({ slug: String(req.params.slug), status: { $in: ['published', 'archived'] } }).select('title description slug lang images').lean();
    if (!p) return void send(res, html, 404);
    const tags = previewTags(p as never);
    send(res, html.replace(/<title>[\s\S]*?<\/title>/, () => tags));
  });
  r.get('/{*path}', (_req, res) => void send(res, html));
  return r;
}
