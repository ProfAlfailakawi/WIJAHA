import React from 'react';
import { LayoutGrid } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../lib/i18n';

/** One quiet doorway to the full WIJAHA experience, keeping the search home uncluttered. */
export function ExploreButton() {
  const { locale } = useI18n();
  const label = locale === 'ar' ? 'اكتشف وجاهة' : 'Explore WIJAHA';
  return (
    <Link
      to="/explore"
      className="wj-icon-btn border border-[var(--line)] bg-[var(--surface)]"
      aria-label={label}
      title={label}
    >
      <LayoutGrid className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />
    </Link>
  );
}
