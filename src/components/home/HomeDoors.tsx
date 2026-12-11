import React from 'react';
import { Link } from 'react-router-dom';
import { useSvgIds, VisualDefs } from '../visuals/svg-kit.tsx';
import { SceneCourtyard, SceneDining, SceneEntrance, SceneVisuals } from '../ui/DarScenes.tsx';

/** Doorways under the home majlis to what the search box does not show: the same room drawings as «الدار». */
const DOORS = [
  { to: '/showcase', ar: 'المائدة والمنصة ثلاثية الأبعاد', en: '3D table and podium', arNote: 'أدِر المشهد وانظر أين يوضع كل شيء.', enNote: 'Turn the scene and see where everything goes.', Scene: SceneDining },
  { to: '/occasions', ar: 'رادار المناسبات', en: 'Occasions radar', arNote: 'الأعياد والأيام الوطنية القادمة لشركائك.', enNote: 'Your partners’ coming feasts and national days.', Scene: SceneCourtyard },
  { to: '/live', ar: 'رفيقك يوم الفعالية', en: 'Event-day companion', arNote: 'جدول اليوم والعدّ التنازلي لكل بند.', enNote: 'The run sheet with a countdown to each item.', Scene: SceneEntrance },
  { to: '/visuals', ar: 'المكتبة المرئية', en: 'Visual library', arNote: 'الجلوس والاستقبال والأعلام مرسومة.', enNote: 'Seating, reception and flags, drawn.', Scene: SceneVisuals },
];

export function HomeDoors({ ar }: { ar: boolean }) {
  const p = useSvgIds();
  return (
    <section className="wj-doors" aria-labelledby="home-doors-h" data-testid="home-doors">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="home-doors-h" className="text-xl font-bold text-[var(--ink)]">{ar ? 'وفي الدار أيضاً' : 'Also in the house'}</h2>
        <Link to="/tools" className="wj-home-how">{ar ? 'كل الأدوات' : 'All tools'}</Link>
      </div>
      <svg width="0" height="0" aria-hidden="true" focusable="false" className="absolute"><VisualDefs p={p} /></svg>
      <ul className="wj-doors-list">
        {DOORS.map(({ to, Scene, ...d }) => (
          <li key={to}>
            <Link to={to} className="wj-door">
              <span className="wj-door-art" aria-hidden="true">
                <svg viewBox="-74 -48 148 96" focusable="false"><Scene p={p} /></svg>
              </span>
              <span className="wj-door-name">{ar ? d.ar : d.en}</span>
              <span className="wj-door-note">{ar ? d.arNote : d.enNote}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
