// Design tokens from the Etsawaa Team design system (home design 11).
// Same values as the approved prototype; light and dark everywhere.

export type ThemeName = 'light' | 'dark';

const light = {
  // Header (owner pick 2026-12-22): white, so the logo is clear. Never red and never navy.
  hero: '#FFFFFF',
  onHero: '#15171C',
  onHeroMuted: '#5C616B',
  onHeroSoft: '#F1F3F7', // cards and square buttons inside the header
  heroPress: '#E4E7ED',
  heroTrack: '#D9DDE5',
  accent: '#FFB800', // the logo's yellow: fills only, never text
  red: '#D3121B', // main buttons, active tab, middle tab button
  redDeep: '#A50E15',
  surface: '#F3F4F6',
  card: '#FFFFFF',
  cardAlt: '#F7F8FA',
  ink: '#15171C',
  inkMuted: '#5C616B',
  inkFaint: '#6A6F7A',
  line: '#E6E8ED',
  brand: '#C8101A',
  brandSoft: '#FBE4E5',
  blue: '#1F4FCC',
  blueSoft: '#E4EBFB',
  badge: '#E5484D',
  ok: '#15803D',
  okSoft: '#E3F4E8',
  warn: '#B45309',
  warnSoft: '#FDF0DC',
  skeleton: '#E2E5EA',
  skeletonSoft: '#ECEEF2',
  scrim: 'rgba(10,5,6,0.45)',
};

const dark: typeof light = {
  // Charcoal (owner pick 2026-12-13): neutral grays, the logo red for the main buttons.
  // The header is one step lighter than the page, so the rounded sheet still shows.
  hero: '#17181C',
  onHero: '#FFFFFF',
  onHeroMuted: '#B4B6BD',
  onHeroSoft: '#25272D',
  heroPress: '#30333A',
  heroTrack: '#3D4049',
  accent: '#FFB800',
  red: '#C8141C',
  redDeep: '#A50E15',
  surface: '#0E0F12',
  card: '#17181C',
  cardAlt: '#1E2025',
  ink: '#F2F2F3',
  inkMuted: '#A1A3AA',
  inkFaint: '#8E9098',
  line: '#2A2C32',
  brand: '#FF7A80',
  brandSoft: '#3A1416',
  blue: '#8EAEFF',
  blueSoft: '#18223A',
  badge: '#E5484D',
  ok: '#4ADE80',
  okSoft: '#12301E',
  warn: '#FBBF24',
  warnSoft: '#33270F',
  skeleton: '#24262B',
  skeletonSoft: '#1E2025',
  scrim: 'rgba(0,0,0,0.55)',
};

export const palettes = { light, dark };

/**
 * Light, cheerful number cards, one colour per meaning (owner, 2026-12-28; the website's "Cheerful light cards"):
 * pink = merchants, orange = products, blue = people and totals, yellow = time and profit, green = joined and paid.
 */
export type CardTone = 'blue' | 'green' | 'pink' | 'orange' | 'yellow';
export const cardTones: Record<ThemeName, Record<CardTone, { bg: string; fg: string }>> = {
  light: {
    blue: { bg: '#D8EFFF', fg: '#075381' }, green: { bg: '#D3F7E2', fg: '#05603A' }, pink: { bg: '#FFE0EE', fg: '#9B1254' },
    orange: { bg: '#FFE5D0', fg: '#8F3408' }, yellow: { bg: '#FFF0B8', fg: '#6E4600' },
  },
  dark: {
    blue: { bg: '#14344C', fg: '#A9DCFF' }, green: { bg: '#15382B', fg: '#8BE8B6' }, pink: { bg: '#472236', fg: '#FFB3D3' },
    orange: { bg: '#4A2A19', fg: '#FFC59A' }, yellow: { bg: '#423315', fg: '#FFDF80' },
  },
};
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
