/**
 * «نبرة الدولة»: a quiet secondary accent per delegation country. Never replaces the gold/navy brand;
 * it only tints borders, selvedge threads and one ribbon so Egypt does not look like Oman.
 * `light`/`dark` are for the two themes; contrast against --surface is >= 3:1 for non-text use.
 */
export interface CountryTone { iso: string; light: string; dark: string; greeting: { ar: string; en: string } }

const T = (iso: string, light: string, dark: string, ar: string, en: string): CountryTone => ({ iso, light, dark, greeting: { ar, en } });

export const COUNTRY_TONES: Record<string, CountryTone> = {
  KW: T('KW', '#2B6548', '#5FA883', 'حيّاكم الله', 'Welcome'),
  SA: T('SA', '#1F6B4A', '#5FB38C', 'حيّاكم الله', 'Welcome'),
  AE: T('AE', '#9B2B2B', '#D77B7B', 'مرحبًا بكم', 'Welcome'),
  QA: T('QA', '#7A2A45', '#C98098', 'أهلًا بكم', 'Welcome'),
  BH: T('BH', '#9B2B2B', '#D77B7B', 'أهلًا بكم', 'Welcome'),
  OM: T('OM', '#8F2F2A', '#D98A85', 'أهلًا وسهلًا', 'Welcome'),
  EG: T('EG', '#7A5A1F', '#D4B26A', 'أهلًا وسهلًا', 'Welcome'),
  JO: T('JO', '#8A2B2B', '#D58A8A', 'أهلًا وسهلًا', 'Welcome'),
  LB: T('LB', '#2D6A4F', '#7DBB9C', 'أهلًا وسهلًا', 'Welcome'),
  IQ: T('IQ', '#7A2A2A', '#C98585', 'هلا بكم', 'Welcome'),
  SY: T('SY', '#2D6A4F', '#7DBB9C', 'أهلًا وسهلًا', 'Welcome'),
  PS: T('PS', '#2D6A4F', '#7DBB9C', 'أهلًا وسهلًا', 'Welcome'),
  MA: T('MA', '#9B2B2B', '#D77B7B', 'مرحبًا بكم', 'Welcome'),
  TN: T('TN', '#9B2B2B', '#D77B7B', 'مرحبًا بكم', 'Welcome'),
  DZ: T('DZ', '#2D6A4F', '#7DBB9C', 'مرحبًا بكم', 'Welcome'),
  LY: T('LY', '#2D6A4F', '#7DBB9C', 'مرحبًا بكم', 'Welcome'),
  SD: T('SD', '#7A2A2A', '#C98585', 'أهلًا بكم', 'Welcome'),
  CN: T('CN', '#9B1C1C', '#E08A8A', '欢迎 · أهلًا بكم', 'Welcome · 欢迎'),
  FR: T('FR', '#2B4A8A', '#8FA8E0', 'مرحبًا بكم', 'Bienvenue'),
  GB: T('GB', '#2B3F7A', '#8FA0D6', 'مرحبًا بكم', 'Welcome'),
  US: T('US', '#2B3F7A', '#8FA0D6', 'مرحبًا بكم', 'Welcome'),
  JP: T('JP', '#9B2B3A', '#E08A98', 'أهلًا بكم', 'ようこそ · Welcome'),
  TR: T('TR', '#9B2B2B', '#D77B7B', 'مرحبًا بكم', 'Hoş geldiniz'),
};
export const NEUTRAL_TONE: CountryTone = T('', '#A8834A', '#C9A66B', 'أهلًا بكم', 'Welcome');

export function toneFor(iso?: string | null): CountryTone {
  return (iso && COUNTRY_TONES[iso.toUpperCase()]) || NEUTRAL_TONE;
}
