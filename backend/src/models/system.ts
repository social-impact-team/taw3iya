import { model, Schema, type Model } from 'mongoose';

const oid = Schema.Types.ObjectId;

const activitySchema = new Schema({
  actorId: { type: oid, ref: 'User', default: null }, action: { type: String, required: true },
  targetType: String, targetId: { type: oid, default: null }, targetLabel: String,
  changes: { type: Schema.Types.Mixed, default: null }, requestId: String,
  expiresAt: { type: Date, required: true },
}, { timestamps: { createdAt: true, updatedAt: false } });
activitySchema.index({ createdAt: -1 });
activitySchema.index({ actorId: 1, createdAt: -1 });
activitySchema.index({ targetId: 1, createdAt: -1 });
activitySchema.index({ action: 1, createdAt: -1 });
activitySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const ActivityLog = model('ActivityLog', activitySchema);

export const EVENT_RETENTION_DAYS = 90;
const eventSchema = new Schema({
  _id: String, // event id; duplicates are rejected by the database
  type: { type: String, required: true }, schemaVersion: { type: Number, default: 1 },
  actorKey: { type: String, required: true }, isAuthenticated: { type: Boolean, required: true },
  postId: { type: oid, default: null }, categoryId: { type: oid, default: null }, campaignId: { type: oid, default: null },
  occurredAt: { type: Date, required: true }, meta: { type: Schema.Types.Mixed, default: undefined },
}, { versionKey: false });
eventSchema.index({ occurredAt: 1 }, { expireAfterSeconds: EVENT_RETENTION_DAYS * 86400 });
eventSchema.index({ type: 1, occurredAt: 1 });
eventSchema.index({ actorKey: 1, postId: 1, type: 1, occurredAt: -1 });
export const AnalyticsEvent = model('AnalyticsEvent', eventSchema);

const metricSchema = new Schema({
  day: { type: String, required: true }, scope: { type: String, enum: ['platform', 'post', 'category', 'campaign'], required: true },
  scopeId: { type: oid, default: null }, categoryId: { type: oid, default: null },
  metrics: { type: Schema.Types.Mixed, required: true }, computedAt: { type: Date, required: true },
}, { versionKey: false });
metricSchema.index({ scope: 1, scopeId: 1, day: 1 }, { unique: true });
metricSchema.index({ day: 1, scope: 1 });
export const DailyMetric = model('DailyMetric', metricSchema);

const ttl = (name: string, fields: Record<string, unknown>) => {
  const s = new Schema({ _id: String, ...fields, expiresAt: Date } as any, { versionKey: false });
  s.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  return model(name, s) as unknown as Model<any>;
};
/** Random value for hashing anonymous visitors. Deleted after its day, so old hashes cannot be reproduced. */
export const DailySalt = ttl('DailySalt', { salt: String });
export const RateCounter = ttl('RateCounter', { count: Number });
export const JobLock = ttl('JobLock', { holder: String });

const settingsSchema = new Schema({
  _id: { type: String, default: 'site' },
  registrationMode: { type: String, enum: ['auto', 'manual'], default: 'auto' },
  commentsEnabled: { type: Boolean, default: true },
  minimumAge: { type: Number, default: null },
}, { timestamps: true });
export const Settings = model('Settings', settingsSchema);
export const getSettings = async () => (await Settings.findById('site').lean()) ?? { registrationMode: 'auto' as const, commentsEnabled: true, minimumAge: null };
