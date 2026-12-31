import { Baby, BookOpen, Brain, Car, Coins, Cpu, Droplets, Flame, Globe, GraduationCap, HeartPulse, Leaf, Megaphone, Palette, Scale, ShieldCheck, Users, Utensils, type LucideIcon } from 'lucide-react';

export const categoryIcons: Record<string, LucideIcon> = {
  'heart-pulse': HeartPulse, leaf: Leaf, 'graduation-cap': GraduationCap, cpu: Cpu, 'shield-check': ShieldCheck, users: Users, car: Car, coins: Coins, palette: Palette,
  baby: Baby, droplets: Droplets, flame: Flame, scale: Scale, megaphone: Megaphone, 'book-open': BookOpen, globe: Globe, brain: Brain, utensils: Utensils,
};
export function CategoryIcon({ name, size = 20 }: { name: string; size?: number }) { const I = categoryIcons[name] ?? BookOpen; return <I size={size} aria-hidden />; }
