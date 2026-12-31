import { model, Schema } from 'mongoose';
import { REACTION_TYPES } from '@shared';

const user = { type: Schema.Types.ObjectId, ref: 'User', required: true } as const;
const post = { type: Schema.Types.ObjectId, ref: 'Post', required: true } as const;

const reactionSchema = new Schema({ userId: user, postId: post, type: { type: String, enum: REACTION_TYPES, required: true } }, { timestamps: true });
reactionSchema.index({ userId: 1, postId: 1 }, { unique: true });
reactionSchema.index({ postId: 1 });
export const Reaction = model('Reaction', reactionSchema);

const savedSchema = new Schema({ userId: user, postId: post }, { timestamps: true });
savedSchema.index({ userId: 1, postId: 1 }, { unique: true });
savedSchema.index({ userId: 1, createdAt: -1, _id: -1 });
savedSchema.index({ postId: 1 });
export const SavedPost = model('SavedPost', savedSchema);

const commentSchema = new Schema({
  postId: post, userId: user, body: { type: String, default: '', maxlength: 1000 },
  status: { type: String, enum: ['visible', 'hidden', 'deleted'], default: 'visible', required: true },
  editedAt: { type: Date, default: null },
}, { timestamps: true });
commentSchema.index({ postId: 1, status: 1, createdAt: -1, _id: -1 });
commentSchema.index({ userId: 1 });
commentSchema.index({ status: 1, createdAt: -1 });
export const Comment = model('Comment', commentSchema);
