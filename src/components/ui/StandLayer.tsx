import React from 'react';
import { createPortal } from 'react-dom';
import { useDuoStand } from '../../lib/duo-posture';

/**
 * «وضع الوقفة»: with the Duo standing half open, the upper half is read from across the room and the lower half
 * holds the touch targets. Drawn over the page, so leaving the posture finds the page exactly as it was.
 */
export function StandLayer({ label, top, bottom, onStand }: { label: string; top: React.ReactNode; bottom: React.ReactNode; onStand?: () => void }) {
  const standing = useDuoStand();
  React.useEffect(() => {
    if (standing) onStand?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standing]);
  if (!standing) return null;
  return createPortal(
    <div className="wj-stand no-print" role="region" aria-label={label} data-testid="duo-stand">
      <div className="wj-stand-top">{top}</div>
      <div className="wj-stand-bottom">{bottom}</div>
    </div>,
    document.body,
  );
}
