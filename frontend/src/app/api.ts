import { createApi, type BaseQueryFn } from '@reduxjs/toolkit/query/react';
import type { AxiosRequestConfig } from 'axios';
import { request, sessionHint, type ApiError } from '@/lib/http';
import type { Activity, AdminCampaign, AdminCategory, AdminComment, AdminPost, AdminUser, Campaign, Category, Comment, DayTotals, Me, Paged, Post, Slice, Text, Totals } from './types';

const baseQuery: BaseQueryFn<AxiosRequestConfig | string, unknown, ApiError, object, any> = async (arg) => {
  const r = await request(typeof arg === 'string' ? { url: arg } : arg);
  return r.error ? { error: r.error } : { data: r.data, meta: r.meta };
};
const slice = <T,>(items: T[], meta: any): Slice<T> => ({ items, nextCursor: meta?.nextCursor ?? null });
const paged = <T,>(items: T[], meta: any): Paged<T> => ({ items, page: meta.page, pages: meta.pages, total: meta.total });
const cursors = { initialPageParam: '', getNextPageParam: (last: Slice<unknown>) => last.nextCursor ?? undefined };

export interface FeedArgs { category?: string; campaign?: string; q?: string; sort?: string; lang?: string }
export interface Range { from: string; to: string; categoryId?: string }
export interface SettingsData { registrationMode: 'auto' | 'manual'; commentsEnabled: boolean; minimumAge: number | null }

export const api = createApi({
  baseQuery,
  tagTypes: ['Me', 'Feed', 'Post', 'Comments', 'Saved', 'Categories', 'Campaigns', 'AdminPosts', 'AdminComments', 'Users', 'Settings', 'Stats', 'Config'],
  refetchOnReconnect: true,
  endpoints: (b) => ({
    config: b.query<{ minimumAge: number | null; commentsEnabled: boolean; turnstileSiteKey: string | null; adminTwoFactor: boolean }, void>({ query: () => '/config', providesTags: ['Config'] }),
    // null means "not signed in", which is a normal answer rather than an error
    me: b.query<Me | null, void>({
      queryFn: async () => {
        if (!sessionHint.get()) return { data: null };
        const r = await request<Me>({ url: '/me' });
        return r.error ? (r.error.status === 401 ? { data: null } : { error: r.error }) : { data: r.data! };
      },
      providesTags: ['Me'],
    }),
    status: b.query<{ state: string; suspension: { reason: string; endsAt: string } | null }, void>({ query: () => '/me/status', keepUnusedDataFor: 0 }),
    send: b.mutation<any, AxiosRequestConfig>({ query: (c) => c }),

    feed: b.infiniteQuery<Slice<Post>, FeedArgs, string>({
      infiniteQueryOptions: cursors,
      query: ({ queryArg, pageParam }) => ({ url: '/posts', params: { ...queryArg, cursor: pageParam || undefined } }),
      transformResponse: slice<Post>, providesTags: ['Feed'],
    }),
    highlights: b.query<Post[], void>({ query: () => '/posts?highlighted=true&limit=4', providesTags: ['Feed'] }),
    post: b.query<Post, string>({ query: (slug) => `/posts/${encodeURIComponent(slug)}`, providesTags: ['Post'] }),
    saved: b.infiniteQuery<Slice<Post>, void, string>({ infiniteQueryOptions: cursors, query: ({ pageParam }) => ({ url: '/me/saved', params: { cursor: pageParam || undefined } }), transformResponse: slice<Post>, providesTags: ['Saved'] }),
    comments: b.infiniteQuery<Slice<Comment>, string, string>({ infiniteQueryOptions: cursors, query: ({ queryArg, pageParam }) => ({ url: `/posts/${queryArg}/comments`, params: { cursor: pageParam || undefined } }), transformResponse: slice<Comment>, providesTags: ['Comments'] }),
    categories: b.query<Category[], void>({ query: () => '/categories', providesTags: ['Categories'] }),
    campaigns: b.query<Campaign[], void>({ query: () => '/campaigns', providesTags: ['Campaigns'] }),
    campaign: b.query<Campaign, string>({ query: (slug) => `/campaigns/${encodeURIComponent(slug)}`, providesTags: ['Campaigns'] }),

    overview: b.query<Record<'users' | 'admins' | 'pending' | 'posts' | 'published' | 'draft' | 'hidden' | 'reactions', number> & { recent: Activity[]; series: DayTotals[] }, void>({ query: () => '/admin/overview', providesTags: ['Stats'] }),
    adminPosts: b.query<Paged<AdminPost>, object>({ query: (params) => ({ url: '/admin/posts', params }), transformResponse: paged<AdminPost>, providesTags: ['AdminPosts'] }),
    adminPost: b.query<AdminPost, string>({ query: (id) => `/admin/posts/${id}`, keepUnusedDataFor: 0, providesTags: ['AdminPosts'] }),
    adminCategories: b.query<AdminCategory[], void>({ query: () => '/admin/categories', providesTags: ['Categories'] }),
    adminCampaigns: b.query<AdminCampaign[], void>({ query: () => '/admin/campaigns', providesTags: ['Campaigns'] }),
    adminComments: b.query<Paged<AdminComment>, object>({ query: (params) => ({ url: '/admin/comments', params }), transformResponse: paged<AdminComment>, providesTags: ['AdminComments'] }),
    users: b.query<Paged<AdminUser>, object>({ query: (params) => ({ url: '/admin/users', params }), transformResponse: paged<AdminUser>, providesTags: ['Users'] }),
    activity: b.query<Paged<Activity>, object>({ query: (params) => ({ url: '/admin/activity', params }), transformResponse: paged<Activity>, keepUnusedDataFor: 0 }),
    settings: b.query<SettingsData & { services: Record<string, boolean>; timeZone: string }, void>({ query: () => '/admin/settings', providesTags: ['Settings'] }),
    usersReport: b.query<{ total: number; admins: number; activatedAtEnd: number; growth: number | null; registrations: number; active: { day: string; dau: number; wau: number; mau: number } | null; series: { day: string; registrations: number; activated: number; dau: number; wau: number; mau: number }[]; retention: { week: string; users: number; weeks: number[] }[] }, Range>({ query: (params) => ({ url: '/admin/analytics/users', params: { from: params.from, to: params.to } }), providesTags: ['Stats'] }),
    contentReport: b.query<{ statuses: Record<string, number>; posts: (Totals & { id: string; title: string; slug: string; status: string; category: Text | null })[] }, Range>({ query: (params) => ({ url: '/admin/analytics/content', params }), providesTags: ['Stats'] }),
    categoriesReport: b.query<(Totals & { id: string; name: Text; color: string; growth: number | null })[], Range>({ query: (params) => ({ url: '/admin/analytics/categories', params }), providesTags: ['Stats'] }),
    engagementReport: b.query<{ total: Totals; growth: { views: number | null; engagements: number | null }; series: DayTotals[]; searches: { term: string; searches: number }[] }, Range>({ query: (params) => ({ url: '/admin/analytics/engagement', params }), providesTags: ['Stats'] }),
    campaignsReport: b.query<(Totals & { id: string; title: string; startsAt: string; endsAt: string; posts: number; days: number; engagementsPerPostPerDay: number | null })[], void>({ query: () => '/admin/analytics/campaigns', providesTags: ['Stats'] }),
  }),
});
export const {
  useConfigQuery, useMeQuery, useStatusQuery, useSendMutation, useFeedInfiniteQuery, useHighlightsQuery, usePostQuery, useSavedInfiniteQuery, useCommentsInfiniteQuery, useCategoriesQuery, useCampaignsQuery, useCampaignQuery,
  useOverviewQuery, useAdminPostsQuery, useAdminPostQuery, useAdminCategoriesQuery, useAdminCampaignsQuery, useAdminCommentsQuery, useUsersQuery, useActivityQuery, useSettingsQuery,
  useUsersReportQuery, useContentReportQuery, useCategoriesReportQuery, useEngagementReportQuery, useCampaignsReportQuery,
} = api;
