import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { CATEGORY_ICONS, LANGS, POST_STATUSES } from '@shared';

const localized = { ar: { type: String, default: '' }, fr: { type: String, default: '' } };
const oid = Schema.Types.ObjectId;
const image = { mediaId: { type: oid, ref: 'Media' }, publicId: String, url: String, width: Number, height: Number, alt: { type: String, default: '' } };

const categorySchema = new Schema({
  name: localized, description: localized,
  slug: { type: String, required: true },
  icon: { type: String, enum: CATEGORY_ICONS, required: true },
  color: { type: String, required: true },
  image: { type: new Schema(image, { _id: false }), default: null },
  isActive: { type: Boolean, default: true },
  requiresSources: { type: Boolean, default: false },
  order: { type: Number, default: 0 },
}, { timestamps: true });
categorySchema.index({ slug: 1 }, { unique: true });
export type CategoryDoc = HydratedDocument<InferSchemaType<typeof categorySchema>>;
export const Category = model('Category', categorySchema);

const campaignSchema = new Schema({
  title: { type: String, required: true }, slug: { type: String, required: true }, description: { type: String, default: '' },
  image: { type: new Schema(image, { _id: false }), default: null },
  startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  isPublished: { type: Boolean, default: false }, isFeatured: { type: Boolean, default: false },
  createdBy: { type: oid, ref: 'User' },
}, { timestamps: true });
campaignSchema.index({ slug: 1 }, { unique: true });
campaignSchema.index({ isPublished: 1, startsAt: -1 });
export type CampaignDoc = HydratedDocument<InferSchemaType<typeof campaignSchema>>;
export const Campaign = model('Campaign', campaignSchema);

const count = { type: Number, default: 0 };
const postSchema = new Schema({
  title: { type: String, required: true, maxlength: 160 }, slug: { type: String, required: true },
  description: { type: String, required: true, maxlength: 8000 },
  searchText: { type: String, default: '', select: false },
  lang: { type: String, enum: LANGS, required: true },
  categoryId: { type: oid, ref: 'Category', required: true },
  campaignId: { type: oid, ref: 'Campaign', default: null },
  images: [new Schema(image, { _id: false })],
  sources: [new Schema({ label: String, url: String }, { _id: false })],
  createdBy: { type: oid, ref: 'User', required: true }, // internal only; see publicPost()
  status: { type: String, enum: POST_STATUSES, default: 'draft', required: true },
  isHighlighted: { type: Boolean, default: false },
  commentsEnabled: { type: Boolean, default: true },
  // Cached totals. The engagement collections are the truth; a nightly job reconciles.
  counts: { reactions: count, comments: count, saves: count, shares: count, views: count },
  publishedAt: { type: Date, default: null },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });
postSchema.index({ slug: 1 }, { unique: true });
postSchema.index({ status: 1, publishedAt: -1, _id: -1 });
postSchema.index({ status: 1, categoryId: 1, publishedAt: -1, _id: -1 });
postSchema.index({ status: 1, 'counts.reactions': -1, publishedAt: -1 });
postSchema.index({ campaignId: 1 }, { partialFilterExpression: { campaignId: { $type: 'objectId' } } });
postSchema.index({ deletedAt: 1 }, { partialFilterExpression: { deletedAt: { $type: 'date' } } });
export type PostDoc = HydratedDocument<InferSchemaType<typeof postSchema>>;
export const Post = model('Post', postSchema);

// Every uploaded file. Unattached uploads are cleaned up after a day.
const mediaSchema = new Schema({
  publicId: { type: String, required: true }, url: { type: String, required: true }, width: Number, height: Number,
  storage: { type: String, enum: ['cloudinary', 'local'], required: true },
  uploadedBy: { type: oid, ref: 'User' }, attached: { type: Boolean, default: false },
}, { timestamps: true });
mediaSchema.index({ attached: 1, updatedAt: 1 });
export const Media = model('Media', mediaSchema);
