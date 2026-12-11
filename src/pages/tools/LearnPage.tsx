import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Armchair, ArrowLeft, ArrowRight, BookOpen, CalendarDays, Download, Flag, Handshake, MessagesSquare, RotateCcw, Utensils, type LucideIcon,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { downloadPng } from '../../components/visuals/export.ts';
import { tr } from '../../components/visuals/svg-kit.tsx';
import { useI18n } from '../../lib/i18n';
import { EventReviewSeal } from '../../components/visuals/EventReviewSeal';
import { MistakeArt, MISTAKES, type MistakeKind } from '../../components/visuals/MistakeArt';
import { PassportSeals } from '../../components/visuals/PassportSeals';
import { EXAM, MODULES, PASS_MARK } from '../../shared/tools/learn.ts';
import { btn, btnPrimary, card, input, Page, ToolHero } from './ui';

const MODULE_ICONS: Record<string, LucideIcon> = { m1: Handshake, m2: MessagesSquare, m3: Armchair, m4: Flag, m5: Utensils, m6: CalendarDays };

/** The «don't» of a module, shown as a small plate that turns wrong into right. */
const MODULE_MISTAKE: Record<string, MistakeKind> = { m1: 'stand-elder', m3: 'seat-side', m4: 'flag-height', m5: 'sole', m6: 'photo-ask' };

/** A thin progress bar with its count. */
export function Progress({ value, total, label }: { value: number; total: number; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="wj-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} aria-label={label}>
        <span style={{ width: `${(value / Math.max(1, total)) * 100}%` }} />
      </div>
      <span className="text-sm font-bold tabular-nums text-[var(--ink-2)]" dir="ltr">{value}/{total}</span>
    </div>
  );
}

const FONT = "Alexandria, 'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, sans-serif";

/** `sample` draws the blank specimen shown on the verify page: no name, score or date is made up. */
export function CertificateSvg({ name, correct, total, date, code, locale, svgRef, sample = false }: { name: string; correct: number; total: number; date: string; code: string; locale: string; svgRef?: React.Ref<SVGSVGElement>; sample?: boolean }) {
  const ar = locale === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const verify = sample ? 'wijaha.web.app/verify/…' : `wijaha.web.app/verify/${code.slice(0, 18)}…`;
  return (
    <svg ref={svgRef} viewBox="0 0 1600 1130" className="w-full h-auto" role="img" aria-label={sample ? (ar ? 'نموذج شهادة وجاهة' : 'Specimen WIJAHA certificate') : ar ? `شهادة وجاهة باسم ${name}` : `WIJAHA certificate for ${name}`} style={{ fontFamily: FONT, direction: dir }}>
      <rect width="1600" height="1130" fill="var(--fx-ivory)" />
      <rect x="40" y="40" width="1520" height="1050" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="6" />
      <rect x="66" y="66" width="1468" height="998" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="2" />
      <path d="M800 120l26 26-26 26-26-26z" fill="var(--fx-gold-deep)" />
      <text x="800" y="250" textAnchor="middle" fontSize="64" fontWeight="700" fill="var(--fx-navy)">{ar ? 'شهادة إتمام مسار وجاهة' : 'WIJAHA Certificate of Completion'}</text>
      <text x="800" y="340" textAnchor="middle" fontSize="34" fill="var(--fx-slate)">{ar ? 'تشهد وجاهة بأن' : 'WIJAHA certifies that'}</text>
      <text x="800" y="480" textAnchor="middle" fontSize="88" fontWeight="700" fill="var(--fx-navy)">{name}</text>
      <line x1="400" y1="520" x2="1200" y2="520" stroke="var(--fx-gold-deep)" strokeWidth="3" />
      <text x="800" y="610" textAnchor="middle" fontSize="36" fill="var(--fx-slate)">{ar ? 'أتم مسار البروتوكول والإتيكيت واجتاز الاختبار' : 'completed the protocol and etiquette path and passed the exam'}</text>
      <text x="800" y="680" textAnchor="middle" fontSize="40" fontWeight="700" fill="var(--fx-navy)">{sample ? (ar ? 'الدرجة: … من ' + total : `Score: … of ${total}`) : ar ? `الدرجة: ${correct} من ${total}` : `Score: ${correct} of ${total}`}</text>
      <text x="800" y="750" textAnchor="middle" fontSize="30" fill="var(--fx-slate)" style={{ direction: 'ltr' }}>{date}</text>
      <text x="800" y="900" textAnchor="middle" fontSize="26" fill="var(--fx-slate)">{ar ? 'للتحقق من صحة الشهادة:' : 'To verify this certificate:'}</text>
      <text x="800" y="945" textAnchor="middle" fontSize="26" fill="var(--fx-navy)" style={{ direction: 'ltr', unicodeBidi: 'plaintext' }}>{verify}</text>
      <text x="800" y="1010" textAnchor="middle" fontSize="22" fill="var(--fx-slate)">{ar ? 'شهادة تدريبية استرشادية صادرة من منصة وجاهة، وليست اعتماداً مهنياً أو حكومياً.' : 'An advisory training certificate from the WIJAHA platform; not a professional or government accreditation.'}</text>
      {sample && (
        <text x="800" y="600" textAnchor="middle" fontSize="260" fontWeight="700" fill="var(--fx-gold-deep)" opacity="0.2" transform="rotate(-18 800 565)">{ar ? 'نموذج' : 'SAMPLE'}</text>
      )}
    </svg>
  );
}

interface ExamResult {
  correct: number;
  total: number;
  passed: boolean;
  reviewModules: string[];
  code?: string;
}

export function LearnPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExamResult | null>(null);
  const [error, setError] = useState('');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tab, setTab] = useState<'learn' | 'exam'>('learn');
  const [card_, setCard] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [qi, setQi] = useState(0);
  const goCard = (d: number) => { setFlipped(false); setCard((c) => Math.max(0, Math.min(MODULES.length - 1, c + d))); };
  const Prev = ar ? ArrowRight : ArrowLeft;
  const Next = ar ? ArrowLeft : ArrowRight;

  const complete = EXAM.every((q) => answers[q.id] !== undefined);
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/certificate/exam', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers, name }) });
      if (!r.ok) throw new Error(String(r.status));
      setResult((await r.json()) as ExamResult);
    } catch {
      setError(ar ? 'تعذّر إرسال الاختبار الآن. حاول لاحقاً.' : 'Could not submit the exam now. Try again later.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <Page>
        <ToolHero title={ar ? 'تعلّم، اختبر، واحصل على شهادة' : 'Learn, take the exam, get a certificate'} />

        <div className="-mt-3"><EventReviewSeal ar={ar} /></div>

        <div className="wj-tablist" role="tablist" aria-label={ar ? 'المسار' : 'Path'}>
          {(['learn', 'exam'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className="wj-tabbtn" onClick={() => setTab(t)} data-testid={`tab-${t}`}>
              {t === 'learn' ? (ar ? 'تعلّم' : 'Learn') : ar ? 'الاختبار' : 'Exam'}
            </button>
          ))}
        </div>

        <section hidden={tab !== 'learn'} aria-label={ar ? 'المحاور' : 'Modules'} className="wj-learn space-y-4">
          <Progress value={card_ + 1} total={MODULES.length} label={ar ? 'المحور' : 'Module'} />
          {MODULES.map((m, i) => {
            const Icon = MODULE_ICONS[m.id] ?? BookOpen;
            return (
              <article key={m.id} id={m.id} hidden={i !== card_} data-testid={`module-${m.id}`}>
                <button type="button" className="wj-flip" data-flipped={flipped} aria-pressed={flipped} onClick={() => setFlipped((f) => !f)}
                  aria-label={flipped ? (ar ? 'اعرض وجه البطاقة' : 'Show the front') : ar ? `اقلب بطاقة ${tr(locale, m.ar, m.en)}` : `Flip the ${m.en} card`}>
                  <span className="wj-flip-inner">
                    <span className="wj-flip-face wj-flip-front" aria-hidden={flipped}>
                      <span className="wj-flip-art"><Icon className="w-12 h-12" aria-hidden="true" /><span className="wj-flip-dot" /></span>
                      <span className="text-2xl font-bold text-[var(--ink)]">{tr(locale, m.ar, m.en)}</span>
                      <span className="text-sm text-[var(--ink-3)] inline-flex items-center gap-2"><RotateCcw className="w-5 h-5" aria-hidden="true" />{ar ? 'اقلب' : 'Flip'}</span>
                    </span>
                    <span className="wj-flip-face wj-flip-back" aria-hidden={!flipped}>
                      <span className="text-lg font-bold text-[var(--ink)]">{tr(locale, m.ar, m.en)}</span>
                      <ul className="list-disc ps-5 space-y-2 text-start text-[var(--ink)] leading-relaxed">
                        {(ar ? m.pointsAr : m.pointsEn).map((pt) => <li key={pt}>{pt}</li>)}
                      </ul>
                    </span>
                  </span>
                </button>
                {MODULE_MISTAKE[m.id] && (() => {
                  const mk = MISTAKES.find((x) => x.kind === MODULE_MISTAKE[m.id])!;
                  return (
                    <div className="mt-4 flex items-center gap-4" data-testid={`module-mistake-${m.id}`}>
                      <div className="w-40 sm:w-52 shrink-0"><MistakeArt kind={mk.kind} locale={locale} /></div>
                      <p className="text-[15px] leading-relaxed text-[var(--ink-2)]">
                        <span className="block text-[var(--ink-3)] line-through decoration-[var(--gold)]">{ar ? mk.wrongAr : mk.wrongEn}</span>
                        <span className="block font-bold text-[var(--ink)]">{ar ? mk.rightAr : mk.rightEn}</span>
                      </p>
                    </div>
                  );
                })()}
              </article>
            );
          })}
          <div className="flex items-center justify-between gap-2">
            <button type="button" className={btn} disabled={card_ === 0} onClick={() => goCard(-1)} aria-label={ar ? 'السابق' : 'Previous'} data-testid="learn-prev">
              <Prev className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
            </button>
            {card_ < MODULES.length - 1 ? (
              <button type="button" className={btnPrimary} onClick={() => goCard(1)} data-testid="learn-next">
                {ar ? 'التالي' : 'Next'}<Next className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className={btnPrimary} onClick={() => setTab('exam')}>{ar ? 'إلى الاختبار' : 'To the exam'}<Next className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" /></button>
            )}
          </div>
        </section>

        <section id="sec-exam" hidden={tab !== 'exam'} aria-labelledby="exam-h" className={`${card} space-y-5`}>
          <h2 id="exam-h" className="sr-only">{ar ? `الاختبار (النجاح ${PASS_MARK} من ${EXAM.length})` : `Exam (pass: ${PASS_MARK} of ${EXAM.length})`}</h2>
          <label className="block text-sm font-bold text-[var(--ink)]">
            {ar ? 'اسمك على الشهادة' : 'Your name on the certificate'}
            <input className={`${input} mt-2`} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} data-testid="exam-name" />
          </label>
          <Progress value={Object.keys(answers).length} total={EXAM.length} label={ar ? 'أُجيب' : 'Answered'} />
          {EXAM.map((q, n) => n === qi && (
            <fieldset key={q.id}>
              <legend className="font-bold text-[var(--ink)]">{n + 1}. {tr(locale, q.ar, q.en)}</legend>
              <div className="mt-2 grid gap-2">
                {(ar ? q.optionsAr : q.optionsEn).map((o, i) => (
                  <label key={i} className={`flex items-center gap-3 rounded-xl border p-3 cursor-pointer min-h-[44px] ${answers[q.id] === i ? 'border-[var(--gold)] bg-[var(--surface-2)]' : 'border-[var(--line)]'}`}>
                    <input type="radio" name={q.id} checked={answers[q.id] === i} onChange={() => setAnswers((a) => ({ ...a, [q.id]: i }))} className="accent-[var(--gold)] w-5 h-5" data-testid={`ans-${q.id}-${i}`} />
                    <span className="text-[var(--ink)]">{o}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} disabled={qi === 0} onClick={() => setQi((x) => x - 1)} aria-label={ar ? 'السؤال السابق' : 'Previous question'} data-testid="exam-prev">
              <Prev className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
            </button>
            <button type="button" className={btn} disabled={qi === EXAM.length - 1} onClick={() => setQi((x) => x + 1)} aria-label={ar ? 'السؤال التالي' : 'Next question'} data-testid="exam-next">
              <Next className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
            </button>
            <button type="button" className={`${btnPrimary} ms-auto`} disabled={!complete || busy || name.trim().length < 2} onClick={() => void submit()} data-testid="exam-submit">
              {busy ? (ar ? 'جارٍ التصحيح…' : 'Grading…') : ar ? 'سلّم' : 'Submit'}
            </button>
          </div>
          {error && <p role="alert" className="text-[var(--danger)] font-bold">{error}</p>}
        </section>

        {result && tab === 'exam' && (
          <section className={`${card} space-y-4`} aria-live="polite" data-testid="exam-result">
            <h2 className="text-2xl font-bold text-[var(--ink)]">{ar ? `نتيجتك: ${result.correct} من ${result.total}` : `Your result: ${result.correct} of ${result.total}`}</h2>
            {result.passed && result.code ? (
              <>
                <p className="text-[var(--ink)] font-bold">{ar ? 'مبروك، نجحت!' : 'Congratulations, you passed!'}</p>
                <PassportSeals
                  ar={ar}
                  testId="learn-passport"
                  title={ar ? 'جواز وجاهة: أختام المحاور' : 'Wijaha passport: module seals'}
                  items={MODULES.map((m, i) => ({
                    key: m.id,
                    code: String(i + 1),
                    label: tr(locale, m.ar, m.en),
                    stamped: !result.reviewModules.includes(m.id),
                    value: '✓',
                    emptyNote: ar ? 'يُستحسن مراجعته' : 'worth reviewing',
                  }))}
                />
                <div className="wj-sheen" data-testid="cert-sheen">
                  <CertificateSvg svgRef={svgRef} name={name.trim()} correct={result.correct} total={result.total} date={new Date().toISOString().slice(0, 10)} code={result.code} locale={locale} />
                </div>
                <p className="wj-cert-code">{ar ? 'رمز التحقق' : 'Verification code'}: <span className="font-mono" dir="ltr">{result.code}</span></p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnPrimary} onClick={() => svgRef.current && void downloadPng(svgRef.current, 'wijaha-certificate', 1.5)} data-testid="cert-download">
                    <Download className="w-5 h-5" aria-hidden="true" />
                    {ar ? 'نزّل الشهادة PNG' : 'Download certificate PNG'}
                  </button>
                  <Link to={`/verify/${result.code}`} className={btn} data-testid="cert-verify-link">{ar ? 'صفحة التحقق (للمشاركة)' : 'Verification page (to share)'}</Link>
                </div>
                <p className="text-sm text-[var(--ink-2)]">{ar ? 'رابط التحقق يحتوي اسمك ودرجتك؛ شاركه عن قصد.' : 'The verification link contains your name and score; share it deliberately.'}</p>
              </>
            ) : (
              <>
                <p className="text-[var(--ink)]">{ar ? 'لم تبلغ درجة النجاح بعد. راجع هذه المحاور ثم أعد المحاولة:' : 'You have not reached the pass mark yet. Review these modules and retry:'}</p>
                <ul className="list-disc ps-5 text-[var(--ink)]">
                  {result.reviewModules.map((id) => {
                    const m = MODULES.find((x) => x.id === id);
                    return m ? <li key={id}><button type="button" className="underline min-h-[44px] cursor-pointer" onClick={() => { setTab('learn'); setCard(MODULES.indexOf(m)); setFlipped(true); }}>{tr(locale, m.ar, m.en)}</button></li> : null;
                  })}
                </ul>
                <button type="button" className={btn} data-testid="exam-retake" onClick={() => { setResult(null); setAnswers({}); setQi(0); window.scrollTo({ top: 0 }); }}>{ar ? 'أعد الاختبار' : 'Retake the exam'}</button>
              </>
            )}
          </section>
        )}
      </Page>
    </AppShell>
  );
}
