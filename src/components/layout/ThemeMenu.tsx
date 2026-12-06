import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, Moon, SunMoon, Sun } from 'lucide-react';
import { useI18n, type ThemeMode } from '../../lib/i18n';

/** Order shown to people: automatic first (the default), then day, then night. */
const ORDER: ThemeMode[] = ['system', 'light', 'dark'];
const ICONS: Record<ThemeMode, typeof Sun> = { system: SunMoon, light: Sun, dark: Moon };

/**
 * «المظهر» in the header: one button that opens a short menu of three choices (تلقائي / نهاري / ليلي).
 * The button shows the current choice; the menu marks it with a check and aria-checked.
 */
export function ThemeMenu() {
  const { theme, setTheme, t } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();
  const CurrentIcon = ICONS[theme];
  const label = `${t.account.theme}: ${t.account.themes[theme]}`;

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(0, ORDER.indexOf(theme));
    itemRefs.current[idx]?.focus();
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const onMenuKey = (e: React.KeyboardEvent) => {
    const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      items[(at + step + items.length) % items.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      items[e.key === 'Home' ? 0 : items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className="wj-theme relative">
      <button
        ref={buttonRef}
        type="button"
        className="wj-icon-btn"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <CurrentIcon className="w-5 h-5" aria-hidden="true" />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={t.account.theme} className="wj-theme-menu" onKeyDown={onMenuKey}>
          <p className="wj-theme-menu-title" aria-hidden="true">{t.account.theme}</p>
          {ORDER.map((mode, i) => {
            const Icon = ICONS[mode];
            const checked = theme === mode;
            return (
              <button
                key={mode}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                className="wj-theme-item"
                onClick={() => {
                  setTheme(mode);
                  close(true);
                }}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="flex-1">{t.account.themes[mode]}</span>
                {checked && <Check className="w-4 h-4 shrink-0 text-[var(--gold-ink)]" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
