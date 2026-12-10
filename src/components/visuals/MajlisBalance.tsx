import React from 'react';
import '../../design/majlis.css';

/**
 * «ميزان المقام»: a small brass balance above the majlis. It tips toward the wrong side when a guest sits above
 * their rank and levels itself once corrected. No alarm colour and no sound; the one-line note is a polite live region.
 */

const ANGLE = 11;
const PIVOT = { x: 56, y: 15 };
const ARM = 40;

export function MajlisBalance({ tilt, message, restMessage }: { tilt: -1 | 0 | 1; message: string; restMessage: string }) {
  const deg = tilt * ANGLE;
  const rad = (deg * Math.PI) / 180;
  const dy = Math.sin(rad) * ARM; // right end drops when deg > 0
  const dx = ARM - Math.cos(rad) * ARM;
  return (
    <div className={`wj-mj-balance${tilt ? ' is-off' : ''}`} data-testid="majlis-balance" data-tilt={tilt}>
      <svg viewBox="0 0 112 56" aria-hidden="true" focusable="false">
        <path d="M56 17V44M44 50H68M48 50Q56 44 64 50" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="2.4" strokeLinecap="round" />
        <g className="wj-mj-beam" style={{ transform: `rotate(${deg}deg)`, transformOrigin: `${PIVOT.x}px ${PIVOT.y}px` }}>
          <path d={`M${PIVOT.x - ARM} ${PIVOT.y}H${PIVOT.x + ARM}`} stroke="var(--fx-gold)" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx={PIVOT.x - ARM} cy={PIVOT.y} r="2.6" fill="var(--fx-gold-deep)" />
          <circle cx={PIVOT.x + ARM} cy={PIVOT.y} r="2.6" fill="var(--fx-gold-deep)" />
        </g>
        {([-1, 1] as const).map((side) => {
          const ty = side === 1 ? dy : -dy;
          const tx = side === 1 ? -dx : dx;
          return (
            <g key={side} className="wj-mj-pan" style={{ transform: `translate(${tx}px, ${ty}px)` }}>
              <path d={`M${PIVOT.x + side * ARM} ${PIVOT.y}L${PIVOT.x + side * (ARM - 9)} ${PIVOT.y + 20}M${PIVOT.x + side * ARM} ${PIVOT.y}L${PIVOT.x + side * (ARM + 9)} ${PIVOT.y + 20}`} stroke="var(--fx-gold-deep)" strokeWidth="1" fill="none" />
              <path d={`M${PIVOT.x + side * (ARM - 12)} ${PIVOT.y + 20}H${PIVOT.x + side * (ARM + 12)}Q${PIVOT.x + side * (ARM + 8)} ${PIVOT.y + 29} ${PIVOT.x + side * ARM} ${PIVOT.y + 29}Q${PIVOT.x + side * (ARM - 8)} ${PIVOT.y + 29} ${PIVOT.x + side * (ARM - 12)} ${PIVOT.y + 20}Z`} fill="var(--fx-gold)" stroke="var(--fx-gold-deep)" strokeWidth="1.2" />
            </g>
          );
        })}
        <circle cx={PIVOT.x} cy={PIVOT.y} r="4" fill="var(--fx-gold-deep)" />
      </svg>
      <p role="status" aria-live="polite" data-testid="majlis-balance-note">{message || restMessage}</p>
    </div>
  );
}
