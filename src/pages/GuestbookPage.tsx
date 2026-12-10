import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BookOpen, Clock, Printer, Share2, Users, Utensils } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Button, Skeleton } from '../components/ui/Primitives';
import { KitCloth, KitReviewSeal, toneVars } from '../components/KitBits';
import { ShareCard } from '../components/visuals/ShareCard';
import { shareOrDownloadPng } from '../components/visuals/export';
import { useAuth } from '../lib/auth-client';
import { useI18n } from '../lib/i18n';
import { eventFromResult, hasKitContent, tentUrl, type KitEvent } from '../shared/kit/kit-data';
import type { WijahaResult } from '../shared/types';
import '../design/kit.css';

/** The occasion folded into one ledger page: who came, where each sat, what was served, the key moments. */
export function GuestbookView({ ev, ar }: { ev: KitEvent; ar: boolean }) {
  const seated = ev.guests.filter((g) => typeof g.x === 'number' && typeof g.y === 'number');
  return (
    <article className={`gb-paper ${ar ? '' : 'gb-en'}`} dir={ar ? 'rtl' : 'ltr'} style={toneVars(ev.iso)} aria-label={ar ? 'دفتر الضيوف' : 'Guestbook'}>
      <div className="gb-inner">
        <header className="gb-head">
          <p className="wj-eyebrow">{ar ? 'دفتر الضيوف' : 'Guestbook'}</p>
          <h1 className="gb-title">{ev.title}</h1>
          <div className="gb-rule" aria-hidden="true"><i /><u /><i /></div>
          <p className="gb-sub">
            {[ev.countryName && (ar ? `وفد ${ev.countryName}` : `Delegation of ${ev.countryName}`), ar ? `${ev.guests.length} ضيفًا` : `${ev.guests.length} guests`].filter(Boolean).join(' · ')}
          </p>
        </header>

        <div className="gb-cols">
          <section aria-labelledby="gb-who">
            <h2 className="gb-h" id="gb-who"><Users className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />{ar ? 'حضر' : 'Attended'}</h2>
            <ol className="gb-list">
              {ev.guests.slice(0, 7).map((g) => (
                <li key={g.id}>
                  <span className="tabular-nums text-[var(--gold-ink)] font-bold w-5 text-center">{g.rank}</span>
                  <b>{g.name}</b>
                  {g.title && <small>{g.title}</small>}
                </li>
              ))}
            </ol>
          </section>

          <div className="grid gap-6 content-start">
            {seated.length > 0 && (
              <section aria-labelledby="gb-sat">
                <h2 className="gb-h" id="gb-sat"><BookOpen className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />{ar ? 'المجلس' : 'The majlis'}</h2>
                <div className="gb-seat">
                  <div className="relative w-full" style={{ aspectRatio: '10 / 6.4' }} role="img" aria-label={ar ? 'مواضع الجلوس' : 'Seating positions'}>
                    <svg viewBox="0 0 100 64" className="absolute inset-0 w-full h-full" aria-hidden="true">
                      <rect x="3" y="3" width="94" height="58" rx="8" fill="none" stroke="var(--gold)" strokeWidth=".6" strokeDasharray="2 1.6" />
                      <rect x="30" y="22" width="40" height="20" rx="6" fill="var(--surface)" stroke="var(--line)" strokeWidth=".6" />
                    </svg>
                    {seated.map((g) => (
                      <span key={g.id} title={`${g.name}${g.title ? ' · ' + g.title : ''}`}
                        className="absolute grid place-items-center rounded-full text-[13px] font-bold tabular-nums bg-[var(--surface)] text-[var(--gold-ink)] border border-[var(--gold)]"
                        style={{ width: 28, height: 28, left: `${g.x}%`, top: `${(g.y ?? 50) * 0.64}%`, transform: 'translate(-50%,-50%)' }}>
                        {g.rank}
                      </span>
                    ))}
                  </div>
                </div>
              </section>
            )}
            {ev.menu.length > 0 && (
              <section aria-labelledby="gb-ate">
                <h2 className="gb-h" id="gb-ate"><Utensils className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />{ar ? 'قُدّم' : 'Served'}</h2>
                <p className="gb-hand">{ev.menu.slice(0, 5).join(ar ? '، ' : ', ')}</p>
              </section>
            )}
            {ev.moments.length > 0 && (
              <section aria-labelledby="gb-when">
                <h2 className="gb-h" id="gb-when"><Clock className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />{ar ? 'لحظات' : 'Key moments'}</h2>
                <ul className="gb-list">
                  {ev.moments.map((m, i) => (<li key={i}><span className="tabular-nums text-[var(--gold-ink)] font-bold">{m.time ?? '·'}</span><span>{m.title}</span></li>))}
                </ul>
              </section>
            )}
          </div>
        </div>
        <div className="gb-foot"><KitCloth seed={ev.seed} iso={ev.iso} variant="ribbon" cols={121} rows={4} className="h-full" /></div>
      </div>
    </article>
  );
}

export function GuestbookPage() {
  const { id } = useParams<{ id: string }>();
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const { getBearerHeaders } = useAuth();
  const [ev, setEv] = useState<KitEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const cardRef = useRef<SVGSVGElement>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, { credentials: 'include', headers: getBearerHeaders() });
      if (res.ok) {
        const data = (await res.json()) as { project: { id: string; title: string }; currentVersion: { payload: WijahaResult } };
        setEv(eventFromResult(data.project.id, data.currentVersion.payload, ar, data.project.title));
      } else setEv(null);
    } catch { setEv(null); } finally { setLoading(false); }
  }, [id, getBearerHeaders, ar]);
  useEffect(() => { void load(); }, [load]);

  const points = useMemo(() => (ev?.guests ?? []).slice(0, 5).map((g) => `${g.rank}. ${g.name}${g.title ? ' — ' + g.title : ''}`), [ev]);
  const share = async () => {
    if (!cardRef.current) return;
    try {
      const r = await shareOrDownloadPng(cardRef.current, 'wijaha-guestbook', ev?.title ?? 'Guestbook');
      setMsg(r === 'shared' ? (ar ? 'تمت المشاركة.' : 'Shared.') : (ar ? 'نُزّلت صورة الدفتر.' : 'Image saved.'));
    } catch { setMsg(ar ? 'تعذّرت المشاركة.' : 'Could not share.'); }
  };

  const empty = !loading && (!ev || !hasKitContent(ev));
  return (
    <AppShell>
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-5">
        {loading && <Skeleton className="h-96 w-full" />}
        {empty && (
          <div className="kit-empty" data-testid="guestbook-empty">
            <div className="ico"><BookOpen className="w-6 h-6" strokeWidth={1.5} aria-hidden="true" /></div>
            <p className="text-base text-[var(--ink-2)] max-w-sm">{ar ? 'لم يُدوَّن في الدفتر شيء بعد. تُملأ صفحته من ترتيب الجلوس وبرنامج المناسبة.' : 'Nothing is written yet. The page fills from the seating plan and the programme.'}</p>
            <Link to={id ? `/projects/${id}` : '/projects'}><Button variant="primary">{ar ? 'افتح المشروع' : 'Open the project'}</Button></Link>
          </div>
        )}
        {!loading && ev && hasKitContent(ev) && (
          <>
            <div className="flex justify-center no-print"><KitReviewSeal ar={ar} /></div>
            <GuestbookView ev={ev} ar={ar} />
            <div className="gb-actions no-print">
              <Button variant="secondary" onClick={() => window.print()}><Printer className="w-5 h-5" aria-hidden="true" /><span>{ar ? 'اطبع' : 'Print'}</span></Button>
              <Button variant="secondary" onClick={() => void share()}><Share2 className="w-5 h-5" aria-hidden="true" /><span>{ar ? 'شارك' : 'Share'}</span></Button>
              {ev.guests[0] && <Link to={tentUrl(ev.guests[0], ev.title, ev.iso)} className="wj-btn-text">{ar ? 'بطاقة الهاتف' : 'Phone card'}</Link>}
            </div>
            {msg && <p role="status" className="text-center text-sm text-[var(--ink-2)] no-print">{msg}</p>}
            <div aria-hidden="true" style={{ position: 'fixed', left: -99999, top: 0, width: 540, pointerEvents: 'none' }}>
              <ShareCard ref={cardRef} locale={locale} kicker={ar ? 'دفتر الضيوف' : 'Guestbook'} title={ev.title} points={points} naqshSeed={ev.seed} country={ev.iso} />
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

