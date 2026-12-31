const categoryRef = (c: any) => c && { id: String(c._id), slug: c.slug, name: c.name, color: c.color, icon: c.icon };
const campaignRef = (c: any) => (c && c._id ? { id: String(c._id), slug: c.slug, title: c.title } : null);
const imageOut = (i: any) => ({ url: i.url, width: i.width, height: i.height, alt: i.alt });
export interface Viewer { reactions: Map<string, string>; saved: Set<string> }

/** The only shape the public ever sees. `createdBy` is deliberately absent: posts are published by TAW3IYA. */
export const publicPost = (p: any, v?: Viewer) => ({
  id: String(p._id), slug: p.slug, title: p.title, description: p.description, lang: p.lang,
  category: categoryRef(p.categoryId), campaign: p.campaignId?.isPublished ? campaignRef(p.campaignId) : null,
  images: p.images.map(imageOut), sources: p.sources.map((s: any) => ({ label: s.label, url: s.url })),
  counts: { reactions: p.counts.reactions, comments: p.counts.comments, shares: p.counts.shares },
  isHighlighted: p.isHighlighted, commentsEnabled: p.commentsEnabled, publishedAt: p.publishedAt,
  viewer: { reaction: v?.reactions.get(String(p._id)) ?? null, saved: v?.saved.has(String(p._id)) ?? false },
});
export const adminPost = (p: any) => ({
  id: String(p._id), slug: p.slug, title: p.title, description: p.description, lang: p.lang, status: p.status,
  category: categoryRef(p.categoryId), campaign: campaignRef(p.campaignId),
  images: p.images.map((i: any) => ({ ...imageOut(i), mediaId: String(i.mediaId) })), sources: p.sources.map((s: any) => ({ label: s.label, url: s.url })),
  counts: p.counts, isHighlighted: p.isHighlighted, commentsEnabled: p.commentsEnabled,
  createdBy: p.createdBy?.displayName ?? null, publishedAt: p.publishedAt, createdAt: p.createdAt, updatedAt: p.updatedAt,
});
