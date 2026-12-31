import type { AccountState, Lang, PostStatus, Role } from '@shared';

export type Text = { ar: string; fr: string };
export interface Me { id: string; displayName: string; email: string; role: Role; isOwner: boolean; locale: Lang; state: AccountState; twoFactor: boolean; createdAt: string }
export interface Image { url: string; width: number; height: number; alt: string }
export interface CategoryRef { id: string; slug: string; name: Text; color: string; icon: string }
export interface Category extends CategoryRef { description: Text; image: (Image & { mediaId: string }) | null; order: number; posts: number; requiresSources: boolean }
export interface AdminCategory extends Category { isActive: boolean }
export interface Campaign { id: string; slug: string; title: string; description: string; startsAt: string; endsAt: string; phase: 'upcoming' | 'running' | 'ended'; isFeatured: boolean; image: (Image & { mediaId: string }) | null }
export interface AdminCampaign extends Campaign { isPublished: boolean; posts: number }
export interface Post {
  id: string; slug: string; title: string; description: string; lang: Lang; category: CategoryRef | null; campaign: { id: string; slug: string; title: string } | null;
  images: Image[]; sources: { label: string; url: string }[]; counts: { reactions: number; comments: number; shares: number };
  isHighlighted: boolean; commentsEnabled: boolean; publishedAt: string; viewer: { reaction: string | null; saved: boolean };
}
export interface AdminPost extends Omit<Post, 'counts' | 'images' | 'viewer'> { status: PostStatus; images: (Image & { mediaId: string })[]; counts: Post['counts'] & { saves: number; views: number }; createdBy: string | null; createdAt: string; updatedAt: string }
export interface Comment { id: string; body: string; author: string | null; mine: boolean; createdAt: string; editedAt: string | null }
export interface AdminComment extends Comment { status: 'visible' | 'hidden'; authorId: string | null; post: { id: string; title: string; slug: string } | null }
export interface AdminUser {
  id: string; displayName: string; email: string; role: Role; isOwner: boolean; state: AccountState; activatedAt: string | null; createdAt: string; twoFactor: boolean; createdByAdmin: boolean;
  suspension: { reason: string; endsAt: string; by: string | null } | null; ban: { reason: string; startsAt: string; by: string | null } | null;
}
export interface Activity { id: string; action: string; actor: string | null; targetType?: string; targetLabel: string | null; changes: Record<string, unknown> | null; at: string }
export interface Paged<T> { items: T[]; page: number; pages: number; total: number }
export interface Slice<T> { items: T[]; nextCursor: string | null }
export interface Totals { views: number; reactions: number; comments: number; shares: number; saves: number; engagements: number; engagementRate: number | null }
export type DayTotals = Totals & { day: string };
