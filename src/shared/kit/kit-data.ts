/**
 * «طقم المناسبة»: pure data layer shared by the printed kit, the guestbook and the phone place card.
 * Everything is derived from a WijahaResult (seating, timeline, checklist) or falls back to honest samples.
 */
import type { WijahaResult } from '../types';
import { COUNTRY_NAMES } from '../occasions';
import { eventSeed } from '../naqsh';

export interface KitGuest { id: string; name: string; title: string; rank: number; x?: number; y?: number }
export interface KitMoment { time?: string; title: string }
export interface KitEvent {
  id: string;
  title: string;
  iso: string | null;
  countryName: string;
  guests: KitGuest[];
  menu: string[];
  programme: KitMoment[];
  moments: KitMoment[];
  stepsDone: number;
  stepsTotal: number;
  progress: number;
  type: string;
  seed: string;
  layout: string;
}

const norm = (s: string) => s.replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();

const EXTRA_NAMES: Record<string, { ar: string; en: string }> = {
  EG: { ar: 'مصر', en: 'Egypt' }, JO: { ar: 'الأردن', en: 'Jordan' }, LB: { ar: 'لبنان', en: 'Lebanon' },
  CN: { ar: 'الصين', en: 'China' }, FR: { ar: 'فرنسا', en: 'France' }, GB: { ar: 'بريطانيا', en: 'United Kingdom' },
  US: { ar: 'الولايات المتحدة', en: 'United States' }, JP: { ar: 'اليابان', en: 'Japan' }, TR: { ar: 'تركيا', en: 'Turkey' },
  IQ: { ar: 'العراق', en: 'Iraq' }, MA: { ar: 'المغرب', en: 'Morocco' },
};

/** «السعودية» / «المملكة العربية السعودية» / "Saudi Arabia" -> SA. Unknown labels give null (neutral tone). */
export function isoFromLabel(label?: string | null): string | null {
  if (!label) return null;
  const q = norm(label);
  if (!q) return null;
  const all: Record<string, { ar: string; en: string }> = { ...COUNTRY_NAMES, ...EXTRA_NAMES };
  for (const [iso, n] of Object.entries(all)) {
    const a = norm(n.ar), e = norm(n.en).replace(/^the /, '');
    if (q === a || q === e || q.includes(a) || (e.length > 3 && q.includes(e))) return iso;
  }
  return null;
}
export function countryLabel(iso: string | null, ar: boolean): string {
  if (!iso) return '';
  const n = { ...COUNTRY_NAMES, ...EXTRA_NAMES }[iso];
  return n ? (ar ? n.ar : n.en) : '';
}

/** The correct form of address for a title, one calm sentence for the host's side of the place card. */
export function addressFor(title: string, ar: boolean): { form: string; etiquette: string } {
  const t = norm(title);
  if (/(سمو|امير|prince|royal)/.test(t)) return ar
    ? { form: 'سموّكم / صاحب السمو', etiquette: 'يُقدَّم على غيره في المصافحة، ولا يُبتدأ بالحديث الجانبي قبله.' }
    : { form: 'Your Highness', etiquette: 'Greet first, and let him open the conversation.' };
  if (/(وزير|minister)/.test(t)) return ar
    ? { form: 'معالي الوزير', etiquette: 'يُخاطَب بلقبه في أول اللقاء، ويُترك له تحديد الانتقال إلى الاسم.' }
    : { form: 'Your Excellency', etiquette: 'Use the title at first meeting; let him invite a lighter form.' };
  if (/(سفير|ambassador)/.test(t)) return ar
    ? { form: 'سعادة السفير', etiquette: 'يجلس إلى يمين المضيف أو يساره بحسب بروتوكول الجهة.' }
    : { form: 'Your Excellency', etiquette: 'Seat at the host\'s right or left by the host protocol.' };
  if (/(دكتور|د\.|dr|prof|استاذ)/.test(t)) return ar
    ? { form: 'الدكتور / الأستاذ', etiquette: 'اللقب الأكاديمي يسبق الاسم في التقديم والمخاطبة.' }
    : { form: 'Doctor / Professor', etiquette: 'Use the academic title before the name.' };
  return ar
    ? { form: 'سعادة الضيف الكريم', etiquette: 'قدّم الضيف باسمه ولقبه كاملين، وابدأ بالأعلى مقامًا.' }
    : { form: 'Honoured guest', etiquette: 'Introduce by full name and title, highest rank first.' };
}

const MENU_RE = /(طعام|مائدة|وجبة|ضيافة|قهوة|حلو|menu|dining|meal|food|dish|course|coffee|dessert)/i;

export function eventFromResult(id: string, r: WijahaResult, ar: boolean, titleOverride?: string): KitEvent {
  const countryChip = r.context.find((c) => c.key === 'country')?.label ?? '';
  const iso = isoFromLabel(countryChip);
  const seating = r.blocks.find((b) => b.type === 'seating');
  const seats = seating && seating.type === 'seating' ? seating.seats : [];
  const guests: KitGuest[] = seats
    .map((s, i) => ({ id: s.id, name: s.label, title: s.role ?? '', rank: s.rank ?? i + 1, x: s.x, y: s.y }))
    .sort((a, b) => a.rank - b.rank);

  const programme: KitMoment[] = [];
  for (const b of r.blocks) if (b.type === 'timeline') for (const d of b.days) for (const it of d.items) programme.push({ time: it.time, title: it.title });

  const menu: string[] = [];
  let done = 0, total = 0;
  for (const b of r.blocks) if (b.type === 'checklist') {
    for (const g of b.groups) for (const it of g.items) {
      total++; if (it.completed) done++;
      if (MENU_RE.test(g.title) || MENU_RE.test(it.text)) menu.push(it.text);
    }
  }
  const title = (titleOverride ?? r.title).trim();
  return {
    id, title, iso, countryName: countryLabel(iso, ar) || countryChip, guests, menu: menu.slice(0, 7),
    programme: programme.slice(0, 9), moments: programme.slice(0, 4), stepsDone: done, stepsTotal: total,
    progress: total ? done / total : 0, type: r.intent, layout: seating && seating.type === 'seating' ? seating.layout : 'majlis',
    seed: eventSeed({ id, title, country: iso ?? '', guests: guests.length, type: r.intent }),
  };
}

export const hasKitContent = (e: KitEvent) => e.guests.length > 0 || e.programme.length > 0 || e.menu.length > 0;

export function sampleEvent(ar: boolean): KitEvent {
  const g = (i: number, a: string, b: string, ta: string, tb: string, x: number, y: number): KitGuest => ({ id: `s${i}`, name: ar ? a : b, title: ar ? ta : tb, rank: i, x, y });
  const guests = [
    g(1, 'عبدالله بن سالم الراشد', 'Abdullah bin Salem Al-Rashid', 'معالي الوزير', 'His Excellency the Minister', 50, 20),
    g(2, 'د. ليلى حسن المنصوري', 'Dr. Layla Hassan Al-Mansouri', 'سعادة السفيرة', 'Her Excellency the Ambassador', 28, 30),
    g(3, 'يوسف إبراهيم الكندري', 'Yousef Ibrahim Al-Kandari', 'وكيل الوزارة', 'Under-Secretary', 72, 30),
    g(4, 'مها فهد العتيبي', 'Maha Fahad Al-Otaibi', 'مديرة المراسم', 'Director of Protocol', 20, 55),
    g(5, 'خالد عمر الشمري', 'Khaled Omar Al-Shammari', 'مستشار', 'Counsellor', 80, 55),
  ];
  const menu = ar ? ['قهوة عربية وتمر', 'شوربة العدس', 'مقبّلات باردة', 'ذبيحة بالأرز', 'حلويات وفاكهة'] : ['Arabic coffee and dates', 'Lentil soup', 'Cold starters', 'Lamb with rice', 'Sweets and fruit'];
  const programme: KitMoment[] = ar
    ? [{ time: '٠٦:٠٠', title: 'استقبال الوفد عند المدخل' }, { time: '٠٦:٣٠', title: 'القهوة والتعارف' }, { time: '٠٧:٠٠', title: 'كلمة المضيف' }, { time: '٠٧:٣٠', title: 'مأدبة العشاء' }, { time: '٠٩:٠٠', title: 'تبادل الهدايا والوداع' }]
    : [{ time: '18:00', title: 'Reception at the entrance' }, { time: '18:30', title: 'Coffee and introductions' }, { time: '19:00', title: 'Host welcome' }, { time: '19:30', title: 'Dinner' }, { time: '21:00', title: 'Gifts and farewell' }];
  const title = ar ? 'مأدبة استقبال وفد السلطنة' : 'Reception dinner for the Omani delegation';
  return { id: 'sample', title, iso: 'OM', countryName: countryLabel('OM', ar), guests, menu, programme, moments: programme.slice(0, 4), stepsDone: 7, stepsTotal: 9, progress: 7 / 9, type: 'hosting_hospitality', layout: 'majlis', seed: eventSeed({ id: 'sample', title, country: 'OM', guests: guests.length, type: 'hosting_hospitality' }) };
}

export const tentUrl = (g: Pick<KitGuest, 'name' | 'title'>, event: string, iso?: string | null) =>
  `/tent?${new URLSearchParams({ name: g.name, title: g.title, event, ...(iso ? { c: iso } : {}) }).toString()}`;
