// Design tokens from the Etsawaa Team design system (home design 11).
// Same values as the approved prototype; light and dark everywhere.

export type ThemeName = 'light' | 'dark';

const light = {
  hero: '#D3121B',
  heroDeep: '#A50E15',
  onHero: '#FFFFFF',
  onHeroSoft: 'rgba(255,255,255,0.16)',
  surface: '#F5F3F3',
  card: '#FFFFFF',
  cardAlt: '#FBF8F8',
  ink: '#1B1416',
  inkMuted: '#6B6062',
  inkFaint: '#75696B',
  line: '#EEE6E6',
  brand: '#C8101A',
  brandSoft: '#FBE4E5',
  blue: '#1F4FCC',
  blueSoft: '#E4EBFB',
  badge: '#E5484D',
  ok: '#15803D',
  okSoft: '#E3F4E8',
  warn: '#B45309',
  warnSoft: '#FDF0DC',
  skeleton: '#E9E3E3',
  skeletonSoft: '#F4EFEF',
  scrim: 'rgba(10,5,6,0.45)',
};

const dark: typeof light = {
  hero: '#7D0C12',
  heroDeep: '#5C080D',
  onHero: '#FFFFFF',
  onHeroSoft: 'rgba(255,255,255,0.12)',
  surface: '#110D0E',
  card: '#1B1517',
  cardAlt: '#221B1D',
  ink: '#F4EEEE',
  inkMuted: '#B5A8AA',
  inkFaint: '#A3989A',
  line: '#30272A',
  brand: '#FF8A8F',
  brandSoft: '#351A1C',
  blue: '#8EAEFF',
  blueSoft: '#17213D',
  badge: '#E5484D',
  ok: '#4ADE80',
  okSoft: '#12301E',
  warn: '#FBBF24',
  warnSoft: '#33270F',
  skeleton: '#2A2225',
  skeletonSoft: '#221B1D',
  scrim: 'rgba(0,0,0,0.55)',
};

export const palettes = { light, dark };
export type Palette = typeof light;

/** Merchant status colours: identical in both themes (portal values). */
export const STATUS = {
  lead: { bg: '#6D28D9', fg: '#FFFFFF' },
  awaiting_response: { bg: '#F5B301', fg: '#3B2A00' },
  initial_approval: { bg: '#1D4ED8', fg: '#FFFFFF' },
  on_hold: { bg: '#EA580C', fg: '#FFFFFF' },
  onboarded: { bg: '#15803D', fg: '#FFFFFF' },
  rejected: { bg: '#C81E1E', fg: '#FFFFFF' },
} as const;
export type StatusKey = keyof typeof STATUS;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 18, xxl: 22, xxxl: 30 } as const;
export const radius = { chip: 12, button: 16, timeline: 18, quick: 20, card: 24, sheet: 30, pill: 999 } as const;

export const font = {
  regular: 'Tajawal_400Regular',
  medium: 'Tajawal_500Medium',
  bold: 'Tajawal_700Bold',
  heavy: 'Tajawal_800ExtraBold',
} as const;

export const type = {
  title: { fontFamily: font.heavy, fontSize: 19, lineHeight: 24 },
  h2: { fontFamily: font.heavy, fontSize: 18, lineHeight: 24 },
  h3: { fontFamily: font.heavy, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22 },
  bodyBold: { fontFamily: font.bold, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: font.medium, fontSize: 13, lineHeight: 19 },
  xs: { fontFamily: font.medium, fontSize: 12, lineHeight: 17 },
  number: { fontFamily: font.heavy, fontSize: 26, lineHeight: 30 },
} as const;
