import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isEasyToGuess } from '@shared';
import { makeStore, setMine } from '@/app/store';
import { Confirm, errorText, fieldError, PasswordInput } from '@/components/ui';
import { ar } from '@/i18n/ar';
import { fr } from '@/i18n/fr';
import '@/i18n';
import { img, pct, pick } from '@/lib/format';

afterEach(cleanup);
const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
const vars = (o: object): Record<string, string> => Object.fromEntries(keys(o).map((k) => { const parts = k.split('.'); let v: any = o; if (k.startsWith('admin.actions.')) v = (o as any).admin.actions[k.slice(14)]; else for (const p of parts) v = v[p]; return [k, (v.match(/{{\w+}}/g) ?? []).sort().join()]; }));

describe('translations', () => {
  it('have the same entries and the same placeholders in both languages', () => { expect(vars(ar)).toEqual(vars(fr)); });
  it('are never empty', () => { for (const l of [ar, fr]) expect(JSON.stringify(l)).not.toMatch(/:""/); });
});
describe('password strength', () => {
  it.each(['password12', 'Password123!', '1234567890', 'qwertyuiop', 'Taw3iya2026', 'admin12345', 'aaaaaaaaaa', 'passwordpassword'])('refuses %s', (p) => expect(isEasyToGuess(p)).toBe(true));
  it.each(['une phrase plutôt longue', 'correct-horse-battery', 'قهوة الصباح مع أمي', 'x7Kq!pZ20vLm'])('accepts %s', (p) => expect(isEasyToGuess(p)).toBe(false));
});
describe('interface pieces', () => {
  const inStore = (n: React.ReactNode) => render(<Provider store={makeStore()}>{n}</Provider>);
  it('shows and hides a password', async () => {
    inStore(<PasswordInput label="Code secret" name="p" />);
    const box = screen.getByLabelText('Code secret');
    expect(box.getAttribute('type')).toBe('password');
    await userEvent.click(screen.getByRole('button'));
    expect(box.getAttribute('type')).toBe('text');
  });
  it('acts only when confirmed', async () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
    const yes = vi.fn();
    const no = vi.fn();
    inStore(<Confirm title="Sure?" action="Delete it" onConfirm={yes} onClose={no} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete it' }));
    expect(yes).toHaveBeenCalledOnce();
  });
  it('explains server errors, including unknown ones', () => {
    const t = (k: string, o?: any) => (k === 'errors.STRANGE' ? o.defaultValue : k);
    expect(errorText(t, { code: 'BAD_PASSWORD' })).toBe('errors.BAD_PASSWORD');
    expect(errorText(t, { code: 'STRANGE' })).toBe('errors.INTERNAL_ERROR');
    expect(fieldError(t, { status: 422, code: 'VALIDATION_ERROR', details: [{ path: 'password', code: 'too_common' }] }, 'password')).toBe('errors.too_common');
  });
});
describe('helpers', () => {
  it('requests sized images only from Cloudinary', () => { expect(img('/uploads/a.webp', 200)).toBe('/uploads/a.webp'); expect(img('https://res.cloudinary.com/x/image/upload/v1/a', 200)).toContain('w_200/v1/a'); });
  it('falls back between languages and never invents a rate', () => { expect(pick({ ar: '', fr: 'Santé' }, 'ar')).toBe('Santé'); expect(pct(null, 'fr')).toBe('–'); });
  it('keeps each person’s choice in the store', () => { const s = makeStore(); s.dispatch(setMine({ id: '1', value: { liked: true, saved: false, reactions: 3, comments: 0 } })); expect(s.getState().mine['1'].reactions).toBe(3); });
});
