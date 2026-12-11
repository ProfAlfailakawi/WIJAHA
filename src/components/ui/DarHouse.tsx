import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../lib/i18n';
import { useDuoBook } from '../../lib/duo-posture';
import { useSvgIds, VisualDefs } from '../visuals/svg-kit.tsx';
import {
  SceneCheck, SceneCoffee, SceneCourtyard, SceneDesk, SceneDining, SceneEntrance, SceneGallery, SceneGuestbook,
  SceneLibrary, SceneMajlis, SceneMirror, SceneOrg, SceneReview, SceneVisuals,
} from './DarScenes.tsx';
import './../../design/dar.css';

/**
 * «الدار» — the tools as a top-down Gulf house. Every room is a real link to a tool, drawn in the same language
 * as the home «المجلس الحي». Two plans share the same rooms: a wide courtyard house and a tall single-column house for phones.
 */

type Rect = [number, number, number, number];
interface Room {
  to: string;
  ar: string;
  en: string;
  wide: Rect;
  tall: Rect;
  tint: string;
  Scene: React.ComponentType<{ p: string }>;
}

/** route → room. Order = the order the rooms light up. */
export const DAR_ROOMS: Room[] = [
  { to: '/live', ar: 'وجاهة مباشر', en: 'Protocol LIVE', wide: [474, 434, 200, 242], tall: [16, 962, 200, 120], tint: 'var(--fx-cream)', Scene: SceneEntrance },
  { to: '/seating', ar: 'الجلوس', en: 'Seating', wide: [24, 24, 370, 190], tall: [16, 16, 328, 150], tint: 'var(--fx-sand)', Scene: SceneMajlis },
  { to: '/showcase', ar: 'المعرض', en: '3D showcase', wide: [24, 434, 260, 242], tall: [16, 460, 160, 120], tint: 'var(--fx-sand)', Scene: SceneDining },
  { to: '/posture', ar: 'لغة الجسد', en: 'Body language', wide: [24, 224, 150, 200], tall: [16, 588, 160, 120], tint: 'var(--fx-cream)', Scene: SceneMirror },
  { to: '/learn', ar: 'التعلّم', en: 'Learning', wide: [404, 24, 210, 190], tall: [16, 174, 160, 120], tint: 'var(--fx-sand)', Scene: SceneLibrary },
  { to: '/event', ar: 'ملف الفعالية', en: 'Event file', wide: [654, 224, 160, 200], tall: [184, 174, 160, 120], tint: 'var(--fx-cream)', Scene: SceneDesk },
  { to: '/projects', ar: 'مشاريعي', en: 'Projects', wide: [824, 224, 152, 200], tall: [184, 716, 160, 120], tint: 'var(--fx-sand)', Scene: SceneGuestbook },
  { to: '/occasions', ar: 'رادار المناسبات', en: 'Occasions', wide: [384, 224, 260, 200], tall: [16, 302, 328, 150], tint: 'var(--fx-sand)', Scene: SceneCourtyard },
  { to: '/check', ar: 'فحص الخطة', en: 'Plan check', wide: [844, 434, 132, 242], tall: [224, 962, 120, 120], tint: 'var(--fx-cream)', Scene: SceneCheck },
  { to: '/voice', ar: 'محاكاة صوتية', en: 'Voice practice', wide: [294, 434, 170, 242], tall: [184, 460, 160, 120], tint: 'var(--fx-cream)', Scene: SceneCoffee },
  { to: '/photo-check', ar: 'فحص الصورة', en: 'Photo check', wide: [184, 224, 190, 200], tall: [184, 588, 160, 120], tint: 'var(--fx-cream)', Scene: SceneGallery },
  { to: '/visuals', ar: 'المرئيات', en: 'Visuals', wide: [684, 434, 150, 242], tall: [16, 716, 160, 120], tint: 'var(--fx-sand)', Scene: SceneVisuals },
  { to: '/org-protocol', ar: 'بروتوكول المؤسسة', en: 'Org protocol', wide: [624, 24, 180, 190], tall: [16, 844, 160, 110], tint: 'var(--fx-sand)', Scene: SceneOrg },
  { to: '/review', ar: 'حالة المراجعة', en: 'Review status', wide: [814, 24, 162, 190], tall: [184, 844, 160, 110], tint: 'var(--fx-cream)', Scene: SceneReview },
];

const PLAN = { wide: { w: 1000, h: 700 }, tall: { w: 360, h: 1098 } } as const;

function useWide(): boolean {
  const q = '(min-width: 860px)';
  const book = useDuoBook(); // the open Duo gives the house one leaf: the tall plan fits it
  const [wide, setWide] = useState(() => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : true));
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide && !book;
}

const LIT_KEY = 'wj-dar-lit';

export function DarHouse() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const wide = useWide();
  const p = useSvgIds();
  const kind = wide ? 'wide' : 'tall';
  const { w: W, h: H } = PLAN[kind];
  // The rooms light up one by one the first time the house is shown in a visit.
  const [intro] = useState(() => {
    try { return !window.sessionStorage.getItem(LIT_KEY); } catch { return false; }
  });
  useEffect(() => {
    try { window.sessionStorage.setItem(LIT_KEY, '1'); } catch { /* private mode */ }
  }, []);

  return (
    <nav className={`wj-dar wj-dar--${kind}${intro ? ' wj-dar--intro' : ''}`} aria-label={ar ? 'غرف الدار' : 'Rooms of the house'} style={{ aspectRatio: `${W} / ${H}` }}>
      <svg width="0" height="0" className="wj-dar-defs" aria-hidden="true" focusable="false">
        <VisualDefs p={p} />
        <defs>
          <radialGradient id={`${p}-lamp`} cx="0.5" cy="0.42" r="0.7">
            <stop offset="0" stopColor="var(--fx-gold)" style={{ stopOpacity: 'var(--dar-lamp)' }} />
            <stop offset="1" stopColor="var(--fx-gold)" stopOpacity="0" />
          </radialGradient>
        </defs>
      </svg>
      {/* The walls and the outer garden path. */}
      <svg className="wj-dar-walls" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false" preserveAspectRatio="none">
        <rect x={4} y={4} width={W - 8} height={H - 8} rx={26} className="wj-dar-wall" />
        <rect x={4} y={4} width={W - 8} height={H - 8} rx={26} className="wj-dar-wall-edge" />
        <rect x={11} y={11} width={W - 22} height={H - 22} rx={20} fill="none" className="wj-dar-wall-gold" />
      </svg>
      <ul className="wj-dar-list">
        {DAR_ROOMS.map((r, i) => {
          const [x, y, w, h] = r[kind];
          const label = ar ? r.ar : r.en;
          const labelH = wide ? 44 : 40;
          const s = Math.max(0.6, Math.min((w - 20) / 140, (h - labelH - 10) / 92, 1.9));
          const cy = (h - labelH) / 2 + 4;
          return (
            <li
              key={r.to}
              className="wj-dar-cell"
              style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` }}
            >
              <Link to={r.to} className="wj-dar-room" data-testid={`tool-${r.to.slice(1)}`} style={{ ['--i' as string]: i }}>
                <svg className="wj-dar-art" viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
                  <rect width={w} height={h} rx={9} fill={`url(#${p}-floor)`} />
                  <rect width={w} height={h} rx={9} className="wj-dar-dim" />
                  <rect width={w} height={h} rx={9} fill={r.tint} className="wj-dar-tint" />
                  <rect width={w} height={h} rx={9} fill={`url(#${p}-lamp)`} />
                  <rect x={5} y={5} width={w - 10} height={h - 10} rx={6} fill="none" stroke="var(--gold)" strokeWidth={0.8} strokeDasharray="2 6" opacity={0.7} />
                  <g transform={`translate(${w / 2} ${cy}) scale(${s})`}><g className="wj-dar-scene"><r.Scene p={p} /></g></g>
                </svg>
                <span className="wj-dar-label">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
