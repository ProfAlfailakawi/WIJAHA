import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Lock, RotateCw } from 'lucide-react';
import { KitCloth, toneVars } from '../../components/KitBits';
import { useI18n } from '../../lib/i18n';
import { addressFor, sampleEvent } from '../../shared/kit/kit-data';
import { eventSeed } from '../../shared/naqsh';
import '../../design/kit.css';

type WakeSentinel = { release: () => Promise<void> };

/** Keeps the phone lit while it stands on the table; feature-detected and released on leave. */
function useWakeLock() {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeSentinel> } };
    if (!nav.wakeLock) return;
    let lock: WakeSentinel | null = null;
    let gone = false;
    const take = async () => { try { const l = await nav.wakeLock!.request('screen'); if (gone) { void l.release(); return; } lock = l; (l as unknown as EventTarget).addEventListener?.('release', () => { lock = null; }); } catch { /* denied: harmless */ } };
    void take();
    const onVis = () => { if (document.visibilityState === 'visible' && !lock) void take(); };
    const onRel = () => { lock = null; };
    document.addEventListener('visibilitychange', onVis);
    return () => { gone = true; document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => undefined); onRel(); };
  }, []);
}

/**
 * «الهاتف بطاقة اسم»: the phone stands on the table like a place card.
 * Face one (for the guest): the name in large Amiri with the event cloth. Face two (for the host): private notes.
 * On iPhone Duo (inner screen) both faces sit on the two halves, the guest half turned 180 degrees (duo.css).
 */
export function TentPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const navigate = useNavigate();
  const [q] = useSearchParams();
  const sample = useMemo(() => sampleEvent(ar), [ar]);
  const name = (q.get('name') ?? '').trim() || sample.guests[0].name;
  const title = q.has('name') ? (q.get('title') ?? '').trim() : sample.guests[0].title;
  const event = (q.get('event') ?? '').trim() || (q.has('name') ? '' : sample.title);
  const iso = (q.get('c') ?? '').toUpperCase() || (q.has('name') ? null : sample.iso);
  const diet = (q.get('diet') ?? '').trim();
  const [face, setFace] = useState<'guest' | 'host'>('guest');
  useWakeLock();

  const seed = eventSeed({ title: event || 'wijaha', country: iso ?? '', guests: name.length });
  const addr = addressFor(title, ar);
  const Back = ar ? ArrowRight : ArrowLeft;

  useEffect(() => { document.title = ar ? `بطاقة اسم · ${name}` : `Place card · ${name}`; }, [ar, name]);

  return (
    <main id="main-content" className={`tent-root ${ar ? '' : 'tent-en'}`} data-face={face} style={toneVars(iso)} dir={ar ? 'rtl' : 'ltr'}>
      <div className="tent-bar">
        <button type="button" className="tent-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/projects'))} aria-label={ar ? 'رجوع' : 'Back'}>
          <Back className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button type="button" className="tent-btn tent-flip" onClick={() => setFace((f) => (f === 'guest' ? 'host' : 'guest'))} aria-pressed={face === 'host'}>
          <RotateCw className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
          <span>{face === 'guest' ? (ar ? 'وجه المضيف' : 'Host side') : (ar ? 'وجه الضيف' : 'Guest side')}</span>
        </button>
      </div>

      <div className="tent-stage">
        <div className="tent-card">
          <section className="tent-face tent-guest guest" aria-label={ar ? 'وجه الضيف' : 'Guest side'} aria-hidden={face === 'host' ? true : undefined}>
            <KitCloth seed={seed} iso={iso} variant="ribbon" cols={91} rows={6} className="tent-ribbon top" />
            <div className="sheen" aria-hidden="true" />
            {event && <p className="tent-event">{event}</p>}
            <h1 className="tent-name">{name}</h1>
            <div className="tent-gem" aria-hidden="true"><i /><u /><i /></div>
            {title && <p className="tent-title">{title}</p>}
            <KitCloth seed={seed} iso={iso} variant="ribbon" cols={91} rows={6} className="tent-ribbon" />
          </section>

          <section className="tent-face tent-host host" aria-label={ar ? 'وجه المضيف' : 'Host side'} aria-hidden={face === 'guest' ? true : undefined}>
            <p className="wj-eyebrow flex items-center gap-2"><Lock className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />{ar ? 'لا يراها الضيف' : 'For the host only'}</p>
            <h2>{name}</h2>
            <dl>
              <div><dt>{ar ? 'اللقب' : 'Title'}</dt><dd>{title || '—'}</dd></div>
              <div><dt>{ar ? 'صيغة المخاطبة' : 'Form of address'}</dt><dd>{addr.form}</dd></div>
              <div><dt>{ar ? 'أدب اللقاء' : 'Etiquette'}</dt><dd>{addr.etiquette}</dd></div>
              <div><dt>{ar ? 'ملاحظة الطعام' : 'Dietary note'}</dt><dd>{diet || (ar ? 'لا ملاحظة مسجّلة.' : 'None recorded.')}</dd></div>
            </dl>
            <Link to="/projects" className="wj-btn-text self-start">{ar ? 'مشاريعي' : 'My projects'}</Link>
          </section>
        </div>
      </div>
    </main>
  );
}
