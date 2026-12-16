import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ListOrdered, Maximize2, Pin, PinOff, Share2, TriangleAlert,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell';
import { Dialog } from '../../components/ui/Primitives';
import { Sheet } from '../../components/ui/Sheet';
import { StandLayer } from '../../components/ui/StandLayer';
import { SpeechTimerPanel } from '../../components/tools/SpeechTimerPanel';
import { DateTimeField } from '../../components/ui/Pickers';
import { tr } from '../../components/visuals/svg-kit.tsx';
import { useI18n } from '../../lib/i18n';
import { OpsRoom } from '../../components/visuals/OpsRoom';
import { applyDelay, buildSchedule, EMERGENCIES, formatCountdown, statusAt, TEMPLATES, type Emergency, type Step } from '../../shared/tools/live.ts';
import { canPin, endEventDay, loadPinned, momentAvailable, pickSaved, planPin, planUnpin, runIdFor, savePinned, stepsFromRecord, syncEventDay, type PinnedRecord } from '../../native/liveMoment.ts';
import { btn, btnPrimary, card, input, Page, ToolHero } from './ui';

function localInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function LivePage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [params] = useSearchParams();
  // A card pinned before the person went to another tab: coming back shows the same event, pinned (iPhone app only).
  const DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  const saved = useRef(momentAvailable() ? pickSaved(loadPinned(), params.get('t'), params.get('s')) : null);
  const [templateId, setTemplateId] = useState(() => (TEMPLATES.some((x) => x.id === params.get('t')) ? (params.get('t') as string) : TEMPLATES.some((x) => x.id === saved.current?.templateId) ? saved.current!.templateId : TEMPLATES[0].id));
  const [startStr, setStartStr] = useState(() => (DATE_RE.test(params.get('s') ?? '') ? (params.get('s') as string) : saved.current && DATE_RE.test(saved.current.startStr) ? saved.current.startStr : localInput(new Date(Date.now() + 130 * 60_000))));
  // The recorded sheet is used for as long as the page shows that run (kept, not consumed, so a double effect run in dev still restores it).
  const restore = useRef<PinnedRecord | null>(saved.current);
  const heldEmergency = useRef(saved.current?.emergency ?? false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [steps, setSteps] = useState<Step[]>([]);
  // Which run `steps` was built for: the sheet is rebuilt in an effect, so for one render it can belong to the previous run.
  const [stepsRun, setStepsRun] = useState('');
  const [delayTotal, setDelayTotal] = useState(0);
  const [emergency, setEmergency] = useState<Emergency | null>(null);
  const wake = useRef<{ release?: () => Promise<void> } | null>(null);

  const template = TEMPLATES.find((t) => t.id === templateId) ?? TEMPLATES[0];
  useEffect(() => {
    const start = new Date(startStr);
    const run = runIdFor(template.id, startStr);
    const rec = restore.current;
    const recorded = rec && rec.runId === run ? stepsFromRecord(template.steps, rec) : null;
    if (!recorded) restore.current = null;
    setSteps(recorded ?? buildSchedule(template, Number.isNaN(start.getTime()) ? new Date() : start));
    setStepsRun(run);
    setDelayTotal(recorded ? rec!.delayTotal : 0);
  }, [template, startStr]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(
    () => () => {
      void wake.current?.release?.();
    },
    [],
  );

  const status = useMemo(() => statusAt(steps, now), [steps, now]);
  const delay = (m: number) => {
    setSteps((s) => applyDelay(s, new Date(), m));
    setDelayTotal((d) => d + m);
  };
  const keepAwake = async () => {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
      wake.current = (await nav.wakeLock?.request('screen')) ?? null;
    } catch {
      /* unsupported or denied */
    }
  };
  const shareLink = () => {
    const s = new Date(startStr);
    if (Number.isNaN(s.getTime())) return;
    const eff = localInput(new Date(s.getTime() + delayTotal * 60_000));
    const url = `${window.location.origin}/live?t=${encodeURIComponent(templateId)}&s=${encodeURIComponent(eff)}`;
    void navigator.clipboard?.writeText(url).then(() => setLinkCopied(true));
  };
  const fullscreen = () => {
    void keepAwake();
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const clock = new Intl.DateTimeFormat(ar ? 'ar-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const title = (s: Step) => tr(locale, s.ar, s.en);

  const [sheet, setSheet] = useState<'none' | 'run' | 'em'>('none');

  // iPhone app only: keep the run sheet on the Lock Screen. The page sends times and catalogue names; see src/native/liveMoment.ts.
  const runId = runIdFor(templateId, startStr);
  const [pinned, setPinned] = useState(() => saved.current?.runId === runIdFor(templateId, startStr));
  const eventAt = steps.length > 0 ? steps[Math.max(0, template.steps.findIndex((d) => d.at === 0))]?.start : undefined;
  const canKeep = momentAvailable() && steps.length > 0 && canPin(steps.map((s) => ({ start: s.start, end: s.end, title: '' })), now);
  // The run the app was last told about: an old run is ended BEFORE a new one is sent, and never synced with another run's steps.
  // A restored «emergency open» holds until the person opens or closes a plan themselves.
  const prevEmergency = useRef(emergency);
  useEffect(() => {
    if (prevEmergency.current !== emergency) { heldEmergency.current = false; prevEmergency.current = emergency; }
  }, [emergency]);
  const sentRun = useRef<string | null>(saved.current?.runId ?? null);
  // Coming back to a card the app already has: the first pass does not push the same sheet again.
  const skipSync = useRef(saved.current?.runId === runId);
  useEffect(() => {
    if (!eventAt) return;
    const actions = planPin({ pinned, sentRun: sentRun.current, runId, stepsRun, bridge: momentAvailable(), skipSync: skipSync.current });
    if (actions.length > 0 || (pinned && stepsRun === runId)) skipSync.current = false;
    for (const act of actions) {
      if (act.type === 'end') endEventDay(act.runId);
      else {
        sentRun.current = act.runId;
        syncEventDay({
          runId, templateId, delayMin: delayTotal, emergency: emergency !== null || heldEmergency.current, eventAt, arabic: ar,
          steps: steps.map((s) => ({ start: s.start, end: s.end, title: tr(locale, s.ar, s.en) })),
        });
      }
    }
  }, [pinned, steps, stepsRun, delayTotal, emergency, runId, templateId, eventAt, ar, locale]);
  // The page remembers the pinned run (not the card: leaving the page never ends it).
  useEffect(() => {
    if (stepsRun !== runId) return;
    if (!pinned) { restore.current = null; savePinned(null); return; }
    const old = loadPinned();
    savePinned({
      runId, templateId, startStr, delayTotal, emergency: emergency !== null || heldEmergency.current,
      steps: steps.map((st): [number, number] => [st.start.getTime(), st.end.getTime()]), pinnedAt: old?.runId === runId ? old.pinnedAt : Date.now(),
    });
  }, [pinned, runId, stepsRun, templateId, startStr, delayTotal, steps, emergency]);
  // Opened with another event in the link while a card is pinned for a different one: that old run ends.
  useEffect(() => {
    const old = loadPinned();
    if (momentAvailable() && old && !saved.current && old.runId !== runId) {
      for (const act of planUnpin(old.runId)) endEventDay(act.runId);
      savePinned(null);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const togglePin = () => {
    if (pinned) {
      for (const act of planUnpin(sentRun.current)) endEventDay(act.runId);
      sentRun.current = null;
      setPinned(false);
    } else setPinned(true);
  };

  return (
    <AppShell>
      <Page>
        <ToolHero title={ar ? 'رفيقك يوم الفعالية' : 'Your event-day companion'} />

        <div className="wj-tool-grid">
          <div className="space-y-6 min-w-0">
            <section className={`${card} space-y-4`} aria-live="polite" data-testid="live-status">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[var(--ink-2)]">{ar ? 'الآن' : 'Now'} <strong className="wj-time text-[var(--ink)]">{clock.format(now)}</strong></p>
                {delayTotal !== 0 && (
                  <p className="text-sm font-bold text-[var(--gold-ink)]" data-testid="live-delay">
                    {ar ? `تأخير ${delayTotal} د` : `Delay ${delayTotal} min`}
                  </p>
                )}
              </div>
              <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden" role="presentation">
                <div className="h-full bg-[var(--gold)]" style={{ width: `${Math.round(status.progress * 100)}%` }} />
              </div>
              {status.phase === 'before' && status.next && (
                <div>
                  <p className="text-[var(--ink-2)]">{ar ? 'تبدأ بعد' : 'Starts in'} <strong className="wj-time text-[var(--ink)] text-lg" dir="ltr" data-testid="live-countdown">{formatCountdown(status.secondsToNext ?? 0)}</strong></p>
                  <p className="mt-2 text-[var(--ink)] font-bold">{title(status.next)}</p>
                </div>
              )}
              {status.phase === 'running' && status.current && (
                <div>
                  <p className="text-2xl sm:text-3xl font-bold text-[var(--ink)]" data-testid="live-current">{title(status.current)}</p>
                  <p className="mt-2 text-3xl font-bold tabular-nums text-[var(--success)]" dir="ltr">{formatCountdown(status.secondsLeftInCurrent ?? 0)}</p>
                  {status.next && <p className="mt-2 text-[var(--ink-2)]">{ar ? 'التالي:' : 'Next:'} <strong className="text-[var(--ink)]">{title(status.next)}</strong></p>}
                </div>
              )}
              {status.phase === 'between' && status.next && (
                <div>
                  <p className="wj-time text-2xl font-bold text-[var(--ink)]" dir="ltr">{formatCountdown(status.secondsToNext ?? 0)}</p>
                  <p className="text-[var(--ink)] font-bold">{title(status.next)}</p>
                </div>
              )}
              {status.phase === 'done' && <p className="text-xl font-bold text-[var(--ink)]">{ar ? 'انتهى الجدول.' : 'Run sheet complete.'}</p>}
              <div className="flex flex-wrap gap-2" role="group" aria-label={ar ? 'تأخير الجدول' : 'Delay the schedule'}>
                {[5, 10, 15].map((m) => (
                  <button key={m} type="button" className={btn} onClick={() => delay(m)} data-testid={`live-delay-${m}`} aria-label={ar ? `تأخير ${m} دقائق` : `Delay ${m} min`}>
                    <span dir="ltr">+{m}</span>
                  </button>
                ))}
                <button type="button" className={btn} onClick={() => delay(-5)} aria-label={ar ? 'تقديم 5 دقائق' : 'Advance 5 min'}><span dir="ltr">−5</span></button>
                <button type="button" className={`${btn} ms-auto !border-[var(--danger)] !text-[var(--danger)]`} onClick={() => setSheet('em')} data-testid="live-em-open">
                  <TriangleAlert className="w-5 h-5" aria-hidden="true" />
                  {ar ? 'طوارئ' : 'Emergency'}
                </button>
              </div>
            </section>

            <OpsRoom steps={steps} status={status} now={now} emergency={emergency !== null} ar={ar} title={title} />
          </div>

          <aside className={`${card} space-y-4`} aria-label={ar ? 'الإعداد' : 'Setup'}>
            <label className="block text-sm font-bold text-[var(--ink)]">
              {ar ? 'نوع الفعالية' : 'Event type'}
              <select className={`${input} mt-2`} value={templateId} onChange={(e) => setTemplateId(e.target.value)} data-testid="live-template">
                {TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{tr(locale, t.ar, t.en)}</option>
                ))}
              </select>
            </label>
            <DateTimeField value={startStr} onChange={setStartStr} label={ar ? 'وقت البدء' : 'Start time'} ar={ar} testId="live-start" />
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => setSheet('run')} data-testid="live-run-open">
                <ListOrdered className="w-5 h-5" aria-hidden="true" />
                {ar ? 'الجدول' : 'Run sheet'}
              </button>
              <button type="button" className={btn} onClick={shareLink} data-testid="live-share" aria-label={ar ? 'انسخ رابط الجدول للفريق' : 'Copy schedule link for the team'}>
                <Share2 className="w-5 h-5" aria-hidden="true" />
                {linkCopied ? (ar ? 'نُسخ' : 'Copied') : ar ? 'رابط' : 'Link'}
              </button>
              {(canKeep || pinned) && momentAvailable() && (
                <button type="button" className={btn} onClick={togglePin} aria-pressed={pinned} data-testid="live-pin">
                  {pinned ? <PinOff className="w-5 h-5" aria-hidden="true" /> : <Pin className="w-5 h-5" aria-hidden="true" />}
                  {pinned ? (ar ? 'إزالة من شاشة القفل' : 'Remove from Lock Screen') : ar ? 'ثبّت على شاشة القفل' : 'Keep on Lock Screen'}
                </button>
              )}
              <button type="button" className={btn} onClick={fullscreen} data-testid="live-fullscreen" aria-label={ar ? 'ملء الشاشة وإبقاؤها مضاءة' : 'Fullscreen and keep screen on'}>
                <Maximize2 className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <SpeechTimerPanel templateId={templateId} eventRunId={runId} available={stepsRun === runId && !Number.isNaN(new Date(startStr).getTime())} ar={ar} now={now.getTime()} />
          </aside>
        </div>

        <StandLayer
          label={ar ? 'وضع الوقفة' : 'Standing view'}
          onStand={() => void keepAwake()}
          top={(() => {
            const head = status.phase === 'running' ? status.current : status.next;
            const seconds = status.phase === 'running' ? status.secondsLeftInCurrent : status.secondsToNext;
            return (
              <>
                <p className="wj-stand-sub">
                  <span className="wj-time">{clock.format(now)}</span>
                  {delayTotal !== 0 && <span> · {ar ? `تأخير ${delayTotal} د` : `Delay ${delayTotal} min`}</span>}
                </p>
                {status.phase === 'done' || !head ? (
                  <p className="wj-stand-title">{ar ? 'انتهى الجدول.' : 'Run sheet complete.'}</p>
                ) : (
                  <>
                    <p className="wj-stand-title">{title(head)}</p>
                    <p className="wj-stand-count" dir="ltr">{formatCountdown(seconds ?? 0)}</p>
                    {status.phase === 'running'
                      ? status.next && <p className="wj-stand-sub">{ar ? 'التالي:' : 'Next:'} {title(status.next)}</p>
                      : <p className="wj-stand-sub">{ar ? 'حتى البدء' : 'until it starts'}</p>}
                  </>
                )}
              </>
            );
          })()}
          bottom={
            <>
              {[5, 10, 15, -5].map((m) => (
                <button key={m} type="button" className="wj-stand-btn" onClick={() => delay(m)}
                  aria-label={m > 0 ? (ar ? `تأخير ${m} دقائق` : `Delay ${m} min`) : (ar ? 'تقديم 5 دقائق' : 'Advance 5 min')}>
                  <span dir="ltr">{m > 0 ? `+${m}` : '−5'}</span>
                </button>
              ))}
              <button type="button" className="wj-stand-btn wj-stand-btn-em" onClick={() => setSheet('em')}>
                <TriangleAlert className="w-6 h-6" aria-hidden="true" />
                {ar ? 'طوارئ' : 'Emergency'}
              </button>
            </>
          }
        />

        <Sheet open={sheet === 'em'} onClose={() => setSheet('none')} title={ar ? 'طوارئ' : 'Emergencies'} id="live-em">
          <div className="grid gap-2">
            {EMERGENCIES.map((e) => (
              <button key={e.id} type="button" className={`${btn} !justify-start !text-start min-h-[56px]`} onClick={() => { setSheet('none'); setEmergency(e); }} data-testid={`em-${e.id}`}>
                {tr(locale, e.ar, e.en)}
              </button>
            ))}
          </div>
        </Sheet>

        <Sheet open={sheet === 'run'} onClose={() => setSheet('none')} title={ar ? 'الجدول الكامل' : 'Full run sheet'} id="live-run">
          <ol className="space-y-2">
            {steps.map((s) => {
              const state = status.current?.index === s.index ? 'now' : s.end <= now ? 'done' : 'todo';
              return (
                <li key={s.index} className={`flex items-start gap-3 rounded-xl border p-3 ${state === 'now' ? 'border-[var(--gold)] bg-[var(--surface-2)]' : 'border-[var(--line)]'} ${state === 'done' ? 'opacity-60' : ''}`}>
                  <span className="wj-time font-bold text-[var(--ink)] shrink-0 min-w-[4.5rem]">{clock.format(s.start)}</span>
                  <span className="text-[var(--ink)]">{title(s)}{state === 'done' ? ' ✓' : ''}</span>
                </li>
              );
            })}
          </ol>
        </Sheet>

        <Dialog open={emergency !== null} onClose={() => setEmergency(null)} title={emergency ? tr(locale, emergency.ar, emergency.en) : ''} subtitle={ar ? 'إرشادات استرشادية؛ اتبع تعليمات الجهة المضيفة وجهات الطوارئ.' : 'Advisory guidance; follow the host organisation and emergency services.'}>
          {emergency && (
            <div className="space-y-4">
              <ol className="list-decimal ps-6 space-y-2 text-[var(--ink)]">
                {(ar ? emergency.stepsAr : emergency.stepsEn).map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {emergency.delay && (
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={() => {
                    delay(emergency.delay!);
                    setEmergency(null);
                  }}
                  data-testid="em-apply-delay"
                >
                  {ar ? `أزِح بقية الجدول ${emergency.delay} دقيقة` : `Push the rest of the schedule ${emergency.delay} min`}
                </button>
              )}
            </div>
          )}
        </Dialog>
      </Page>
    </AppShell>
  );
}
