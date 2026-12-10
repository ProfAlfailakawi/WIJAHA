import React from 'react';
import '../../design/event.css';

/** A quiet gold seal chip: the content is still being reviewed by protocol experts (not yet expert-approved). */
export function EventReviewSeal({ ar }: { ar: boolean }) {
  return (
    <span className="wj-review" data-testid="review-seal">
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2l2.2 2.1 3-.5 1 2.9 2.8 1.3-.6 3 1.9 2.3-1.9 2.4.6 3-2.8 1.3-1 2.8-3-.4L12 22l-2.2-2.1-3 .4-1-2.8-2.8-1.3.6-3L1.7 11l1.9-2.3-.6-3L5.8 4.5l1-2.9 3 .5z" fill="var(--gold-tint)" stroke="var(--gold)" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="12" cy="12" r="3.2" fill="none" stroke="var(--gold-ink)" strokeWidth="1.3" />
      </svg>
      {ar ? 'قيد مراجعة خبراء المراسم' : 'Under review by protocol experts'}
    </span>
  );
}
