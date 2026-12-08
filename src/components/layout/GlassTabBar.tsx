import React, { forwardRef } from 'react';
import { TabBar } from 'glisse';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

export type GlassTabDestination = { to: string; label: string; icon: LucideIcon };

/** Glisse hands its link component an `href`; the router's Link wants `to`. */
const RouterTab = forwardRef<HTMLAnchorElement, React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>(
  function RouterTab({ href, ...rest }, ref) {
    return <Link ref={ref} to={href} {...rest} />;
  },
);

/**
 * The phone tab bar: the five destinations on one piece of Liquid Glass (DESIGN.md §10, «الزجاج»).
 * Navigation chrome only. The glass, its dark mode and its reduced-transparency, contrast and
 * reduced-motion fallbacks come from `glisse`; colours come from the app's tokens (index.css).
 */
export function GlassTabBar({
  destinations,
  active,
  label,
  rtl,
}: {
  destinations: GlassTabDestination[];
  /** The `to` of the destination the current page belongs to, or null when it belongs to none. */
  active: string | null;
  label: string;
  /** Right-to-left page: the first destination sits at the right. */
  rtl: boolean;
}) {
  // glisse 1.0.2 places the selection lens from the left edge whatever the direction (index × slot),
  // so under dir="rtl" the lens lands on the mirrored tab. The bar is therefore laid out left-to-right
  // and, on a right-to-left page, handed the destinations in reverse: the eye gets the same order as
  // before (first destination at the right) and the lens sits on the tab it belongs to.
  const ordered = rtl ? [...destinations].reverse() : destinations;
  return (
    <nav className="wj-tabbar no-print" aria-label={label}>
      <TabBar
        dir="ltr"
        value={active}
        link={RouterTab}
        items={ordered.map((d) => {
          const Icon = d.icon;
          return { value: d.to, label: d.label, href: d.to, icon: <Icon aria-hidden="true" /> };
        })}
      />
    </nav>
  );
}
