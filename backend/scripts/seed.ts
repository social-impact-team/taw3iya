// npm run seed            creates the nine starting categories (safe anywhere, skips existing ones)
// npm run seed -- --demo  also adds sample posts for local development; refused in production
import mongoose from 'mongoose';
import sharp from 'sharp';
import { connectDb } from '../src/config/db';
import { isProd } from '../src/config/env';
import { Campaign, Category, Post, User } from '../src/models';
import { storeImage } from '../src/modules/media/service';
import { createPost, setPostStatus } from '../src/modules/posts/service';

const categories = [
  ['health', 'heart-pulse', '#BE123C', 'الصحة', 'Santé', true], ['environment', 'leaf', '#15803D', 'البيئة', 'Environnement'], ['education', 'graduation-cap', '#1D4ED8', 'التعليم', 'Éducation'],
  ['technology', 'cpu', '#4338CA', 'التكنولوجيا', 'Technologie'], ['cybersecurity', 'shield-check', '#0F766E', 'الأمن السيبراني', 'Cybersécurité'], ['society', 'users', '#9333EA', 'المجتمع', 'Société'],
  ['road-safety', 'car', '#C2410C', 'السلامة المرورية', 'Sécurité routière'], ['economy', 'coins', '#A16207', 'الاقتصاد', 'Économie'], ['culture', 'palette', '#BE185D', 'الثقافة', 'Culture'],
] as const;

await connectDb();
for (const [i, [slug, icon, color, ar, fr, requiresSources]] of categories.entries()) {
  await Category.updateOne({ slug }, { $setOnInsert: { slug, icon, color, name: { ar, fr }, order: i, requiresSources: !!requiresSources } }, { upsert: true });
}
console.log('Categories ready.');

if (process.argv.includes('--demo')) {
  if (isProd) { console.error('Sample content is refused in production.'); process.exit(1); }
  const owner = await User.findOne({ role: 'admin' });
  if (!owner) { console.error('Create the owner first: npm run create-owner'); process.exit(1); }
  if (await Post.exists({})) { console.log('Posts already exist; no samples added.'); }
  else {
    const actor = { userId: owner._id, requestId: 'seed' };
    const cat = async (slug: string) => (await Category.findOne({ slug }))!;
    const art = async (color: string, n: number) => {
      const rings = Array.from({ length: 7 }, (_, i) => `<circle cx="${200 + ((n * 317) % 800)}" cy="${250 + ((n * 211) % 700)}" r="${90 + i * 110}" fill="none" stroke="#fff" stroke-opacity="${0.5 - i * 0.06}" stroke-width="${34 - i * 3}"/>`).join('');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200"><rect width="1200" height="1200" fill="${color}"/>${rings}</svg>`;
      return (await storeImage(await sharp(Buffer.from(svg)).png().toBuffer(), owner._id)).id as string;
    };
    const now = Date.now();
    const campaign = await Campaign.create({ title: 'طريق آمن للجميع', slug: 'safe-road', description: 'شهر كامل من النصائح البسيطة التي تحمي الأرواح على الطريق.', startsAt: new Date(now - 7 * 864e5), endsAt: new Date(now + 21 * 864e5), isPublished: true, isFeatured: true, createdBy: owner._id } as never) as any;
    const samples = [
      { c: 'cybersecurity', lang: 'fr', title: 'Un bon mot de passe est surtout un mot de passe long', d: 'Trois ou quatre mots sans rapport entre eux sont plus faciles à retenir et plus difficiles à deviner qu’un mot court rempli de symboles.\n\nUtilisez un mot de passe différent pour chaque service, et un gestionnaire pour ne pas avoir à les retenir.', imgs: 2, hi: true },
      { c: 'road-safety', lang: 'ar', title: 'حزام الأمان في كل رحلة، حتى القصيرة', d: 'اربط حزام الأمان قبل تشغيل السيارة، في المقاعد الأمامية والخلفية.\n\nتأكد من جلوس الأطفال في مقعد مناسب لأعمارهم وأحجامهم.', imgs: 1, camp: true, hi: true },
      { c: 'environment', lang: 'fr', title: 'Réutiliser avant de recycler', d: 'Le recyclage est utile, mais l’objet que l’on réutilise ne demande ni nouvelle matière ni nouvelle énergie.\n\nUne gourde, un sac en tissu, une boîte en verre : trois gestes simples pour commencer.', imgs: 3 },
      { c: 'health', lang: 'ar', title: 'اغسل يديك بالماء والصابون', d: 'غسل اليدين بالماء والصابون من أبسط الطرق للحد من انتشار الجراثيم، خاصة قبل الأكل وبعد استعمال المرحاض.', imgs: 1, src: [{ label: 'WHO: Hand hygiene', url: 'https://www.who.int/teams/integrated-health-services/infection-prevention-control/hand-hygiene' }] },
      { c: 'education', lang: 'ar', title: 'عشر دقائق من القراءة كل يوم', d: 'اختر وقتًا ثابتًا وكتابًا تحبه. الاستمرار أهم من عدد الصفحات.', imgs: 0 },
      { c: 'road-safety', lang: 'fr', title: 'Au volant, le téléphone attendra', d: 'Lire un message détourne les yeux de la route pendant plusieurs secondes. Activez le mode conduite avant de démarrer.', imgs: 0, camp: true },
      { c: 'society', lang: 'ar', title: 'تحقّق قبل أن تشارك', d: 'قبل مشاركة خبر، اسأل: من المصدر؟ ما التاريخ؟ هل نشرته جهات أخرى موثوقة؟', imgs: 1 },
    ] as const;
    for (const [i, s] of samples.entries()) {
      const c = await cat(s.c);
      const images = [];
      for (let k = 0; k < s.imgs; k++) images.push({ mediaId: await art(c.color, i * 3 + k + 1), alt: s.lang === 'ar' ? 'دوائر متّحدة المركز بلون الفئة' : 'Cercles concentriques aux couleurs de la catégorie' });
      const id = await createPost({ title: s.title, description: s.d, lang: s.lang, categoryId: c.id, campaignId: 'camp' in s ? campaign.id : null, images, sources: 'src' in s ? [...s.src] : [], isHighlighted: 'hi' in s, commentsEnabled: true }, actor);
      await setPostStatus(id, 'published', actor);
      await Post.updateOne({ _id: id }, { publishedAt: new Date(now - (samples.length - i) * 7 * 3600e3) });
    }
    console.log(`${samples.length} sample posts added (development only).`);
  }
}
await mongoose.disconnect();
