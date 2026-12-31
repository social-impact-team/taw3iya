import type { ClientSession } from 'mongoose';
import { ActivityLog } from '../../models';

const DAY = 864e5;
interface Entry {
  actorId?: unknown; action: string; targetType?: string; targetId?: unknown; targetLabel?: string;
  changes?: Record<string, unknown>; requestId?: unknown;
}
/** Append-only audit trail. Never pass passwords, tokens or codes in `changes`. */
export async function logActivity(e: Entry, session?: ClientSession) {
  const days = e.action.startsWith('auth.') ? 90 : 730;
  await ActivityLog.create([{ ...e, requestId: e.requestId ? String(e.requestId) : undefined, expiresAt: new Date(Date.now() + days * DAY) }] as any[], { session });
}
