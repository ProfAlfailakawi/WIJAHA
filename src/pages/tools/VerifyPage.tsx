import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  BadgeCheck, X,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { useI18n } from '../../lib/i18n';
import { StageEmpty } from '../../components/stage/StageEmpty';
import '../../design/stage.css';
import { btnPrimary, card, input, Page, ToolHero } from './ui';

interface Verified {
  valid: boolean;
  name?: string;
  correct?: number;
  total?: number;
  issuedOn?: string;
}

export function VerifyPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const { code } = useParams();
  const nav = useNavigate();
  const [state, setState] = useState<Verified | 'loading' | 'error' | null>(code ? 'loading' : null);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (!code) return;
    let alive = true;
    setState('loading');
    fetch(`/api/certificate/verify?code=${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v: Verified) => alive && setState(v))
      .catch(() => alive && setState('error'));
    return () => {
      alive = false;
    };
  }, [code]);

  return (
    <AppShell>
      <Page narrow>
        <ToolHero title={ar ? 'التحقق من شهادة وجاهة' : 'Verify a WIJAHA certificate'} />
        <section className={`${card} space-y-4`} aria-live="polite">
          {state === null && <StageEmpty kind="certificate" />}
          {state === 'loading' && <p className="text-[var(--ink-2)] text-center">{ar ? 'جارٍ التحقق…' : 'Verifying…'}</p>}
          {state === 'error' && <p role="alert" className="text-[var(--danger)] font-bold">{ar ? 'تعذّر الاتصال بالخادم.' : 'Could not reach the server.'}</p>}
          {state && typeof state === 'object' && state.valid && (
            <div data-testid="verify-valid" className="wj-cert mt-14">
              <span className="wj-cert-seal"><BadgeCheck className="w-8 h-8" aria-hidden="true" /></span>
              <p className="text-sm font-bold text-[var(--success)]">{ar ? 'الشهادة صحيحة' : 'Valid certificate'}</p>
              <p className="wj-cert-name">{state.name}</p>
              <div className="wj-cert-facts">
                <span>{ar ? 'الدرجة' : 'Score'}: <strong>{state.correct}/{state.total}</strong></span>
                <span>{ar ? 'تاريخ الإصدار' : 'Issued'}: <strong dir="ltr">{state.issuedOn}</strong></span>
              </div>
            </div>
          )}
          {state && typeof state === 'object' && !state.valid && (
            <div className="wj-cert mt-14" data-testid="verify-invalid">
              <span className="wj-cert-seal" data-bad="true"><X className="w-8 h-8" aria-hidden="true" /></span>
              <p className="text-xl font-bold text-[var(--danger)]">{ar ? 'رمز غير صالح' : 'Invalid code'}</p>
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); if (typed.trim()) nav(`/verify/${encodeURIComponent(typed.trim())}`); }} className="flex flex-wrap gap-2">
            <label className="flex-1 min-w-[220px] text-sm font-bold text-[var(--ink)]">
              {ar ? 'رمز الشهادة' : 'Certificate code'}
              <input className={`${input} mt-1`} value={typed} onChange={(e) => setTyped(e.target.value)} dir="ltr" data-testid="verify-input" />
            </label>
            <button type="submit" className={`${btnPrimary} self-end`}>{ar ? 'تحقق' : 'Verify'}</button>
          </form>
        </section>
      </Page>
    </AppShell>
  );
}
