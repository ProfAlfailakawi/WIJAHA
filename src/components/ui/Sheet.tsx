import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';

/**
 * Detail panel: a bottom sheet on phones, a side panel on wider screens.
 * It stays mounted while closed (hidden), so whatever the reader did inside it
 * (ticked checklist items, a chosen tab) is still there when it opens again.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  id,
  full = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  id?: string;
  /** Full screen (a visual opened from a gallery). On a Duo with two panes it still fills one pane only. */
  full?: boolean;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (returnTo.current instanceof HTMLElement) returnTo.current.focus();
    };
  }, [open, onClose]);

  const titleId = `${id ?? 'wj-sheet'}-title`;
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="wj-sheet-layer no-print" hidden={!open} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`wj-sheet${full ? ' wj-sheet-full' : ''}`}>
        <div className="wj-sheet-head">
          <span className="wj-sheet-grip" aria-hidden="true" />
          <h2 id={titleId} className="text-lg text-[var(--ink)]">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t.auth.close} className="wj-icon-btn">
            <X className="w-6 h-6" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        <div className="wj-sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
