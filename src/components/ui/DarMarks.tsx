import React from 'react';
import { useAuth } from '../../lib/auth-client';
import { useI18n } from '../../lib/i18n';

/**
 * Small gold marks used where the house language meets plain pages.
 * DarReviewSeal: the honest «not yet approved by the protocol experts» note, as a quiet gold seal instead of a banner.
 * DarDoorway: the 404 picture, a doorway left ajar.
 */

/** Shown only while the content is genuinely unreviewed (the server reports when the last demo rule is approved). */
export function DarReviewSeal({ detail }: { detail?: string }) {
  const { state } = useAuth();
  const { locale } = useI18n();
  if (state.demoContentActive === false) return null;
  const ar = locale === 'ar';
  return (
    <div className="wj-reviewseal" role="note">
      <span className="wj-reviewseal-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
          <rect x="5" y="5" width="14" height="14" />
          <rect x="5" y="5" width="14" height="14" transform="rotate(45 12 12)" />
          <circle cx="12" cy="12" r="2.4" />
        </svg>
      </span>
      <span className="wj-reviewseal-text">
        <strong className="wj-gold-ink">{ar ? 'قيد المراجعة من خبراء المراسم' : 'Under review by protocol experts'}</strong>
        {detail ? <span className="wj-reviewseal-detail">{detail}</span> : null}
      </span>
    </div>
  );
}

export function DarDoorway() {
  return (
    <svg viewBox="0 0 160 160" width="160" height="160" aria-hidden="true" focusable="false" className="wj-doorway">
      <circle cx="80" cy="80" r="76" fill="var(--surface)" stroke="var(--line)" />
      <circle cx="80" cy="80" r="68" fill="none" stroke="var(--gold)" strokeWidth="1" strokeDasharray="2 6" opacity="0.7" />
      <path d="M52 128 V70 a28 32 0 0 1 56 0 V128Z" fill="var(--fx-navy-2)" stroke="var(--fx-gold)" strokeWidth="2.4" />
      <path d="M58 128 V70 a22 26 0 0 1 44 0 V128Z" fill="var(--fx-cream)" />
      <path d="M58 128 V70 a22 26 0 0 1 22 -24 V124Z" fill="var(--fx-gold)" opacity="0.28" />
      <path d="M80 46 L100 128 L80 124Z" fill="var(--fx-navy)" />
      <circle cx="94" cy="92" r="2" fill="var(--fx-gold)" />
      <rect x="46" y="128" width="68" height="5" rx="2" fill="var(--fx-taupe)" />
      <g fill="var(--fx-gold)"><circle cx="30" cy="40" r="2" /><circle cx="132" cy="52" r="1.6" /><circle cx="124" cy="112" r="2" /></g>
    </svg>
  );
}
