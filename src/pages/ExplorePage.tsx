import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award, FolderOpen, Handshake, LayoutGrid, Plane, Search, User, Utensils,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { HomeDoors } from '../components/home/HomeDoors';
import { LiveMajlis } from '../components/visuals/LiveMajlis';
import { useAuth } from '../lib/auth-client';
import { useI18n } from '../lib/i18n';
import { tipOfDay } from '../shared/today.ts';
import type { Guest } from '../shared/visuals/precedence.ts';

const SEARCH_DRAFT_KEY = 'wijaha_draft_query';
const EXAMPLE_ICONS = [Utensils, Handshake, Plane];

/** The rich, visual experience lives here; the first screen remains the search box. */
export function ExplorePage() {
  const { locale, t } = useI18n();
  const { state } = useAuth();
  const navigate = useNavigate();
  const ar = locale === 'ar';
  const L = (a: string, e: string) => (ar ? a : e);
  const tip = useMemo(() => tipOfDay(new Date()), []);
  const recent = state.authenticated ? (state.recentProjects ?? []).slice(0, 3) : [];
  const sampleGuests = useMemo<Guest[]>(() => (ar
    ? [
        { id: 'g1', name: 'سالم', title: 'سفير' },
        { id: 'g2', name: 'خالد', title: 'وزير' },
        { id: 'g3', name: 'نورة', title: 'مستشار' },
        { id: 'g4', name: 'فهد', title: 'وكيل وزارة' },
      ]
    : [
        { id: 'g1', name: 'Salem', title: 'Ambassador' },
        { id: 'g2', name: 'Khalid', title: 'Minister' },
        { id: 'g3', name: 'Noura', title: 'Adviser' },
        { id: 'g4', name: 'Fahad', title: 'Undersecretary' },
      ]), [ar]);

  const areas = [
    { to: '/projects', Icon: FolderOpen, title: L('مشاريعي', 'My projects'), detail: L('خططك وملفات مناسباتك', 'Your plans and event files') },
    { to: '/tools', Icon: LayoutGrid, title: L('الأدوات', 'Tools'), detail: L('كل ما تحتاجه للمراسم', 'Everything for formal events') },
    { to: '/practice', Icon: Award, title: L('المحاكاة', 'Practice'), detail: L('تدرّب على المواقف بثقة', 'Rehearse situations with confidence') },
    { to: '/account', Icon: User, title: L('حسابي', 'My account'), detail: L('إعداداتك وبياناتك', 'Your profile and settings') },
  ];

  const submitExample = (query: string) => {
    const value = query.trim();
    if (value.length < 2 || value.length > 2000) return;
    window.sessionStorage.setItem(SEARCH_DRAFT_KEY, value);
    navigate(`/r/live?q=${encodeURIComponent(value)}`);
  };

  return (
    <AppShell>
      <div className="wj-explore max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        <div className="wj-explore-main space-y-8">
          <header className="wj-page-head justify-between flex-wrap">
            <div>
              <p className="wj-eyebrow">{L('بيت وجاهة', 'The WIJAHA house')}</p>
              <h1 className="mt-1 text-3xl font-bold text-[var(--ink)]">
                {L('اكتشف وجاهة', 'Explore WIJAHA')}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-[var(--ink-2)]">
                {L('أدوات ومشاهد وأفكار تساعدك في كل مناسبة؛ اختر ما تحتاجه، أو ابدأ بسؤالك.', 'Tools, visual guides and ideas for every occasion. Choose a space or start with a question.')}
              </p>
            </div>
            <Link to="/" className="wj-chip wj-chip-btn shrink-0">
              <Search className="w-4 h-4 text-[var(--gold-ink)]" aria-hidden="true" />
              {L('العودة إلى البحث', 'Back to search')}
            </Link>
          </header>

          <nav aria-label={L('مساحات وجاهة', 'WIJAHA spaces')} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {areas.map(({ to, Icon, title, detail }) => (
              <Link
                key={to}
                to={to}
                className="wj-about-card min-h-[148px] transition-colors hover:border-[var(--gold)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--gold)] focus-visible:outline-offset-2"
              >
                <span className="wj-about-ico" aria-hidden="true"><Icon className="w-6 h-6" /></span>
                <span className="text-sm font-bold text-[var(--ink)]">{title}</span>
                <span className="text-xs text-[var(--ink-3)]">{detail}</span>
              </Link>
            ))}
          </nav>

          <section aria-labelledby="explore-search-title" className="space-y-3">
            <div>
              <h2 id="explore-search-title" className="text-xl font-bold text-[var(--ink)]">
                {L('ابدأ من موقف', 'Start with a situation')}
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-3)]">
                {L('أمثلة سريعة تفتح لك محرك البحث مباشرة.', 'Quick examples that open the search right away.')}
              </p>
            </div>
            <div className="wj-home-chiprow">
              {t.home.examples.map((example, index) => {
                const Icon = EXAMPLE_ICONS[index % EXAMPLE_ICONS.length];
                return (
                  <button
                    key={example.query}
                    type="button"
                    onClick={() => submitExample(example.query)}
                    className="wj-chip wj-chip-btn"
                  >
                    <Icon className="w-4 h-4 text-[var(--gold-ink)]" aria-hidden="true" />
                    {example.label}
                  </button>
                );
              })}
            </div>
          </section>

          <p className="wj-today" data-testid="explore-today">
            <span className="wj-today-label">{L('اليوم', 'Today')}</span>
            <span>{ar ? tip.ar : tip.en}</span>
          </p>

          {recent.length > 0 && (
            <section aria-labelledby="explore-recent-title" className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="explore-recent-title" className="text-lg font-bold text-[var(--ink)]">
                  {L('أكمل من حيث توقفت', 'Pick up where you left off')}
                </h2>
                <Link to="/projects" className="wj-home-how">{L('كل المشاريع', 'All projects')}</Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {recent.map((project) => (
                  <Link key={project.id} to={`/projects/${project.id}`} className="wj-recent" title={project.title}>
                    <FolderOpen className="w-5 h-5 text-[var(--gold-ink)] shrink-0" aria-hidden="true" />
                    <span className="truncate">{project.title}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

        </div>
        <div className="wj-explore-aside space-y-8">
          <div className="wj-home-majlis">
            <div className="max-w-4xl mx-auto">
              <LiveMajlis guests={sampleGuests} hostName={L('المضيف', 'Host')} ar={ar} maxGuests={4} />
              <p className="mt-2 text-center">
                <Link to="/seating" className="wj-home-how">
                  {L('رتّب ضيوفك في استوديو الجلوس', 'Arrange your guests in the seating studio')}
                </Link>
              </p>
            </div>
          </div>

          <HomeDoors ar={ar} />

          <div className="border-t border-[var(--line)] pt-4 text-center">
            <Link to="/about" className="wj-home-how">
              {L('كيف تعمل وجاهة؟', 'How does WIJAHA work?')}
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
