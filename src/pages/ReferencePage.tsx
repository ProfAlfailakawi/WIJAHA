import React, { useState } from 'react';
import {
  Armchair, ArrowLeft, BadgeCheck, Building2, CalendarDays, Camera, Check, Clock, Copy, Download, FileText, FolderOpen, Gift, Handshake, Info, Mail, MapPin, Mic, Minus, Plane, Play, Plus, Printer, Search, Share2, ShieldCheck, Sparkles, Trash2, TriangleAlert, User, Users, Utensils, X, type LucideIcon,
} from 'lucide-react';
import { BRAND } from '../config/brand';
import { AppShell } from '../components/layout/AppShell';
import { Button, StateView } from '../components/ui/Primitives';
import { DateTimeField, FilePick } from '../components/ui/Pickers';
import { calculateContrastRatio } from '../shared/arabic';

/*
 * Internal reference (phase 5), team only (/dev/components is admin-only).
 * One place to see every token, size, component and icon the interface is allowed to use.
 * The budget test (scripts/e2e/budget.cjs) enforces the same lists on every page.
 */

const COLOURS = [
  ['--bg', 'الخلفية'], ['--surface', 'السطح'], ['--surface-2', 'السطح الثاني'], ['--line', 'الخط'],
  ['--ink', 'الحبر'], ['--ink-2', 'الحبر الثاني'], ['--ink-3', 'الحبر الثالث'],
  ['--primary', 'الأساسي'], ['--gold', 'الذهبي'], ['--gold-ink', 'نص ذهبي'], ['--gold-tint', 'لمسة ذهبية'],
  ['--success', 'نجاح'], ['--warning', 'تنبيه'], ['--danger', 'خطر'],
] as const;

const SCALE = [
  [13, 'text-xs', 'ملاحظة'], [15, 'text-sm', 'نص ثانوي'], [17, 'text-base', 'نص'], [19, 'text-lg', 'عنوان صغير'],
  [25, 'text-2xl', 'عنوان'], [32, 'text-3xl', 'عنوان صفحة'], [51, 'text-5xl', 'الشعار'],
] as const;

/** The approved icon set: one icon per meaning. */
const ICONS: Array<[LucideIcon, string, string]> = [
  [Search, 'Search', 'بحث'], [ArrowLeft, 'ArrowLeft', 'تقدّم'], [X, 'X', 'إغلاق/خطأ'], [Check, 'Check', 'تم'], [Plus, 'Plus', 'إضافة'], [Minus, 'Minus', 'إنقاص'],
  [Download, 'Download', 'تنزيل/حفظ'], [Share2, 'Share2', 'مشاركة/رابط'], [Copy, 'Copy', 'نسخ'], [Printer, 'Printer', 'طباعة'], [Trash2, 'Trash2', 'حذف'],
  [TriangleAlert, 'TriangleAlert', 'تحذير'], [Info, 'Info', 'معلومة'], [ShieldCheck, 'ShieldCheck', 'موثوق'], [BadgeCheck, 'BadgeCheck', 'معتمد'], [Sparkles, 'Sparkles', 'ذكاء/اقتراح'],
  [CalendarDays, 'CalendarDays', 'تاريخ'], [Clock, 'Clock', 'وقت/سجل'], [MapPin, 'MapPin', 'مكان'], [Users, 'Users', 'ضيوف'], [User, 'User', 'حساب'],
  [Armchair, 'Armchair', 'جلوس'], [Utensils, 'Utensils', 'طعام'], [Handshake, 'Handshake', 'استقبال'], [Plane, 'Plane', 'سفر'], [Gift, 'Gift', 'هدية'], [Mail, 'Mail', 'دعوة/رسالة'],
  [Building2, 'Building2', 'جهة'], [FolderOpen, 'FolderOpen', 'مشروع'], [FileText, 'FileText', 'ملف'], [Camera, 'Camera', 'صورة'], [Play, 'Play', 'تشغيل'], [Mic, 'Mic', 'صوت'],
];

export function ReferencePage() {
  const [when, setWhen] = useState('2026-12-17T19:30');
  const [file, setFile] = useState('');
  const t = BRAND.tokens;
  const ratio = (a: string, b: string) => calculateContrastRatio(a, b).toFixed(2);
  return (
    <AppShell>
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8" data-budget-ignore>
        <header className="wj-page-head"><h1 className="text-2xl sm:text-3xl text-[var(--ink)]">مرجع الواجهة</h1></header>

        <section className="space-y-3" aria-labelledby="ref-colours">
          <h2 id="ref-colours" className="text-lg text-[var(--ink)]">الألوان</h2>
          <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {COLOURS.map(([v, ar]) => (
              <li key={v} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
                <span className="block h-14" style={{ background: `var(${v})` }} aria-hidden="true" />
                <span className="block p-2 text-xs text-[var(--ink)]">{ar}<br /><code dir="ltr" className="text-[var(--ink-3)]">{v}</code></span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-[var(--ink-2)]">
            التباين على الخلفية: الحبر {ratio(t.light.ink, t.light.bg)}، الحبر الثالث {ratio(t.light.ink3, t.light.bg)}، النص الذهبي {ratio(t.light.goldInk, t.light.bg)}؛ الداكن: الحبر الثالث {ratio(t.dark.ink3, t.dark.bg)}. الحد الأدنى 4.5.
          </p>
        </section>

        <section className="space-y-3" aria-labelledby="ref-type">
          <h2 id="ref-type" className="text-lg text-[var(--ink)]">مقاسات الخط</h2>
          <ul className="space-y-2">
            {SCALE.map(([px, cls, ar]) => (
              <li key={px} className="flex items-baseline gap-4 border-b border-[var(--line)] pb-2">
                <code dir="ltr" className="w-24 shrink-0 text-xs text-[var(--ink-3)]">{px}px · {cls}</code>
                <span className={`${cls} text-[var(--ink)]`}>{ar}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3" aria-labelledby="ref-buttons">
          <h2 id="ref-buttons" className="text-lg text-[var(--ink)]">الأزرار والرقائق والتبويبات</h2>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary">أساسي</Button>
            <Button variant="secondary">ثانوي</Button>
            <button type="button" className="wj-btn-text">نصّي</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="wj-chip wj-chip-toggle" aria-pressed="true">مختارة</button>
            <button type="button" className="wj-chip wj-chip-toggle" aria-pressed="false">غير مختارة</button>
          </div>
          <div className="wj-tablist" role="tablist" aria-label="مثال">
            <button type="button" role="tab" aria-selected="true" className="wj-tabbtn">الأول</button>
            <button type="button" role="tab" aria-selected="false" className="wj-tabbtn">الثاني</button>
          </div>
        </section>

        <section className="space-y-3" aria-labelledby="ref-fields">
          <h2 id="ref-fields" className="text-lg text-[var(--ink)]">الحقول</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <DateTimeField value={when} onChange={setWhen} label="التاريخ والوقت" ar />
            <FilePick accept="*/*" label="اختر ملفاً" emptyText="لم يُختر ملف" fileName={file} onFile={(f) => setFile(f?.name ?? '')} />
          </div>
        </section>

        <section className="space-y-3" aria-labelledby="ref-states">
          <h2 id="ref-states" className="text-lg text-[var(--ink)]">الحالات</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <StateView kind="loading" title="جارٍ التحميل" />
            <StateView kind="empty" title="لا مشاريع بعد" />
            <StateView kind="error" compact title="تعذّر الحفظ" action={<Button variant="secondary" size="sm">أعد المحاولة</Button>} />
            <StateView kind="offline" compact title="لا اتصال بالإنترنت" />
          </div>
        </section>

        <section className="space-y-3" aria-labelledby="ref-icons">
          <h2 id="ref-icons" className="text-lg text-[var(--ink)]">الأيقونات</h2>
          <ul className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 gap-2">
            {ICONS.map(([I, name, ar]) => {
              return (
                <li key={name} className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-center">
                  <I className="w-6 h-6 text-[var(--ink)]" aria-hidden="true" />
                  <span className="text-xs text-[var(--ink)]">{ar}</span>
                  <code dir="ltr" className="text-xs text-[var(--ink-3)]">{name}</code>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-[var(--ink-2)]">مجموعة Lucide فقط، خط 1.5، بمقاسين 20 و24. أيقونة واحدة لكل معنى.</p>
        </section>
      </div>
    </AppShell>
  );
}
