import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Award, BarChart3, BookOpen, Check, Clock, MapPin, Play,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { ExpertBridgeCard } from '../components/result-blocks/ResultBlocks';
import { PassportSeals } from '../components/visuals/PassportSeals';
import {
  Button,
  DemoContentNotice,
  ErrorBanner,
} from '../components/ui/Primitives';
import { LevelStars, PolishEmpty, PolishShimmer, RankSeal, ScenarioScene, sceneFor } from '../components/ui/PolishArt';
import { useAuth } from '../lib/auth-client';
import { useI18n } from '../lib/i18n';
import { liveSimulationEnd, liveSimulationFinish, liveSimulationUpdate } from '../native/liveSimulation';
import type { CompetencyCode, ScenarioNode, SimulationReport } from '../shared/types';

interface ScenarioSummary {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  level: number;
  estimatedMinutes: number;
  competencies: CompetencyCode[];
  nodes: ScenarioNode[];
  status: string;
}

// ---------------------------------------------------------------------------
// 1. Scenarios Directory (/practice)
// ---------------------------------------------------------------------------

export function PracticeListPage() {
  const { locale, t } = useI18n();
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/scenarios')
      .then((r) => r.json())
      .then((d: { scenarios: ScenarioSummary[] }) => setScenarios(d.scenarios || []))
      .finally(() => setLoading(false));
  }, []);

  const levelLabel = (lvl: number) =>
    lvl === 1 ? t.practice.level1 : lvl === 2 ? t.practice.level2 : t.practice.level3;

  return (
    <AppShell>
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <header className="wj-page-head justify-between flex-wrap">
          <h1 className="text-2xl sm:text-3xl text-[var(--ink)]">{t.practice.title}</h1>
          <DemoContentNotice text={t.practice.demoTag} compact />
        </header>

        {loading ? (
          <PolishShimmer count={3} tall />
        ) : scenarios.length === 0 ? (
          <PolishEmpty kind="scenarios" title={locale === 'ar' ? 'لا مواقف متاحة الآن' : 'No scenarios right now'} />
        ) : (
          <ul className="pl-gallery">
            {scenarios.map((sc, i) => {
              const title = locale === 'ar' ? sc.titleAr : sc.titleEn;
              return (
                <li key={sc.id}>
                  <Link to={`/practice/${sc.id}`} className="pl-sc pl-paper" data-testid={`scenario-${sc.id}`}>
                    <span className="pl-sc-art">
                      <ScenarioScene kind={sceneFor(`${sc.titleAr} ${sc.titleEn}`, i)} />
                      <span className="pl-sc-no tabular-nums" aria-hidden="true">{i + 1}</span>
                    </span>
                    <span className="pl-sc-body">
                      <span className="pl-sc-title pl-serif">{title}</span>
                      <span className="pl-sc-meta">
                        <LevelStars level={Math.min(3, Math.max(1, sc.level))} label={levelLabel(sc.level)} />
                        <span className="pl-dur"><Clock className="w-5 h-5" aria-hidden="true" />{sc.estimatedMinutes} {t.practice.minutes}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 2. Interactive Simulation Runner (/practice/:scenarioId)
// ---------------------------------------------------------------------------

export function SimulationRunnerPage() {
  const { scenarioId } = useParams<{ scenarioId: string }>();
  const { locale, t } = useI18n();
  const { getBearerHeaders } = useAuth();
  const navigate = useNavigate();

  const [runId, setRunId] = useState<string | null>(null);
  const [scenario, setScenario] = useState<ScenarioSummary | null>(null);
  const [currentNodeId, setCurrentNodeId] = useState<string>('');
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [freeText, setFreeText] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [stepOutcome, setStepOutcome] = useState<{
    feedback: string;
    ruleIds: string[];
    finished: boolean;
    nextNodeId?: string;
  } | null>(null);

  useEffect(() => {
    if (!scenarioId) return;
    setErrorMsg(null);
    fetch('/api/simulations', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
      body: JSON.stringify({ scenarioId, locale }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('failed');
        const data = (await res.json()) as {
          runId: string;
          scenario: ScenarioSummary;
          currentNodeId: string;
        };
        setRunId(data.runId);
        setScenario(data.scenario);
        setCurrentNodeId(data.currentNodeId);
      })
      .catch(() => setErrorMsg(t.home.networkError));
  }, [scenarioId, locale, getBearerHeaders, t.home.networkError]);

  const playableNodes = useMemo(
    () => (scenario?.nodes || []).filter((n) => !n.isEnd),
    [scenario],
  );
  const currentNode = useMemo(
    () => playableNodes.find((n) => n.id === currentNodeId) ?? null,
    [playableNodes, currentNodeId],
  );
  const currentIndex = playableNodes.findIndex((n) => n.id === currentNodeId);
  const progressPct =
    playableNodes.length > 0
      ? Math.round(((Math.max(0, currentIndex) + 1) / playableNodes.length) * 100)
      : 20;

  // The Android app's ongoing notification follows the run (no-op elsewhere). It leaves with the page unless the
  // run was completed, when «report ready» stays for the system to remove.
  const startedAtMs = useMemo(() => Date.now(), [runId]);
  const liveFinished = React.useRef(false);
  const liveTitle = scenario ? (locale === 'ar' ? scenario.titleAr : scenario.titleEn) : '';
  useEffect(() => {
    if (!runId || !scenario || currentIndex < 0 || liveFinished.current) return;
    liveSimulationUpdate({
      runId, position: currentIndex + 1, total: playableNodes.length, startedAtMs, arabic: locale === 'ar', title: liveTitle,
    });
  }, [runId, scenario, currentIndex, playableNodes.length, startedAtMs, locale, liveTitle]);
  useEffect(() => () => { if (!liveFinished.current) liveSimulationEnd(); }, []);

  const submitCurrentStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runId || !currentNode) return;
    if (currentNode.kind === 'choice' && !selectedOptionId) return;
    if (currentNode.kind === 'free_text' && freeText.trim().length < 2) return;

    setSubmitting(true);
    try {
      const res = await fetch(`/api/simulations/${encodeURIComponent(runId)}/step`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
        body: JSON.stringify({
          nodeId: currentNode.id,
          optionId: selectedOptionId,
          freeText,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          finished: boolean;
          nextNodeId?: string;
          stepFeedback: { ar: string; en: string; ruleIds: string[] };
        };
        setStepOutcome({
          feedback: locale === 'ar' ? data.stepFeedback.ar : data.stepFeedback.en,
          ruleIds: data.stepFeedback.ruleIds,
          finished: data.finished,
          nextNodeId: data.nextNodeId,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const advanceNext = () => {
    if (!stepOutcome) return;
    if (stepOutcome.finished && runId) {
      liveFinished.current = true;
      liveSimulationFinish({
        runId, position: playableNodes.length, total: playableNodes.length, startedAtMs, arabic: locale === 'ar', title: liveTitle,
      });
      navigate(`/practice/report/${runId}`);
      return;
    }
    if (stepOutcome.nextNodeId) {
      setCurrentNodeId(stepOutcome.nextNodeId);
      setSelectedOptionId('');
      setFreeText('');
      setStepOutcome(null);
    }
  };

  return (
    <AppShell>
      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        {errorMsg && <ErrorBanner message={errorMsg} />}

        {!scenario && !errorMsg && <PolishShimmer count={1} tall />}

        {scenario && currentNode && (
          <>
            <header className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-2)] tabular-nums">
                <DemoContentNotice text={t.practice.demoTag} compact />
                <span>
                  {t.practice.progress}: {currentIndex + 1} / {playableNodes.length}
                </span>
              </div>
              <div className="pl-run-head">
                <ScenarioScene kind={sceneFor(`${scenario.titleAr} ${scenario.titleEn}`, 0)} />
                <h1 className="pl-serif text-2xl font-bold text-[var(--ink)]">
                  {locale === 'ar' ? scenario.titleAr : scenario.titleEn}
                </h1>
              </div>
              <div className="pl-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
                <i style={{ width: `${progressPct}%` }} />
              </div>
            </header>

            <section className="pl-paper pl-pad space-y-5">
              {currentNode.persona && (
                <div className="pl-persona flex-col !items-start !gap-0.5 text-xs">
                  <p className="font-bold text-[var(--ink)]">
                    {locale === 'ar' ? currentNode.persona.nameAr : currentNode.persona.nameEn} ·{' '}
                    <span className="text-[var(--gold-ink)]">
                      {locale === 'ar' ? currentNode.persona.roleAr : currentNode.persona.roleEn}
                    </span>
                  </p>
                  <p className="text-[var(--ink-2)]">
                    {locale === 'ar' ? currentNode.persona.styleAr : currentNode.persona.styleEn}
                  </p>
                </div>
              )}

              <p className="text-base text-[var(--ink)] leading-relaxed font-normal">
                {locale === 'ar' ? currentNode.narrativeAr : currentNode.narrativeEn}
              </p>

              {!stepOutcome ? (
                <form onSubmit={(e) => void submitCurrentStep(e)} className="space-y-4">
                  {currentNode.kind === 'choice' ? (
                    <div className="space-y-2.5">
                      {(currentNode.options || []).map((opt) => {
                        const active = selectedOptionId === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedOptionId(opt.id)}
                            className="pl-opt"
                          >
                            {locale === 'ar' ? opt.textAr : opt.textEn}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-[var(--ink-2)]">
                        {t.practice.freeTextLabel}
                      </label>
                      {(currentNode.promptHintAr || currentNode.promptHintEn) && (
                        <p className="text-xs text-[var(--ink-3)]">
                          {locale === 'ar' ? currentNode.promptHintAr : currentNode.promptHintEn}
                        </p>
                      )}
                      <textarea
                        rows={4}
                        required
                        value={freeText}
                        onChange={(e) => setFreeText(e.target.value)}
                        className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3.5 text-sm text-[var(--ink)]"
                      />
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    loading={submitting}
                    disabled={
                      currentNode.kind === 'choice'
                        ? !selectedOptionId
                        : freeText.trim().length < 2
                    }
                  >
                    {t.practice.submitStep}
                  </Button>
                </form>
              ) : (
                <div className="pl-feedback space-y-4">
                  <div className="flex items-start gap-2.5">
                    <BookOpen className="w-5 h-5 text-[var(--gold-ink)] shrink-0 mt-1" />
                    <div className="space-y-1.5">
                      <p className="text-sm text-[var(--ink)] leading-relaxed">
                        {stepOutcome.feedback}
                      </p>
                      {stepOutcome.ruleIds.length > 0 && (
                        <p className="text-xs font-mono text-[var(--ink-3)]" dir="ltr">
                          {stepOutcome.ruleIds.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                  <Button variant="primary" onClick={advanceNext}>
                    {stepOutcome.finished ? t.practice.finishReport : t.practice.nextNode}
                  </Button>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 3. Competency Report Page + SVG Radar & Longitudinal Infographics
// ---------------------------------------------------------------------------

export function SimulationReportPage() {
  const { runId } = useParams<{ runId: string }>();
  const { locale, t } = useI18n();
  const [report, setReport] = useState<SimulationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissedBridge, setDismissedBridge] = useState(false);

  useEffect(() => {
    if (!runId) return;
    fetch(`/api/simulations/${encodeURIComponent(runId)}/report`)
      .then(async (res) => {
        if (!res.ok) throw new Error('missing');
        const data = (await res.json()) as { report: SimulationReport };
        setReport(data.report);
      })
      .catch(() => setError(t.notFound.title));
  }, [runId, t.notFound.title]);

  return (
    <AppShell>
      <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-7">
        {error && <ErrorBanner message={error} />}
        {!report && !error && <PolishShimmer count={1} tall />}

        {report && (
          <>
            <header className="pl-report-head pl-paper pl-pad">
              <RankSeal
                value={`${report.competencyBreakdown.length}/7`}
                caption={locale === 'ar' ? 'كفايات' : 'assessed'}
              />
              <div className="space-y-2">
                <DemoContentNotice text={t.practice.demoTag} compact />
                <h1 className="pl-serif text-2xl sm:text-3xl font-bold text-[var(--ink)]">
                  {t.practice.reportTitle}
                </h1>
                <p className="text-sm text-[var(--ink-2)]">
                  {locale === 'ar' ? report.scenarioTitleAr : report.scenarioTitleEn}
                </p>
              </div>
            </header>

            {/* Mandatory Methodology Disclaimer (Section 14.3) */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-4 py-3 text-xs text-[var(--ink-2)] flex items-center gap-2.5">
              <MapPin className="w-5 h-5 text-[var(--gold-ink)] shrink-0" aria-hidden="true" />
              <span>{t.practice.disclaimer}</span>
            </div>

            <Link to="/posture" className="wj-btn-text" data-testid="sim-posture-link">{locale === 'ar' ? 'شاهد الوضعية الصحيحة' : 'See the right posture'}</Link>

            <PassportSeals
              ar={locale === 'ar'}
              title={locale === 'ar' ? 'جواز وجاهة: الكفايات السبع' : 'Wijaha passport: the seven competencies'}
              items={(['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'] as CompetencyCode[]).map((c) => {
                const hit = report.competencyBreakdown.find((cb) => cb.competency === c);
                return {
                  key: c,
                  code: c,
                  label: t.practice.competencies[c].replace(/^C\d\s*·\s*/, ''),
                  stamped: !!hit,
                  value: hit ? `${hit.pct}%` : undefined,
                  emptyNote: locale === 'ar' ? 'لم تُقيَّم في هذه الجلسة' : 'not assessed in this session',
                };
              })}
            />

            {/* Competency Infographic Breakdown (No single aggregate score headline!) */}
            <section className="pl-paper pl-pad grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              {/* SVG Radar Polygon Infographic */}
              <div className="md:col-span-5 flex justify-center">
                <CompetencyRadarSvg items={report.competencyBreakdown} />
              </div>

              {/* Individual Competency Bars */}
              <div className="md:col-span-7 space-y-4">
                {report.competencyBreakdown.map((cb) => (
                  <div key={cb.competency} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--ink)]">
                        {t.practice.competencies[cb.competency]}
                      </span>
                      <span className="tabular-nums font-mono text-[var(--ink-2)]">
                        {cb.score} / {cb.maxScore} ({cb.pct}%)
                      </span>
                    </div>
                    <div className="pl-bar">
                      <div
                        className={`h-full rounded-full ${
                          cb.pct >= 75
                            ? 'bg-[var(--success)]'
                            : cb.pct >= 50
                              ? 'bg-[var(--gold)]'
                              : 'bg-[var(--warning)]'
                        }`}
                        style={{ width: `${Math.max(8, cb.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Longitudinal Trend SVG Chart (if multiple runs recorded) */}
            {report.historyPoints && report.historyPoints.length > 1 && (
              <section className="pl-paper pl-pad space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
                  <BarChart3 className="w-5 h-5 text-[var(--gold-ink)]" />
                  <span>{t.practice.progressOverTime}</span>
                </div>
                <div className="flex items-end gap-4 pt-2">
                  {report.historyPoints.map((pt) => (
                    <div key={pt.runIndex} className="flex-1 flex flex-col items-center gap-1.5">
                      <span className="text-xs font-mono tabular-nums text-[var(--ink-2)]">
                        {pt.avgPct}%
                      </span>
                      <div className="w-full max-w-[44px] h-24 bg-[var(--surface-2)] rounded-md flex items-end overflow-hidden">
                        <div
                          className="w-full bg-[var(--primary)] rounded-t-md"
                          style={{ height: `${Math.max(12, pt.avgPct)}%` }}
                        />
                      </div>
                      <span className="text-xs text-[var(--ink-3)] tabular-nums">
                        #{pt.runIndex}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Strengths & Improvement Gaps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <section className="pl-paper pl-pad space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--success)]">
                  <Award className="w-5 h-5" />
                  <span>{t.practice.strengthsTitle}</span>
                </div>
                <ul className="space-y-2.5 text-sm text-[var(--ink)]">
                  {report.strengths.map((st, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className="w-5 h-5 text-[var(--success)] shrink-0 mt-0.5" />
                      <span>{locale === 'ar' ? st.noteAr : st.noteEn}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="pl-paper pl-pad space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--gold-ink)]">
                  <MapPin className="w-5 h-5" />
                  <span>{t.practice.gapsTitle}</span>
                </div>
                {report.gaps.length === 0 ? (
                  <p className="text-sm text-[var(--ink-2)] leading-relaxed">
                    {locale === 'ar'
                      ? 'لم تُرصد فجوات حرجة في هذه الجلسة؛ يمكنك تجربة سيناريو بمستوى أعلى لتوسيع نطاق التحدي.'
                      : 'No critical gaps observed in this session; try a higher-level scenario to test additional competencies.'}
                  </p>
                ) : (
                  <ul className="space-y-3 text-sm text-[var(--ink)]">
                    {report.gaps.map((gp, idx) => (
                      <li key={idx} className="space-y-1">
                        <p className="font-normal">{locale === 'ar' ? gp.noteAr : gp.noteEn}</p>
                        <p className="text-xs text-[var(--ink-2)]">
                          {locale === 'ar' ? gp.exampleAr : gp.exampleEn}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Step-by-Step Protocol Explanations */}
            <section className="pl-paper pl-pad space-y-4">
              <h2 className="text-base font-bold text-[var(--ink)]">
                {t.practice.whyCorrectTitle}
              </h2>
              <div className="divide-y divide-[var(--line)]">
                {report.explanations.map((ex, idx) => (
                  <div key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                    <p className="text-sm text-[var(--ink)] leading-relaxed">
                      {locale === 'ar' ? ex.feedbackAr : ex.feedbackEn}
                    </p>
                    {ex.ruleIds.length > 0 && (
                      <p className="text-xs font-mono text-[var(--ink-3)]" dir="ltr">
                        {ex.ruleIds.join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Expert Bridge if repeated competency gap */}
            {report.expertBridgeSuggestion && !dismissedBridge && (
              <ExpertBridgeCard
                suggestion={report.expertBridgeSuggestion}
                onDismiss={() => setDismissedBridge(true)}
              />
            )}

            <div className="flex flex-wrap gap-3">
              {report.recommendedNextScenarioId && (
                <Link to={`/practice/${report.recommendedNextScenarioId}`}>
                  <Button variant="primary">
                    {locale === 'ar' ? 'انتقل للسيناريو التالي المقترح' : 'Try Next Recommended Scenario'}
                  </Button>
                </Link>
              )}
              <Link to="/practice">
                <Button variant="secondary">{t.nav.practice}</Button>
              </Link>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

const ALL_COMPETENCY_AXES: CompetencyCode[] = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];

function CompetencyRadarSvg({
  items,
}: {
  items: SimulationReport['competencyBreakdown'];
}) {
  const size = 232;
  const center = size / 2;
  const radius = 78;
  const itemMap = new Map(items.map((it) => [it.competency, it.pct]));
  const axes = ALL_COMPETENCY_AXES.map((code) => ({
    code,
    assessed: itemMap.has(code),
    // D1: never invent a value for a competency that was not assessed in this session
    pct: itemMap.get(code) ?? null,
  }));
  const count = axes.length;

  const getPoint = (idx: number, pct: number) => {
    const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
    const r = (Math.max(0, Math.min(100, pct)) / 100) * radius;
    return {
      x: center + r * Math.cos(angle),
      y: center + r * Math.sin(angle),
      ax: center + radius * Math.cos(angle),
      ay: center + radius * Math.sin(angle),
      lx: center + (radius + 20) * Math.cos(angle),
      ly: center + (radius + 20) * Math.sin(angle),
    };
  };

  const assessedAxes = axes
    .map((ax, idx) => ({ ...ax, idx }))
    .filter((ax): ax is typeof ax & { pct: number } => ax.pct !== null);
  // Only connect real scores; with fewer than 3 assessed axes a polygon would imply data that does not exist.
  const polygonPoints =
    assessedAxes.length >= 3
      ? assessedAxes
          .map((ax) => {
            const pt = getPoint(ax.idx, ax.pct);
            return `${pt.x},${pt.y}`;
          })
          .join(' ')
      : null;

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-56 h-56 select-none" aria-hidden="true">
      {[0.33, 0.66, 1].map((ring) => (
        <circle
          key={ring}
          cx={center}
          cy={center}
          r={radius * ring}
          fill="none"
          stroke="var(--line)"
          strokeWidth="1"
        />
      ))}
      {axes.map((ax, idx) => {
        const pt = getPoint(idx, 100);
        return (
          <line
            key={`spoke-${ax.code}`}
            x1={center}
            y1={center}
            x2={pt.ax}
            y2={pt.ay}
            stroke="var(--line)"
            strokeDasharray="2 2"
            strokeWidth="1"
          />
        );
      })}
      {polygonPoints && (
        <polygon
          points={polygonPoints}
          fill="color-mix(in srgb, var(--fx-gold-deep) 22%, transparent)"
          stroke="var(--gold)"
          strokeWidth="2"
        />
      )}
      {assessedAxes.map((ax) => {
        const pt = getPoint(ax.idx, ax.pct);
        return (
          <line
            key={`value-${ax.code}`}
            x1={center}
            y1={center}
            x2={pt.x}
            y2={pt.y}
            stroke="var(--gold)"
            strokeWidth="3"
            strokeLinecap="round"
          />
        );
      })}
      {axes.map((ax, idx) => {
        const pt = getPoint(idx, ax.pct ?? 0);
        return (
          <g key={ax.code}>
            {ax.pct !== null && <circle cx={pt.x} cy={pt.y} r="4" fill="var(--primary)" />}
            <text
              x={pt.lx}
              y={pt.ly + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight={ax.assessed ? '700' : '400'}
              fill={ax.assessed ? 'var(--ink)' : 'var(--ink-3)'}
            >
              {ax.code}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

