import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { api } from './api';
import type { Post } from './types';

export interface Toast { id: number; kind: 'ok' | 'error'; text: string }
let next = 1;
const toasts = createSlice({
  name: 'toasts', initialState: [] as Toast[],
  reducers: {
    toast: { reducer: (s, a: PayloadAction<Toast>) => { s.push(a.payload); if (s.length > 3) s.shift(); }, prepare: (text: string, kind: Toast['kind'] = 'ok') => ({ payload: { id: next++, kind, text } }) },
    dismiss: (s, a: PayloadAction<number>) => s.filter((t) => t.id !== a.payload),
  },
});
/** The person's latest choices, shown at once everywhere a post appears; undone if the server refuses. */
export interface Mine { liked: boolean; saved: boolean; reactions: number; comments: number }
const mine = createSlice({
  name: 'mine', initialState: {} as Record<string, Mine>,
  reducers: { setMine: (s, a: PayloadAction<{ id: string; value: Mine }>) => { s[a.payload.id] = a.payload.value; }, clearMine: () => ({}) },
});
export const { toast, dismiss } = toasts.actions;
export const { setMine, clearMine } = mine.actions;

export const makeStore = () => configureStore({ reducer: { [api.reducerPath]: api.reducer, toasts: toasts.reducer, mine: mine.reducer }, middleware: (d) => d().concat(api.middleware) });
export const store = makeStore();
export type State = ReturnType<typeof store.getState>;
export const useApp = useDispatch.withTypes<typeof store.dispatch>();
export const useAppSelector = useSelector.withTypes<State>();
export const useMine = (p: Post): Mine => useAppSelector((s) => s.mine[p.id]) ?? { liked: !!p.viewer.reaction, saved: p.viewer.saved, reactions: p.counts.reactions, comments: p.counts.comments };
