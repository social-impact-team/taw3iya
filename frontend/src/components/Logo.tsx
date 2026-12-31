/** Awareness spreading outward from one voice. */
export const Mark = ({ size = 36 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0"><rect width="48" height="48" rx="13" fill="#0F766E" /><circle cx="15" cy="33" r="5" fill="#fff" /><path d="M15 20.5A12.5 12.5 0 0 1 27.5 33M15 11.5A21.5 21.5 0 0 1 36.5 33" fill="none" stroke="#2DD4BF" strokeWidth="4.5" strokeLinecap="round" /></svg>
);
export const Logo = ({ light }: { light?: boolean }) => (
  <span className="flex items-center gap-2.5"><Mark /><span dir="ltr" className="leading-none"><span className={`block text-lg font-bold tracking-tight ${light ? 'text-white' : 'text-primary'}`}>TAW3IYA</span><span lang="ar" className={`mt-0.5 block text-sm ${light ? 'text-turquoise' : 'text-ink'}`}>توعية</span></span></span>
);
/** The mark's arcs at poster scale, used behind campaign banners and text-only posts. */
export const Arcs = ({ className }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 400 400" className={className} fill="none" stroke="currentColor" strokeWidth="26" strokeLinecap="round"><circle cx="40" cy="360" r="22" fill="currentColor" stroke="none" />{[90, 160, 230, 300].map((r) => <path key={r} d={`M40 ${360 - r}A${r} ${r} 0 0 1 ${40 + r} 360`} />)}</svg>
);
