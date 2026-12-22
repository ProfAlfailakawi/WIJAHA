import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Award, BadgeCheck, BookOpen, Camera, Check, Download, FileText, Flag, FolderOpen, Info, MapPin, Printer, Share2, SlidersHorizontal, Sparkles, TriangleAlert, Utensils, X,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { ExpertBridgeCard, ResultBlockRenderer } from '../components/result-blocks/ResultBlocks';
import { PlaceSettingAid, ReceptionPathAid, ShareCardPanel, visualAids } from '../components/visuals/ResultVisuals';
import {
  GaugeArt, SummaryArt, Tile, blockTileArt, blockTileLabel, blockTileValue, checklistTotals, clampWords,
} from '../components/result-blocks/ResultTiles';
import { Sheet } from '../components/ui/Sheet';
import {
  Button,
  Dialog,
  ErrorBanner,
  RuleLevelTag,
  ToastNotice,
} from '../components/ui/Primitives';
import { useAuth } from '../lib/auth-client';
import { useI18n } from '../lib/i18n';
import { commerceVisible } from '../lib/appleNativeShell';
import { useAiConsent } from '../lib/ai-consent';
import type { Action, ResultBlock, WijahaResult } from '../shared/types';
import { KitReviewSeal, KitRibbon } from '../components/KitBits';
import { KitPrintButton } from '../components/KitPrintButton';
import { eventFromResult, hasKitContent } from '../shared/kit/kit-data';
import { hapticError, hapticSuccess } from '../lib/nativeHaptics';

export function ResultPage() {
  const { resultId } = useParams<{ resultId: string }>();
  const [searchParams] = useSearchParams();
  const queryParam = searchParams.get('q') || '';
  const { locale, dir, t } = useI18n();
  const { state, openSignInModal, getBearerHeaders, refreshAuth } = useAuth();
  const navigate = useNavigate();
  const { ensureAiConsent } = useAiConsent();
  const [aiDeclined, setAiDeclined] = useState(false);

  const [streamStage, setStreamStage] = useState<'understanding' | 'retrieving' | 'generating' | null>(
    null,
  );
  const [result, setResult] = useState<WijahaResult | null>(null);
  const [partialSummary, setPartialSummary] = useState<string[]>([]);
  const [partialBlocks, setPartialBlocks] = useState<ResultBlock[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [planLimitInfo, setPlanLimitInfo] = useState<{
    used: number;
    limit: number;
    resetDate: string;
  } | null>(null);

  const [editingChipKey, setEditingChipKey] = useState<string | null>(null);
  const [editingChipVal, setEditingChipVal] = useState<string>('');
  const [clarificationSkipped, setClarificationSkipped] = useState(false);
  const [refining, setRefining] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'pdf' | 'docx' | null>(null);

  const [sourcesDrawerOpen, setSourcesDrawerOpen] = useState(false);
  const [highlightedRuleId, setHighlightedRuleId] = useState<string | null>(null);

  const [feedbackSent, setFeedbackSent] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportText, setReportText] = useState('');
  const [followupText, setFollowupText] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [expertDismissed, setExpertDismissed] = useState(false);

  const runLiveStreamQuery = useCallback(
    async (qText: string) => {
      setErrorMsg(null);
      setPlanLimitInfo(null);
      setResult(null);
      setPartialSummary([]);
      setPartialBlocks([]);
      setAiDeclined(false);

      // Consent gate: nothing leaves the device for the AI provider until the user agrees.
      const consent = await ensureAiConsent();
      if (!consent.ok) {
        if (consent.reason === 'declined') setAiDeclined(true);
        else setErrorMsg(t.aiConsent.unavailable);
        return;
      }
      setAiDeclined(false);
      setStreamStage('understanding');

      try {
        const res = await fetch('/api/query', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            ...getBearerHeaders(),
            ...consent.headers,
          },
          body: JSON.stringify({ query: qText, locale }),
        });

        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as {
            error?: { code?: string; used?: number; limit?: number; resetDate?: string };
          };
          if (errJson.error?.code === 'PLAN_LIMIT_REACHED') {
            setPlanLimitInfo({
              used: errJson.error.used ?? 15,
              limit: errJson.error.limit ?? 15,
              resetDate: errJson.error.resetDate ?? '',
            });
          } else {
            setErrorMsg(t.home.networkError);
          }
          setStreamStage(null);
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          const fallback = (await res.json()) as { result: WijahaResult };
          setResult(fallback.result);
          setStreamStage(null);
          navigate(`/r/${fallback.result.id}`, { replace: true });
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const frame of parts) {
            const lines = frame.split('\n');
            const eventLine = lines.find((l) => l.startsWith('event:'));
            const dataLine = lines.find((l) => l.startsWith('data:'));
            if (!eventLine || !dataLine) continue;

            const evt = eventLine.slice(6).trim();
            const payload = JSON.parse(dataLine.slice(5).trim());

            if (evt === 'stage') {
              setStreamStage(payload.stage);
            } else if (evt === 'draft') {
              // The answer while the model is still writing it; the verified version replaces it below.
              if (Array.isArray(payload.summary) && payload.summary.length) setPartialSummary(payload.summary);
              if (Array.isArray(payload.blocks)) setPartialBlocks(payload.blocks);
            } else if (evt === 'context') {
              setPartialBlocks([]);
            } else if (evt === 'summary') {
              setPartialSummary(payload.summary || []);
            } else if (evt === 'block') {
              setPartialBlocks((prev) => [...prev, payload.block]);
            } else if (evt === 'done' && payload.result) {
              const finalRes = payload.result as WijahaResult;
              setResult(finalRes);
              setStreamStage(null);
              void refreshAuth();
              navigate(`/r/${finalRes.id}`, { replace: true });
            } else if (evt === 'error') {
              setErrorMsg(t.home.networkError);
              setStreamStage(null);
            }
          }
        }
      } catch {
        setErrorMsg(t.home.networkError);
        setStreamStage(null);
      }
    },
    [getBearerHeaders, locale, navigate, refreshAuth, t.home.networkError, ensureAiConsent, t.aiConsent.unavailable],
  );

  const fetchStoredResult = useCallback(
    async (id: string) => {
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/results/${encodeURIComponent(id)}`, {
          credentials: 'include',
          headers: getBearerHeaders(),
        });
        if (!res.ok) {
          setErrorMsg(t.notFound.title);
          return;
        }
        const data = (await res.json()) as { result: WijahaResult };
        setResult(data.result);
        const dismissedKey = `wijaha_dismiss_expert_${data.result.id}`;
        setExpertDismissed(window.localStorage.getItem(dismissedKey) === '1');
      } catch {
        setErrorMsg(t.home.networkError);
      }
    },
    [getBearerHeaders, t.home.networkError, t.notFound.title],
  );

  useEffect(() => {
    if (resultId === 'live' && queryParam) {
      void runLiveStreamQuery(queryParam);
    } else if (resultId && resultId !== 'live') {
      void fetchStoredResult(resultId);
    }
  }, [resultId, queryParam, runLiveStreamQuery, fetchStoredResult]);

  const handleRefine = async (opts: {
    clarificationAnswer?: string;
    followup?: string;
    overrideContext?: Record<string, string>;
    elevateToHighSensitivity?: boolean;
  }) => {
    if (!result) return;
    const consent = await ensureAiConsent();
    if (!consent.ok) {
      if (consent.reason === 'declined') setAiDeclined(true);
      else setErrorMsg(t.aiConsent.unavailable);
      return;
    }
    setAiDeclined(false);
    setRefining(true);
    try {
      const res = await fetch(`/api/results/${encodeURIComponent(result.id)}/refine`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerHeaders(),
          ...consent.headers,
        },
        body: JSON.stringify({
          locale,
          clarificationAnswer: opts.clarificationAnswer,
          followupText: opts.followup,
          overrideContext: opts.overrideContext,
          elevateToHighSensitivity: opts.elevateToHighSensitivity,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { result: WijahaResult };
        setResult(data.result);
        setFollowupText('');
        setEditingChipKey(null);
      }
    } finally {
      setRefining(false);
    }
  };

  const performSaveProject = async () => {
    if (!result) return;
    setSavingProject(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerHeaders(),
        },
        body: JSON.stringify({ resultId: result.id, title: result.title }),
      });
      if (res.status === 403) {
        const err = await res.json().catch(() => ({}));
        if (err?.error?.code === 'PROJECTS_LIMIT_REACHED') {
          setToast(
            !commerceVisible()
              ? locale === 'ar'
                ? 'وصلت إلى حد المشاريع في باقتك الحالية. احذف مشروعًا قديمًا لحفظ هذا.'
                : 'Project limit reached on your current plan. Remove an older project to save this one.'
              : locale === 'ar'
              ? 'وصلت إلى حد المشاريع في باقتك الحالية. يمكنك الترقية لحفظ مشاريع إضافية.'
              : 'Project limit reached on your current plan. Upgrade to save more projects.',
          );
          return;
        }
      }
      if (res.ok) {
        const data = (await res.json()) as { id: string };
        void refreshAuth();
        navigate(`/projects/${data.id}`);
      }
    } finally {
      setSavingProject(false);
    }
  };

  const performExport = async (format: 'pdf' | 'docx') => {
    if (!result) return;
    setExportingFormat(format);
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerHeaders(),
        },
        body: JSON.stringify({ resultId: result.id, format }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const extMatch = disp.match(/filename="([^"]+)"/);
      const filename = extMatch ? extMatch[1] : `wijaha-plan.${format === 'docx' ? 'docx' : 'html'}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportingFormat(null);
    }
  };

  const executeResultAction = (action: Action) => {
    if (action.id === 'save_project') {
      if (!state.authenticated) {
        openSignInModal(() => void performSaveProject());
      } else {
        void performSaveProject();
      }
      return;
    }
    if (action.id === 'export_pdf') {
      if (!state.authenticated) {
        openSignInModal(() => void performExport('pdf'));
      } else {
        void performExport('pdf');
      }
      return;
    }
    if (action.id === 'export_docx') {
      if (!state.authenticated) {
        openSignInModal(() => void performExport('docx'));
      } else {
        void performExport('docx');
      }
      return;
    }
    if (action.id === 'share') {
      const shareUrl = window.location.href;
      void navigator.clipboard.writeText(shareUrl);
      setToast(t.projects.shareCopied);
      return;
    }
    if (action.id === 'practice') {
      navigate(action.targetUrl || '/practice');
      return;
    }
    if (action.id === 'request_expert') {
      navigate(action.targetUrl || '/experts');
      return;
    }
    if (action.id === 'followup') {
      document.getElementById('wijaha-followup-input')?.focus();
    }
  };

  const submitFeedback = async (rating: 'up' | 'down', reportedError = false, comment?: string) => {
    if (!result) return;
    const res = await fetch('/api/feedback', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
      body: JSON.stringify({
        resultId: result.id,
        rating,
        reportedError,
        comment,
        ruleIds: result.trust.ruleIds,
      }),
    });
    setFeedbackSent(true);
    setReportModalOpen(false);
    setReportText('');
    setToast(t.result.trust.feedbackSaved);
    if (res.ok) hapticSuccess(); else hapticError();
  };

  const inspectRule = (ruleId: string) => {
    setHighlightedRuleId(ruleId);
    setSourcesDrawerOpen(true);
  };

  // The same source cards in the dialog and on the open Duo's facing leaf.
  const sourceCards = (list: WijahaResult['trust']['sourcesDetail']) => (list ?? []).map((src) => (
      <div
        key={src.ruleId}
        className={`rounded-lg border p-3.5 space-y-1.5 ${
          highlightedRuleId === src.ruleId ? 'border-[var(--gold)] bg-[var(--surface-2)]' : 'border-[var(--line)] bg-[var(--bg)]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 text-sm font-bold text-[var(--ink)]">{src.ruleTitle}</p>
          <span className="shrink-0"><RuleLevelTag level={src.level} label={t.result.levels[src.level]} /></span>
        </div>
        <p className="text-xs text-[var(--ink-3)]">
          {src.sourceTitle ? `${src.sourceTitle} · ` : ''}
          {src.status === 'approved' ? t.result.trust.sourceApproved : t.result.trust.sourceNotApproved}
        </p>
        {src.references && src.references.length > 0 && (
          <ul className="space-y-1 pt-1">
            {src.references.map((ref, ri) => (
              <li key={ri} className="text-xs text-[var(--ink-2)] leading-relaxed">
                {ref.url ? (
                  <a href={ref.url} target="_blank" rel="noopener noreferrer" className="underline decoration-[var(--gold)] underline-offset-2 hover:text-[var(--ink)]">
                    {ref.title}
                  </a>
                ) : (
                  <span>{ref.title}</span>
                )}
                {ref.publisher ? <span className="text-[var(--ink-3)]"> — {ref.publisher}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
  ));

  const FollowupIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const ar = locale === 'ar';
  const L = (a: string, e: string) => (ar ? a : e);
  const kitEvent = useMemo(() => (result ? eventFromResult(result.id, result, ar) : null), [result, ar]);

  // ---- Dashboard tiles (phase 2): one drawing, one number, two words; details open in a sheet. ----
  const [openSheet, setOpenSheet] = useState<string | null>(null);
  const [checklistProgress, setChecklistProgress] = useState<Record<number, [number, number]>>({});
  const closeSheet = useCallback(() => setOpenSheet(null), []);
  const progressHandlers = React.useMemo(
    () => (result?.blocks ?? []).map((_, idx) => (done: number, total: number) =>
      setChecklistProgress((prev) => (prev[idx]?.[0] === done && prev[idx]?.[1] === total ? prev : { ...prev, [idx]: [done, total] }))),
    [result],
  );
  useEffect(() => { setChecklistProgress({}); setOpenSheet(null); }, [result?.id]);

  const levelCounts = (() => {
    const c = { official: 0, customary: 0, advisory: 0 } as Record<'official' | 'customary' | 'advisory', number>;
    for (const s of result?.trust.sourcesDetail ?? []) c[s.level] += 1;
    return c;
  })();
  const [sourceLevel, setSourceLevel] = useState<'official' | 'customary' | 'advisory' | null>(null);
  const aids = result ? visualAids(result) : null;
  const firstChecklist = result ? result.blocks.findIndex((b) => b.type === 'checklist') : -1;
  const readiness = (() => {
    if (!result || firstChecklist < 0) return null;
    const total = checklistTotals(result);
    const done = Object.values(checklistProgress).reduce((s, [d]) => s + d, 0);
    return { done, total };
  })();

  // Tiles while the answer streams in: the finished blocks, then skeletons in the remaining places.
  const SKELETONS = 6;
  const streamingTiles = streamStage
    ? [
        ...partialBlocks.map((b, i) => (
          <Tile key={`p${i}`} art={blockTileArt(b)} value={blockTileValue(b, ar).value} label={blockTileLabel(b, ar)} />
        )),
        ...Array.from({ length: Math.max(0, SKELETONS - partialBlocks.length) }, (_, i) => <Tile key={`s${i}`} busy art={null} value="" label="" />),
      ]
    : null;

  const actionItems: Array<{ id: Action['id'] | 'print' | 'download'; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; label: string; busy?: boolean }> = result
    ? [
        { id: 'save_project', icon: FolderOpen, label: L('حفظ', 'Save'), busy: savingProject },
        { id: 'share', icon: Share2, label: L('مشاركة', 'Share') },
        { id: 'print', icon: Printer, label: L('طباعة', 'Print') },
        { id: 'download', icon: Download, label: L('تنزيل', 'Download'), busy: exportingFormat !== null },
        { id: 'practice', icon: Award, label: L('تدرّب', 'Practise') },
        { id: 'request_expert', icon: BadgeCheck, label: L('خبير', 'Expert') },
      ]
    : [];

  return (
    <AppShell>
      <div className="wj-result max-w-5xl w-full mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-5">
        {/* Plan limit */}
        {planLimitInfo && (
          <div className="rounded-2xl border border-[var(--gold)] bg-[var(--surface)] p-5 space-y-3">
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {ar
                ? `استخدمت الحد الشهري لباقتك (${planLimitInfo.used}/${planLimitInfo.limit})`
                : `Monthly plan limit reached (${planLimitInfo.used}/${planLimitInfo.limit})`}
            </h2>
            {commerceVisible() ? (
              <>
                <p className="text-sm text-[var(--ink-2)]">
                  {ar
                    ? `يتجدد رصيدك تلقائياً في ${planLimitInfo.resetDate}، أو يمكنك الترقية الفورية للمتابعة دون انقطاع.`
                    : `Your quota resets on ${planLimitInfo.resetDate}, or upgrade now to continue immediately.`}
                </p>
                <Button variant="primary" onClick={() => navigate('/pricing')}>{t.nav.pricing}</Button>
              </>
            ) : (
              <>
                <p className="text-sm text-[var(--ink-2)]">
                  {ar
                    ? `يتجدد رصيدك تلقائياً في ${planLimitInfo.resetDate}. وحتى ذلك الحين تبقى الأدوات والتدريب متاحة.`
                    : `Your quota resets on ${planLimitInfo.resetDate}. Until then, tools and practice remain available.`}
                </p>
                <Button variant="primary" onClick={() => navigate('/tools')}>{t.nav.tools}</Button>
              </>
            )}
          </div>
        )}

        {/* AI consent declined: nothing was sent; non-AI tools stay available */}
        {aiDeclined && (
          <div role="status" data-testid="ai-consent-declined" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
            <h2 className="text-lg font-bold text-[var(--ink)]">{t.aiConsent.declinedTitle}</h2>
            <p className="text-sm text-[var(--ink-2)] leading-relaxed">{t.aiConsent.declinedBody}</p>
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" onClick={() => navigate('/tools')}>{t.aiConsent.openTools}</Button>
              {queryParam && resultId === 'live' && (
                <Button variant="secondary" onClick={() => void runLiveStreamQuery(queryParam)}>{t.aiConsent.reconsider}</Button>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <ErrorBanner
            message={errorMsg}
            retryLabel={t.home.retry}
            onRetry={() => {
              if (queryParam) void runLiveStreamQuery(queryParam);
              else if (resultId) void fetchStoredResult(resultId);
            }}
          />
        )}

        {/* Streaming: the question as the header, then the tiles drawing in at their final places. */}
        {streamStage && (
          <section role="status" aria-live="polite" className="space-y-4">
            {queryParam && <h1 className="wj-result-title text-2xl sm:text-3xl text-[var(--ink)] line-clamp-2">{queryParam}</h1>}
            <p className="flex items-center gap-2 text-sm text-[var(--gold-ink)]">
              <Sparkles className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t.result.streaming[streamStage]}</span>
            </p>
            {partialSummary.length > 0 ? (
              <ul className="space-y-2 text-base text-[var(--ink)]">
                {partialSummary.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : (
              <span className="wj-skel block h-5 w-3/4" aria-hidden="true" />
            )}
            <div className="wj-tiles">{streamingTiles}</div>
          </section>
        )}

        {result && (
          <>
            {/* 1. Header: title, one summary line (≤ 20 words), chips in one scrolling row. */}
            <header className="space-y-3">
              {kitEvent?.iso && <KitRibbon iso={kitEvent.iso} />}
              <h1 className="wj-result-title text-2xl sm:text-3xl leading-snug text-[var(--ink)]">{result.title}</h1>
              <p className="text-base sm:text-lg text-[var(--ink-2)]">{clampWords(result.summary[0] ?? '')}</p>
              <div className="wj-chiprow" role="list">
                {result.trust.sensitivity === 'high' && (
                  <button type="button" role="listitem" className="wj-chip wj-chip-btn wj-chip-alert" onClick={() => setOpenSheet('alert')}>
                    <TriangleAlert className="w-5 h-5" aria-hidden="true" />
                    {L('حساسية عالية', 'High sensitivity')}
                  </button>
                )}
                {result.context.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    role="listitem"
                    onClick={() => {
                      if (!chip.editable) return;
                      setEditingChipKey(chip.key);
                      setEditingChipVal(chip.label);
                    }}
                    title={chip.editable ? t.result.editChipPrompt : undefined}
                    className="wj-chip wj-chip-btn"
                  >
                    <span>{chip.label}</span>
                    {chip.editable && <SlidersHorizontal className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />}
                  </button>
                ))}
                {result.assumptions.map((assump) => (
                  <button key={assump.id} type="button" role="listitem" className="wj-chip wj-chip-btn" onClick={() => setOpenSheet(`assump:${assump.id}`)}>
                    <Info className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />
                    <span>{L('افتراض', 'Assumption')}</span>
                  </button>
                ))}
              </div>
            </header>

            {editingChipKey && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRefine({ overrideContext: { [editingChipKey]: editingChipVal }, followup: editingChipVal });
                }}
                className="rounded-2xl border border-[var(--gold)] bg-[var(--surface)] p-3 flex flex-wrap items-center gap-2"
              >
                <label htmlFor="wj-chip-edit" className="text-sm text-[var(--ink-2)]">{t.result.editChipPrompt}</label>
                <input
                  id="wj-chip-edit"
                  type="text"
                  value={editingChipVal}
                  onChange={(e) => setEditingChipVal(e.target.value)}
                  className="flex-1 min-w-[180px] min-h-[44px] rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--ink)]"
                />
                <Button type="submit" size="sm" loading={refining}>{t.result.apply}</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setEditingChipKey(null)}>{t.result.cancel}</Button>
              </form>
            )}

            {/* One clarifying question, when there is one. */}
            {result.clarification && !clarificationSkipped && (
              <section className="rounded-2xl border border-[var(--gold)]/50 bg-[var(--surface)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-base text-[var(--ink)]">{result.clarification.question}</p>
                  <button type="button" onClick={() => setClarificationSkipped(true)} className="min-h-[44px] px-3 text-sm text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer shrink-0">
                    {t.result.skip}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {result.clarification.options.map((opt) => (
                    <Button key={opt} variant="secondary" size="sm" loading={refining} onClick={() => void handleRefine({ clarificationAnswer: opt, followup: opt })}>
                      {opt}
                    </Button>
                  ))}
                </div>
              </section>
            )}

            {/* 2. The dashboard. */}
            <div className="wj-tiles no-print" data-testid="result-tiles">
              {readiness && (
                <Tile art={<GaugeArt done={readiness.done} total={readiness.total} />} value={`${readiness.done}/${readiness.total}`}
                  sr={L('بنود منجزة', 'items done')} label={L('الجاهزية', 'Readiness')} onOpen={() => setOpenSheet(`block:${firstChecklist}`)} />
              )}
              {result.blocks.map((b, idx) => {
                const v = blockTileValue(b, ar);
                return <Tile key={idx} art={blockTileArt(b)} value={v.value} sr={v.sr} label={blockTileLabel(b, ar)} selected={openSheet === `block:${idx}`} onOpen={() => setOpenSheet(`block:${idx}`)} />;
              })}
              {result.summary.length > 1 && (
                <Tile art={<SummaryArt n={result.summary.length} />} value={String(result.summary.length)} sr={L('نقاط', 'points')}
                  label={L('الأهم الآن', 'Key points')} selected={openSheet === 'summary'} onOpen={() => setOpenSheet('summary')} />
              )}
              {aids?.path && (
                <Tile art={<MapPin className="w-10 h-10" />} value="5" sr={L('محطات', 'stops')} label={L('مسار الاستقبال', 'Reception path')} selected={openSheet === 'path'} onOpen={() => setOpenSheet('path')} />
              )}
              {aids?.table && (
                <Tile art={<Utensils className="w-10 h-10" />} value="4" sr={L('أطباق', 'courses')} label={L('المائدة الرسمية', 'Formal table')} selected={openSheet === 'table'} onOpen={() => setOpenSheet('table')} />
              )}
              <Tile art={<Camera className="w-10 h-10" />} value="5" sr={L('نقاط', 'points')} label={L('بطاقة مشاركة', 'Share card')} selected={openSheet === 'card'} onOpen={() => setOpenSheet('card')} />
            </div>

            {/* 3. Sources as three badges, plus the review status. */}
            <div className="flex flex-wrap items-center gap-2 no-print" aria-label={t.result.trust.sourcesBtn}>
              {(['official', 'customary', 'advisory'] as const).filter((lv) => levelCounts[lv] > 0).map((lv) => (
                <button key={lv} type="button" className={`wj-badge wj-badge-${lv}`} onClick={() => { setSourceLevel(lv); setHighlightedRuleId(null); setSourcesDrawerOpen(true); }}>
                  <BookOpen className="w-5 h-5" aria-hidden="true" />
                  {t.result.levels[lv]} <span className="tabular-nums">{levelCounts[lv]}</span>
                </button>
              ))}
              <span className="wj-badge wj-badge-quiet">
                {refining ? t.result.streaming.generating : state.demoContentActive === false ? t.result.reviewedBadge : <KitReviewSeal ar={ar} />}
              </span>
              {kitEvent && hasKitContent(kitEvent) && <KitPrintButton event={kitEvent} ar={ar} />}
            </div>

            {/* 4. Follow-up and feedback: one quiet row. */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!followupText.trim()) return;
                void handleRefine({ followup: followupText.trim() });
              }}
              className="no-print flex gap-2"
            >
              <label htmlFor="wijaha-followup-input" className="sr-only">{t.result.actions.followup}</label>
              <input
                id="wijaha-followup-input"
                type="text"
                value={followupText}
                onChange={(e) => setFollowupText(e.target.value)}
                placeholder={L('أضف تفصيلاً…', 'Add a detail…')}
                className="flex-1 min-w-0 min-h-[48px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 text-base text-[var(--ink)]"
              />
              <button type="submit" disabled={refining} aria-label={t.result.followupSend} className="wj-icon-btn wj-icon-btn-solid">
                <FollowupIcon className="w-6 h-6" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </form>
            <div className="no-print flex items-center justify-center gap-1">
              <button type="button" className="wj-icon-btn" disabled={feedbackSent} aria-label={t.result.trust.helpfulYes} title={t.result.trust.helpfulYes} onClick={() => void submitFeedback('up')}>
                <Check className="w-5 h-5" aria-hidden="true" />
              </button>
              <button type="button" className="wj-icon-btn" disabled={feedbackSent} aria-label={t.result.trust.helpfulNo} title={t.result.trust.helpfulNo} onClick={() => void submitFeedback('down')}>
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
              <button type="button" className="wj-icon-btn" aria-label={t.result.trust.reportError} title={t.result.trust.reportError} onClick={() => setReportModalOpen(true)}>
                <Flag className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* 5. One fixed bar of icon actions. */}
            <nav className="wj-result-actions no-print" aria-label={L('إجراءات النتيجة', 'Result actions')}>
              {actionItems.map((a) => {
                const Icon = a.icon;
                const primary = result.primaryAction.id === a.id || (a.id === 'download' && ['export_pdf', 'export_docx'].includes(result.primaryAction.id));
                return (
                  <button
                    key={a.id}
                    type="button"
                    disabled={a.busy}
                    aria-busy={a.busy || undefined}
                    className={`wj-action ${primary ? 'wj-action-primary' : ''}`}
                    onClick={() => {
                      if (a.id === 'print') { window.print(); return; }
                      if (a.id === 'download') { setOpenSheet('download'); return; }
                      executeResultAction(
                        a.id === 'request_expert'
                          ? { id: 'request_expert', label: a.label, targetUrl: result.expertSuggestion ? `/request/${result.expertSuggestion.serviceId}` : '/experts' }
                          : result.primaryAction.id === a.id ? result.primaryAction : { id: a.id, label: a.label },
                      );
                    }}
                  >
                    <Icon className="w-6 h-6" aria-hidden="true" />
                    <span>{a.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Print and PDF: the whole text, as before. */}
            <div className="wj-print-only">
              <ol className="list-decimal ps-6 space-y-2">
                {result.summary.map((line, idx) => <li key={idx}>{line}</li>)}
              </ol>
              {result.blocks.map((block, idx) => <ResultBlockRenderer key={idx} block={block} blockIndex={idx} />)}
            </div>

            {/* Details: one sheet per tile; they stay mounted so ticks and tabs survive closing. */}
            {result.blocks.map((block, idx) => (
              <Sheet key={`${result.id}-${idx}`} pane id={`wj-sheet-b${idx}`} open={openSheet === `block:${idx}`} onClose={closeSheet} title={blockTileLabel(block, ar)}>
                <ResultBlockRenderer block={block} blockIndex={idx} onInspectRule={inspectRule} onProgress={block.type === 'checklist' ? progressHandlers[idx] : undefined} />
              </Sheet>
            ))}
            <Sheet pane id="wj-sheet-summary" open={openSheet === 'summary'} onClose={closeSheet} title={t.result.summaryTitle}>
              <ol className="space-y-3">
                {result.summary.map((line, idx) => (
                  <li key={idx} className="flex gap-3 text-base text-[var(--ink)]">
                    <span className="wj-num tabular-nums">{idx + 1}</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
            </Sheet>
            {result.trust.sensitivity === 'high' && (
              <Sheet pane id="wj-sheet-alert" open={openSheet === 'alert'} onClose={closeSheet} title={L('حساسية عالية', 'High sensitivity')}>
                <p className="text-base text-[var(--ink)]">{t.result.highSensitivityAlert}</p>
              </Sheet>
            )}
            {result.assumptions.map((assump) => (
              <Sheet key={assump.id} pane id={`wj-sheet-a-${assump.id}`} open={openSheet === `assump:${assump.id}`} onClose={closeSheet} title={t.result.assumptionPrefix}>
                <div className="space-y-4">
                  <p className="text-base text-[var(--ink)]">{assump.text}</p>
                  {assump.editable && assump.alternativeText && (
                    <Button variant="secondary" loading={refining} onClick={() => { closeSheet(); void handleRefine({ followup: assump.alternativeText, elevateToHighSensitivity: true }); }}>
                      {t.result.changeAssumption}: {assump.alternativeText}
                    </Button>
                  )}
                </div>
              </Sheet>
            ))}
            {aids?.path && (
              <Sheet pane id="wj-sheet-path" open={openSheet === 'path'} onClose={closeSheet} title={L('مسار الاستقبال', 'Reception path')}>
                {openSheet === 'path' && <ReceptionPathAid result={result} locale={locale} onInspectRule={inspectRule} />}
              </Sheet>
            )}
            {aids?.table && (
              <Sheet pane id="wj-sheet-table" open={openSheet === 'table'} onClose={closeSheet} title={L('المائدة الرسمية', 'Formal table')}>
                {openSheet === 'table' && <PlaceSettingAid locale={locale} onInspectRule={inspectRule} />}
              </Sheet>
            )}
 <Sheet pane id="wj-sheet-download" open={openSheet === 'download'} onClose={closeSheet} title={L('تنزيل', 'Download')}>
              <div className="flex flex-wrap gap-3">
                <Button variant="primary" loading={exportingFormat === 'pdf'} onClick={() => executeResultAction({ id: 'export_pdf', label: t.result.actions.exportPdf })}>
                  <Download className="w-5 h-5" aria-hidden="true" />
                  <span>{t.result.actions.exportPdf}</span>
                </Button>
                <Button variant="secondary" loading={exportingFormat === 'docx'} onClick={() => executeResultAction({ id: 'export_docx', label: t.result.actions.exportDocx })}>
                  <FileText className="w-5 h-5" aria-hidden="true" />
                  <span>{t.result.actions.exportDocx}</span>
                </Button>
              </div>
            </Sheet>
            <Sheet pane id="wj-sheet-card" open={openSheet === 'card'} onClose={closeSheet} title={L('بطاقة مشاركة', 'Share card')}>
              <ShareCardPanel result={result} locale={locale} />
            </Sheet>

            {result.expertSuggestion && !expertDismissed && !result.blocks.some((b) => b.type === 'expert_review') && (
              <ExpertBridgeCard
                suggestion={result.expertSuggestion}
                onDismiss={() => {
                  setExpertDismissed(true);
                  window.localStorage.setItem(`wijaha_dismiss_expert_${result.id}`, '1');
                }}
              />
            )}
          </>
        )}
      </div>

      {/* Open Duo: the facing leaf. The question stays on one side; its sources are read here until a tile
          is chosen, and the chosen tile opens over them (Sheet pane). */}
      <aside className="wj-book-detail no-print" aria-label={t.result.trust.sourcesBtn}>
        <h2 className="text-lg font-bold text-[var(--ink)]">{t.result.trust.sourcesBtn}</h2>
        {result && (result.trust.sourcesDetail?.length ?? 0) > 0 ? (
          <>
            <p className="mt-1 text-sm text-[var(--ink-2)] tabular-nums">
              {t.result.trust.basedOn} {result.trust.ruleIds.length} {t.result.trust.rulesCount}
              <span className="block text-[var(--ink-3)]">{state.demoContentActive === false ? t.result.trust.reviewedNotice : t.result.trust.demoNotice}</span>
            </p>
            <div className="mt-3 space-y-3">{sourceCards(result.trust.sourcesDetail)}</div>
          </>
        ) : (
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            {streamStage ? L('تظهر المصادر هنا عند اكتمال الإجابة.', 'Sources appear here when the answer is complete.')
              : result ? L('اختر بطاقة لتقرأ تفصيلها هنا.', 'Choose a card to read it here.')
              : L('لا توجد مصادر لعرضها.', 'No sources to show.')}
          </p>
        )}
      </aside>

      {/* Sources (all, or one level when opened from its badge). */}
      <Dialog
        open={sourcesDrawerOpen}
        onClose={() => { setSourcesDrawerOpen(false); setSourceLevel(null); }}
        title={t.result.trust.sourcesBtn}
        subtitle={state.demoContentActive === false ? t.result.trust.reviewedNotice : t.result.trust.demoNotice}
      >
        <div className="space-y-3">
          {result && (
            <p className="text-sm text-[var(--ink-2)] tabular-nums">
              {t.result.trust.basedOn} {result.trust.ruleIds.length} {t.result.trust.rulesCount}
              {result.trust.unreviewedClaims > 0 && <span className="block mt-1 text-[var(--ink-3)]">{t.result.trust.unreviewedWarning}</span>}
            </p>
          )}
          {sourceCards((result?.trust.sourcesDetail || []).filter((src) => !sourceLevel || src.level === sourceLevel || src.ruleId === highlightedRuleId))}
        </div>
      </Dialog>

      <Dialog open={reportModalOpen} onClose={() => setReportModalOpen(false)} title={t.result.trust.reportError}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitFeedback('down', true, reportText);
          }}
          className="space-y-4"
        >
          <textarea
            required
            rows={4}
            value={reportText}
            onChange={(e) => setReportText(e.target.value)}
            placeholder={t.result.trust.reportPlaceholder}
            aria-label={t.result.trust.reportError}
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3 text-sm text-[var(--ink)]"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setReportModalOpen(false)}>{t.result.cancel}</Button>
            <Button type="submit" variant="primary">{t.result.trust.submitReport}</Button>
          </div>
        </form>
      </Dialog>

      <ToastNotice message={toast} onDismiss={() => setToast(null)} />
    </AppShell>
  );
}
