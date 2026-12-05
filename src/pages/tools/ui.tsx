import React from 'react';

export const btn =
  'min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
export const btnPrimary =
  'min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--primary)] bg-[var(--primary)] px-4 text-sm font-bold text-[var(--bg)] hover:opacity-90 cursor-pointer transition-opacity disabled:opacity-50 disabled:cursor-not-allowed';
export const card = 'rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6';
export const input =
  'w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 text-[var(--ink)] placeholder:text-[var(--ink-3)]';

/**
 * Page title (phase 4): one line, no card, no explanation paragraph. The tool comes right after it.
 */
export function ToolHero({ title }: { title: string }) {
  return (
    <header className="wj-page-head">
      <h1 className="text-2xl sm:text-3xl text-[var(--ink)]">{title}</h1>
    </header>
  );
}

export function Page({ children }: { children: React.ReactNode }) {
  return <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">{children}</div>;
}
