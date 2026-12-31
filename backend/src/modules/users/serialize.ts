import { accountState, type UserDoc } from '../../models';

/** What people see about themselves. */
export const privateUser = (u: UserDoc) => ({
  id: u.id as string, displayName: u.displayName, email: u.email, role: u.role, isOwner: u.isOwner, locale: u.locale, state: accountState(u),
  twoFactor: !!u.totp?.enabledAt, createdAt: (u as unknown as { createdAt: Date }).createdAt,
});
/** What administrators see about others. */
export const adminUser = (u: any) => ({
  id: String(u._id), displayName: u.displayName, email: u.email, role: u.role, isOwner: !!u.isOwner, state: accountState(u),
  activatedAt: u.activatedAt, approvalStatus: u.approvalStatus, createdAt: u.createdAt, twoFactor: !!u.totp?.enabledAt,
  suspension: u.suspension ? { reason: u.suspension.reason, startsAt: u.suspension.startsAt, endsAt: u.suspension.endsAt, by: u.suspension.by?.displayName ?? null } : null,
  ban: u.ban ? { reason: u.ban.reason, startsAt: u.ban.startsAt, by: u.ban.by?.displayName ?? null } : null,
  createdByAdmin: !!u.createdBy,
});
