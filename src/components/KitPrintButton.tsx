import React, { lazy, Suspense, useState } from 'react';
import { Printer } from 'lucide-react';
import type { KitEvent } from '../shared/kit/kit-data';

const KitPrint = lazy(() => import('./KitPrint'));

/** «اطبع الطقم»: place cards, menu, programme and welcome board in one A4 set. The kit code is loaded on first click. */
export function KitPrintButton({ event, ar, className = 'wj-btn-text' }: { event: KitEvent; ar: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} data-testid="kit-print-btn">
        <Printer className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
        <span>{ar ? 'اطبع الطقم' : 'Print the kit'}</span>
      </button>
      {open && <Suspense fallback={null}><KitPrint event={event} ar={ar} onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
}
