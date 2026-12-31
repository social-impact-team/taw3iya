import { describe, expect, it } from 'vitest';
import { reconcileCounts } from '../src/jobs';
import { Comment, Media, Post, Reaction, User } from '../src/models';
import { previewTags } from '../src/modules/share/site';
import { client, makeCategory, PASSWORD, person, postBody, publish, useDb } from './helpers';

useDb('content');

describe('posts', () => {
  it('follows the lifecycle and stays private until published', async () => {
    const { c } = await person({ role: 'admin' });
    const cat = await makeCategory();
    const { id } = (await c.post('/admin/posts', postBody(cat.id, { title: 'Brouillon' }))).body.data;
    const { slug } = (await c.get(`/admin/posts/${id}`)).body.data;
    const seen = async () => (await client().get(`/posts/${slug}`)).status;
    const to = async (status: string) => (await c.patch(`/admin/posts/${id}/status`, { status })).status;
    expect(await seen()).toBe(404);
    expect(await to('archived')).toBe(400);
    expect(await to('published')).toBe(200);
    expect(await seen()).toBe(200);
    expect(await to('hidden')).toBe(200);
    expect(await seen()).toBe(404);
    expect(await to('archived')).toBe(200);
    expect(await seen()).toBe(200);
    expect((await client().get(`/posts?category=${cat.slug}`)).body.data).toHaveLength(0);
    expect((await c.del(`/admin/posts/${id}`)).status).toBe(204);
    expect(await seen()).toBe(404);
  });
  it('enforces sources, image descriptions and own uploads', async () => {
    const { c } = await person({ role: 'admin' });
    const cat = await makeCategory({ requiresSources: true });
    const { id } = (await c.post('/admin/posts', postBody(cat.id))).body.data;
    expect((await c.patch(`/admin/posts/${id}/status`, { status: 'published' })).body.error.code).toBe('SOURCES_REQUIRED');
    expect((await c.put(`/admin/posts/${id}`, postBody(cat.id, { sources: [{ label: 'x', url: 'javascript:alert(1)' }] }))).status).toBe(400);
    expect((await c.put(`/admin/posts/${id}`, postBody(cat.id, { images: [{ mediaId: 'b'.repeat(24) }] }))).body.error.code).toBe('UNKNOWN_IMAGE');
    const m = await Media.create({ publicId: 'p', url: '/uploads/p.webp', width: 1, height: 1, storage: 'local' });
    const sources = [{ label: 'OMS', url: 'https://www.who.int/' }];
    await c.put(`/admin/posts/${id}`, postBody(cat.id, { sources, images: [{ mediaId: m.id }] }));
    expect((await c.patch(`/admin/posts/${id}/status`, { status: 'published' })).body.error.code).toBe('ALT_REQUIRED');
    await c.put(`/admin/posts/${id}`, postBody(cat.id, { sources, images: [{ mediaId: m.id, alt: 'Une main' }] }));
    expect((await c.patch(`/admin/posts/${id}/status`, { status: 'published' })).status).toBe(200);
    expect((await Media.findById(m.id))!.attached).toBe(true);
    await c.put(`/admin/posts/${id}`, postBody(cat.id, { sources }));
    expect((await Media.findById(m.id))!.attached).toBe(false);
  });
  it('pages through the feed without gaps or repeats, even with equal dates', async () => {
    const { user } = await person({ role: 'admin' });
    const cat = await makeCategory();
    const at = new Date();
    await Post.insertMany(Array.from({ length: 23 }, (_, i) => ({ title: `P${i}`, slug: `p-${i}`, description: 'x'.repeat(20), lang: 'fr', categoryId: cat._id, createdBy: user._id, status: 'published', publishedAt: new Date(at.getTime() - Math.floor(i / 4) * 1000), counts: { reactions: i % 3 } })) as never);
    for (const sort of ['latest', 'popular']) {
      const seen: string[] = [];
      let cursor = '';
      do {
        const r = await client().get(`/posts?category=${cat.slug}&limit=5&sort=${sort}${cursor && `&cursor=${cursor}`}`);
        seen.push(...r.body.data.map((p: any) => p.id));
        cursor = r.body.meta.nextCursor ?? '';
      } while (cursor);
      expect(new Set(seen).size, sort).toBe(23);
      expect(seen.length).toBe(23);
    }
    expect((await client().get('/posts?cursor=garbage')).status).toBe(400);
  });
  it('searches Arabic and French regardless of accents and spelling variants', async () => {
    const { c } = await person({ role: 'admin' });
    const cat = await makeCategory();
    await publish(c, cat.id, { title: 'السلامة على الطريق', description: 'أهمية حزام الأمان للجميع', lang: 'ar' });
    await publish(c, cat.id, { title: 'Éducation numérique', description: 'Protéger les élèves (guide)' });
    const find = async (q: string) => (await client().get(`/posts?q=${encodeURIComponent(q)}`)).body.data.map((p: any) => p.title);
    expect(await find('الامان')).toEqual(['السلامة على الطريق']);
    expect(await find('السلامه')).toEqual(['السلامة على الطريق']);
    expect(await find('education eleves')).toEqual(['Éducation numérique']);
    expect(await find('.*')).toEqual([]);
    expect(await find('(guide)')).toHaveLength(1);
  });
  it('escapes link previews', () => {
    const html = previewTags({ title: '"><script>x</script>', description: 'd', slug: 's', lang: 'fr', images: [] });
    expect(html).not.toContain('<script>');
  });
});

describe('reactions', () => {
  it('counts one per person, even under simultaneous clicks', async () => {
    const { c: admin } = await person({ role: 'admin' });
    const cat = await makeCategory();
    const id = await publish(admin, cat.id);
    const { user, c } = await person();
    const { c: c2 } = await person();
    const many = await Promise.all(Array.from({ length: 8 }, () => c.put(`/posts/${id}/reaction`, {})));
    expect(many.every((r) => r.status === 200)).toBe(true);
    await c2.put(`/posts/${id}/reaction`, {});
    expect(await Reaction.countDocuments({ postId: id })).toBe(2);
    expect((await Post.findById(id))!.counts!.reactions).toBe(2);
    await Promise.all([c.del(`/posts/${id}/reaction`), c.del(`/posts/${id}/reaction`)]);
    expect((await Post.findById(id))!.counts!.reactions).toBe(1);
    await expect(Reaction.create([{ userId: user._id, postId: id, type: 'like' }, { userId: user._id, postId: id, type: 'like' }])).rejects.toThrow(/E11000/);
    await reconcileCounts();
    expect((await Post.findById(id))!.counts!.reactions).toBe(await Reaction.countDocuments({ postId: id }));
  });
});

describe('comments and saved posts', () => {
  it('lets people manage only their own comments and admins moderate', async () => {
    const { c: admin } = await person({ role: 'admin' });
    const cat = await makeCategory();
    const id = await publish(admin, cat.id);
    const { c: a } = await person();
    const { c: b } = await person();
    const { id: comment } = (await a.post(`/posts/${id}/comments`, { body: '<b>Merci</b>' })).body.data;
    expect((await b.patch(`/comments/${comment}`, { body: 'hacked' })).status).toBe(404);
    expect((await b.del(`/comments/${comment}`)).status).toBe(404);
    expect((await a.patch(`/comments/${comment}`, { body: 'Merci !' })).body.data.editedAt).toBeTruthy();
    const total = async () => (await Post.findById(id))!.counts!.comments;
    await admin.patch(`/admin/comments/${comment}`, { status: 'hidden' });
    await admin.patch(`/admin/comments/${comment}`, { status: 'hidden' });
    expect(await total()).toBe(0);
    expect((await client().get(`/posts/${id}/comments`)).body.data).toHaveLength(0);
    await admin.patch(`/admin/comments/${comment}`, { status: 'visible' });
    expect(await total()).toBe(1);
    await a.del(`/comments/${comment}`);
    expect(await total()).toBe(0);
    expect((await Comment.findById(comment))!.body).toBe('');
    await admin.put(`/admin/posts/${id}`, postBody(cat.id, { commentsEnabled: false }));
    expect((await a.post(`/posts/${id}/comments`, { body: 'encore' })).body.error.code).toBe('COMMENTS_CLOSED');
  });
  it('keeps a private saved list and erases a deleted account', async () => {
    const { c: admin } = await person({ role: 'admin' });
    const cat = await makeCategory();
    const id = await publish(admin, cat.id);
    const { user, c } = await person();
    await c.put(`/posts/${id}/save`);
    await c.put(`/posts/${id}/save`);
    await c.put(`/posts/${id}/reaction`, {});
    await c.post(`/posts/${id}/comments`, { body: 'Bonjour' });
    const saved = (await c.get('/me/saved')).body.data;
    expect(saved).toHaveLength(1);
    expect(saved[0].viewer).toEqual({ reaction: 'like', saved: true });
    expect((await c.get('/me/export')).body.data.comments[0].body).toBe('Bonjour');
    expect((await c.del('/me', { password: 'wrong' })).status).toBe(400);
    expect((await c.del('/me', { password: PASSWORD })).status).toBe(204);
    expect((await Post.findById(id))!.counts).toMatchObject({ reactions: 0, saves: 0, comments: 0 });
    const gone = (await User.findById(user._id).select('+passwordHash').lean())!;
    expect(gone.passwordHash).toBeUndefined();
    expect(JSON.stringify(gone)).not.toContain(user.email);
  });
});

describe('categories', () => {
  it('cannot be deleted while used, unless posts are moved', async () => {
    const { c } = await person({ role: 'admin' });
    const [from, to] = [await makeCategory(), await makeCategory()];
    const id = await publish(c, from.id);
    const r = await c.del(`/admin/categories/${from.id}`, {});
    expect(r.body.error).toMatchObject({ code: 'CATEGORY_IN_USE', details: { posts: 1 } });
    expect((await c.del(`/admin/categories/${from.id}`, { reassignTo: from.id })).status).toBe(400);
    expect((await c.del(`/admin/categories/${from.id}`, { reassignTo: to.id })).status).toBe(204);
    expect(String((await Post.findById(id))!.categoryId)).toBe(to.id);
    const made = await c.post('/admin/categories', { name: { ar: 'صحة', fr: 'Santé' }, icon: 'heart-pulse', color: '#0F766E' });
    expect(made.status).toBe(201);
    expect((await client().get('/categories')).body.data.map((x: any) => x.slug)).toContain('sante');
  });
});
