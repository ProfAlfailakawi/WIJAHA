import React, { useCallback, useState } from 'react';
import { Armchair, BadgeCheck, Search, ScrollText, Sparkles } from 'lucide-react';
import { useDuoBook } from '../../lib/duo-posture';
import { useI18n } from '../../lib/i18n';
import { Sheet } from '../ui/Sheet';
import { WijahaEmblem } from '../ui/Primitives';

/** A quiet, non-navigating glimpse of WIJAHA's visual language. */
export function BrandLookbook() {
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  const duoBook = useDuoBook();
  const ar = locale === 'ar';
  const close = useCallback(() => setOpen(false), []);
  const label = ar ? 'لمحة عن وجاهة' : 'A glimpse of WIJAHA';
  const highlights = [
    {
      Icon: Search,
      title: ar ? 'بحث يفهم المناسبة' : 'Context-aware search',
      detail: ar ? 'كل موقف يبدأ بتفاصيله.' : 'Every moment begins with its details.',
    },
    {
      Icon: Armchair,
      title: ar ? 'المجلس' : 'The majlis',
      detail: ar ? 'ترتيب يراعي المقام.' : 'A thoughtful place for every guest.',
    },
    {
      Icon: ScrollText,
      title: ar ? 'صياغة راقية' : 'Considered words',
      detail: ar ? 'لغة واضحة بلا تكلّف.' : 'Clear language with the right tone.',
    },
    {
      Icon: BadgeCheck,
      title: ar ? 'ذوق موثوق' : 'Trusted guidance',
      detail: ar ? 'إرشاد عملي يطمئنك.' : 'Practical etiquette you can rely on.',
    },
  ];

  return (
    <>
      <button
        type="button"
        className="wj-icon-btn border border-[var(--line)] bg-[var(--surface)]"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Sparkles className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />
      </button>

      <Sheet
        open={open}
        onClose={close}
        id="wj-brand-lookbook"
        title={ar ? 'ملامح وجاهة' : 'The WIJAHA look'}
        pane={duoBook}
      >
        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] px-5 py-6 text-center">
            <span className="wj-about-ico mx-auto" aria-hidden="true">
              <WijahaEmblem className="w-10 h-10" />
            </span>
            <p className="wj-eyebrow mt-4">{ar ? 'الديوان الرسمي' : 'The formal diwan'}</p>
            <h3 className="mt-2 text-2xl font-bold text-[var(--ink)]">
              {ar ? 'تفاصيل تليق بالمقام' : 'Every detail has its place'}
            </h3>
            <span className="mx-auto mt-3 block h-px w-11 bg-[var(--gold)]" aria-hidden="true" />
            <p className="mx-auto mt-3 max-w-md text-sm text-[var(--ink-2)]">
              {ar
                ? 'تصميم هادئ، وأيقونات محسوبة، وإجابة تبدأ من سؤالك.'
                : 'A considered visual language, thoughtful icons, and answers that begin with your question.'}
            </p>
          </section>

          <div
            className="grid grid-cols-2 gap-3"
            role="list"
            aria-label={ar ? 'ملامح من وجاهة' : 'WIJAHA highlights'}
          >
            {highlights.map(({ Icon, title, detail }) => (
              <article key={title} role="listitem" className="wj-about-card min-h-[148px]">
                <span className="wj-about-ico" aria-hidden="true">
                  <Icon className="w-6 h-6" />
                </span>
                <h4 className="text-sm font-bold text-[var(--ink)]">{title}</h4>
                <p className="text-xs text-[var(--ink-3)]">{detail}</p>
              </article>
            ))}
          </div>

          <p className="border-t border-[var(--line)] pt-4 text-center text-sm text-[var(--ink-2)]">
            {ar ? 'اكتب سؤالك، ودع وجاهة ترتّب لك التفاصيل.' : 'Bring your question; WIJAHA will help with the details.'}
          </p>
        </div>
      </Sheet>
    </>
  );
}
