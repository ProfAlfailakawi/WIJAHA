import React, { useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Camera, Check, Hourglass, ScanFace, X,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Sheet } from '../../components/ui/Sheet';
import { PostureViewer, type PostureHandle } from '../../components/three/PostureViewer';
import { MirrorStance } from '../../components/stage/MirrorStance';
import { downloadBlob } from '../../components/visuals/export.ts';
import { tr } from '../../components/visuals/svg-kit.tsx';
import { useI18n } from '../../lib/i18n';
import { POSE_INFO } from '../../shared/tools/poses.ts';
import '../../design/stage.css';
import { btn, btnPrimary, card, Page, ToolHero } from './ui';

export function PosturePage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [id, setId] = useState(POSE_INFO[0].id);
  const [unsupported, setUnsupported] = useState(false);
  const [mirror, setMirror] = useState(false);
  const ref = useRef<PostureHandle>(null);
  const idx = POSE_INFO.findIndex((p) => p.id === id);
  const info = POSE_INFO[idx];
  const go = (d: number) => setId(POSE_INFO[(idx + d + POSE_INFO.length) % POSE_INFO.length].id);
  const num = (n: number) => n.toLocaleString(ar ? 'ar-KW-u-nu-arab' : 'en-US');

  return (
    <AppShell>
      <Page>
        <ToolHero title={ar ? 'شاهد الوضعية الصحيحة بثلاثة أبعاد' : 'See the right posture in 3D'} />
        <div className="wj-tool-grid">
          <section className={`${card} space-y-3`} aria-label={ar ? 'المجسم' : 'Figure'}>
            <PostureViewer ref={ref} pose={id} ar={ar} ariaLabel={ar ? 'مجسم ثلاثي الأبعاد لوضعية الجسد' : '3D figure showing the body posture'} onUnsupported={() => setUnsupported(true)} />
            <div className="flex flex-wrap gap-2 justify-between">
              <div className="flex gap-2">
                <button type="button" className={btn} onClick={() => go(-1)} aria-label={ar ? 'الوضعية السابقة' : 'Previous pose'} data-testid="pose-prev">
                  {ar ? <ArrowRight className="w-5 h-5" aria-hidden="true" /> : <ArrowLeft className="w-5 h-5" aria-hidden="true" />}
                </button>
                <button type="button" className={btn} onClick={() => go(1)} aria-label={ar ? 'الوضعية التالية' : 'Next pose'} data-testid="pose-next">
                  {ar ? <ArrowLeft className="w-5 h-5" aria-hidden="true" /> : <ArrowRight className="w-5 h-5" aria-hidden="true" />}
                </button>
              </div>
              <button type="button" className={btn} disabled={unsupported} onClick={() => void ref.current?.snapshot().then((b) => downloadBlob(b, `wijaha-${id}.png`))} data-testid="pose-png">
                <Camera className="w-5 h-5" aria-hidden="true" />
                {ar ? 'حفظ لقطة PNG' : 'Save PNG snapshot'}
              </button>
            </div>
          </section>

          <aside className="space-y-4">
            <div className={`${card} space-y-2`} aria-live="polite" data-testid="pose-info">
              <p className={`inline-flex items-center gap-2 text-sm font-bold ${info.verdict === 'do' ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}>
                {info.verdict === 'do' ? <Check className="w-5 h-5" aria-hidden="true" /> : <X className="w-5 h-5" aria-hidden="true" />}
                {info.verdict === 'do' ? (ar ? 'الصحيح' : 'Recommended') : ar ? 'يُتجنَّب' : 'Avoid'}
              </p>
              <h2 className="text-2xl font-bold text-[var(--ink)]">{tr(locale, info.ar, info.en)}</h2>
              <p className="text-[var(--ink)] leading-relaxed">{ar ? info.tipAr : info.tipEn}</p>
            </div>
            <button type="button" className={`${btnPrimary} w-full`} onClick={() => setMirror(true)} data-testid="mirror-open">
              <ScanFace className="w-5 h-5" aria-hidden="true" />
              {ar ? 'مرآة الوقفة: قف داخل الظل الذهبي' : 'Stance mirror: stand in the gold outline'}
            </button>
            <ul className="wj-pose-list" aria-label={ar ? 'الوضعيات' : 'Poses'}>
              {POSE_INFO.map((p, i) => (
                <li key={p.id}>
                  <button type="button" className="wj-pose" onClick={() => setId(p.id)} aria-pressed={p.id === id} data-testid={`pose-${p.id}`}>
                    <span className="wj-pose-no" aria-hidden="true">{num(i + 1)}</span>
                    <span>{tr(locale, p.ar, p.en)}</span>
                    <span className="wj-pose-verdict" data-v={p.verdict}>
                      {p.verdict === 'do' ? <Check className="w-4 h-4" aria-hidden="true" /> : <X className="w-4 h-4" aria-hidden="true" />}
                      {p.verdict === 'do' ? (ar ? 'صحيح' : 'Right') : ar ? 'تجنّب' : 'Avoid'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p>
              <span className="wj-seal-chip" data-testid="pose-seal">
                <Hourglass className="w-4 h-4" aria-hidden="true" />
                {ar ? 'مبسّط للتوضيح · بانتظار اعتماد الخبير' : 'Simplified · awaiting expert sign-off'}
              </span>
            </p>
          </aside>
        </div>
        <Sheet open={mirror} onClose={() => setMirror(false)} title={ar ? 'مرآة الوقفة' : 'Stance mirror'} id="mirror-sheet">
          <MirrorStance ar={ar} active={mirror} />
        </Sheet>
      </Page>
    </AppShell>
  );
}
