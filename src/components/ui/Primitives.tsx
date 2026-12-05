import { useAuth } from '../../lib/auth-client';
import React, { useEffect, useRef, useState } from 'react';
import {
  Check, Loader2, TriangleAlert, WifiOff, X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useI18n } from '../../lib/i18n';

/**
 * Ceremonial geometric emblem representing hospitality & diplomatic order (Section 7.1)
 */
export function WijahaEmblem({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="4"
        y="4"
        width="28"
        height="28"
        rx="6"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M18 8.5L26.5 18L18 27.5L9.5 18L18 8.5Z"
        stroke="var(--gold)"
        strokeWidth="1.5"
      />
      <circle cx="18" cy="18" r="2.2" fill="var(--gold)" />
    </svg>
  );
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-bold rounded-xl transition-colors duration-150 select-none whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

  const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'min-h-[44px] px-3.5 py-1.5 text-sm',
    md: 'min-h-[44px] px-4.5 py-2.5 text-sm',
    lg: 'min-h-[48px] px-6 py-3 text-base',
  };

  // Three button styles only (phase 6-b): primary navy, secondary outlined, text.
  const outlined = 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] hover:bg-[var(--surface-2)]';
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-[var(--primary)] text-[var(--primary-fg)] border border-[var(--primary)] hover:opacity-90',
    secondary: outlined,
    outline: outlined,
    ghost: 'bg-transparent text-[var(--gold-ink)] font-bold hover:underline underline-offset-4',
    danger: 'bg-[var(--surface)] text-[var(--danger)] border border-[var(--danger)] hover:bg-[var(--surface-2)]',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

/**
 * Quiet editorial metadata tag — avoids noisy boxed pill clutter (Section 7.1)
 */
export function RuleLevelTag({
  level,
  label,
}: {
  level: 'official' | 'customary' | 'advisory';
  label: string;
}) {
  const tone =
    level === 'official'
      ? 'text-[var(--ink)] font-bold'
      : level === 'customary'
        ? 'text-[var(--gold-ink)] font-normal'
        : 'text-[var(--ink-3)]';

  return <span className={`text-xs tracking-wide ${tone}`}>{label}</span>;
}

export function DemoContentNotice({ text, compact = false }: { text: string; compact?: boolean }) {
  const { state } = useAuth();
  // Hidden once the content is approved: the server reports whether any unreviewed demo rules remain.
  if (state.demoContentActive === false) return null;
  return (
    <div
      className={`inline-flex items-center gap-2 rounded-md border border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink-2)] ${
        compact ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-xs'
      }`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[var(--gold)] shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

/**
 * Accessible Modal Dialog with Escape key & focus management (Section 7.6)
 */
export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="wj-dialog fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--fx-navy)]/45 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wijaha-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={panelRef}
            initial={false}
            className={`w-full ${maxWidthClass} rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-xl p-6 max-h-[90vh] overflow-y-auto`}
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[var(--line)]">
              <div>
                <h2 id="wijaha-dialog-title" className="text-lg font-bold text-[var(--ink)]">
                  {title}
                </h2>
                {subtitle && <p className="mt-1 text-sm text-[var(--ink-2)]">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.auth.close}
                className="min-w-[44px] min-h-[44px] -m-2 inline-flex items-center justify-center rounded-lg text-[var(--ink-3)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="pt-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function Skeleton({ className = 'h-5 w-full' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-md bg-[var(--surface-2)] animate-pulse ${className}`}
    />
  );
}

/**
 * One template for every non-content state: loading, empty, error and offline.
 * An icon, one line, and at most one action. Nothing else.
 */
export type StateKind = 'loading' | 'empty' | 'error' | 'offline';
export function StateView({
  kind,
  title,
  description,
  icon,
  action,
  compact = false,
}: {
  kind: StateKind;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  const glyph = icon ?? (
    kind === 'loading' ? <Loader2 className="w-6 h-6 animate-spin" aria-hidden="true" />
    : kind === 'error' ? <TriangleAlert className="w-6 h-6" aria-hidden="true" />
    : kind === 'offline' ? <WifiOff className="w-6 h-6" aria-hidden="true" />
    : null
  );
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      aria-live={kind === 'error' ? undefined : 'polite'}
      data-state={kind}
      className={`wj-state${compact ? ' wj-state-compact' : ''}`}
    >
      {glyph && <span className="wj-state-icon">{glyph}</span>}
      <div className="wj-state-text">
        <p className="wj-state-title">{title}</p>
        {description && <p className="wj-state-desc">{description}</p>}
      </div>
      {action && <div className="wj-state-action">{action}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return <StateView kind="empty" icon={icon} title={title} description={description} action={action} />;
}

export function ErrorBanner({
  message,
  onRetry,
  retryLabel,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <StateView
      kind="error"
      compact
      title={message}
      action={onRetry && retryLabel ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : undefined}
    />
  );
}

export function ToastNotice({ message, onDismiss }: { message: string | null; onDismiss: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(onDismiss, 3800);
    return () => window.clearTimeout(id);
  }, [message, onDismiss]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="wj-toast fixed bottom-5 inset-x-4 sm:inset-x-auto sm:end-6 z-50 max-w-md rounded-xl border border-[var(--line)] bg-[var(--ink)] text-[var(--bg)] px-4 py-3 shadow-lg flex items-center gap-3 text-sm"
    >
      <Check className="w-5 h-5 text-[var(--gold)] shrink-0" aria-hidden="true" />
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t.auth.close}
        className="-m-2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center opacity-80 hover:opacity-100 cursor-pointer"
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Resilient image component with graceful architectural fallback if asset fails
 */
export function ResilientImage({
  src,
  alt,
  fallbackInitials,
  className = '',
}: {
  src?: string | null;
  alt: string;
  fallbackInitials?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-[var(--surface-2)] border border-[var(--line)] text-[var(--gold-ink)] font-bold select-none ${className}`}
      >
        <span>{fallbackInitials || 'وجاهة'}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

export function OfflineBanner() {
  const { t } = useI18n();
  const [offline, setOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="wj-offline bg-[var(--surface-2)] border-b border-[var(--line)] px-4 py-2 text-xs text-[var(--ink-2)] flex items-center justify-center gap-2"
    >
      <WifiOff className="w-5 h-5 text-[var(--warning)]" aria-hidden="true" />
      <span>{t.meta.offlineBanner}</span>
    </div>
  );
}
