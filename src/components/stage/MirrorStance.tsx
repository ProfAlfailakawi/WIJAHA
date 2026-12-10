import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CameraOff, Check, ImagePlus, Lock, RotateCcw, Video } from 'lucide-react';
import { FilePick } from '../ui/Pickers';
import '../../design/stage.css';

/*
 * «مرآة الوقفة»: a translucent gold silhouette of the reception stance over the camera. You stand inside it,
 * adjust it to your height with the slider, and confirm; the silhouette then fills with gold and a seal appears.
 * Everything stays on the device: the camera is asked for only after a tap, nothing is recorded, uploaded or analysed.
 * The match is confirmed by the person (honest: no body tracking is claimed). No sound at all.
 */

const OUTLINE = [
  'M138 94 L162 94 L164 106 C186 110 206 116 216 130 L232 226 Q236 240 224 242 L212 238 L202 158 L192 238',
  'L186 372 L198 386 L162 386 L156 270 Q150 262 144 270 L138 386 L102 386 L114 372 L108 238 L98 158 L88 238',
  'L76 242 Q64 240 68 226 L84 130 C94 116 114 110 136 106 Z',
].join(' ');

type Mode = 'idle' | 'live' | 'denied' | 'photo';

export function MirrorStance({ ar, active = true }: { ar: boolean; active?: boolean }) {
  const [mode, setMode] = useState<Mode>('idle');
  const [matched, setMatched] = useState(false);
  const [scale, setScale] = useState(100);
  const [photo, setPhoto] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [note, setNote] = useState('');
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  // The sheet stays mounted while closed: release the camera the moment it is hidden, and on unmount.
  useEffect(() => {
    if (!active) {
      stopCamera();
      setMode((m) => (m === 'live' ? 'idle' : m));
      setMatched(false);
    }
    return undefined;
  }, [active, stopCamera]);
  const camToken = useRef(0);
  const aliveRef = useRef(true);
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; camToken.current++; stopCamera(); }; }, [stopCamera]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const startCamera = async () => {
    setNote('');
    setMatched(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMode('denied');
      return;
    }
    stopCamera();
    const token = ++camToken.current;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      // The sheet was closed, the page left, or a newer request started while the prompt was open: never keep this stream.
      if (!aliveRef.current || token !== camToken.current || !activeRef.current) { s.getTracks().forEach((t) => t.stop()); return; }
      stream.current = s;
      setMode('live');
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
      });
    } catch {
      setMode('denied');
    }
  };

  const onPhoto = (f: File | undefined) => {
    setFileName(f?.name ?? '');
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) {
      setNote(ar ? 'اختر صورة JPG أو PNG أو WebP.' : 'Choose a JPG, PNG or WebP image.');
      return;
    }
    setNote('');
    stopCamera();
    setMatched(false);
    setPhoto(URL.createObjectURL(f));
    setMode('photo');
  };

  const backdropOn = mode === 'live' || mode === 'photo';
  const tx = `translate(150 386) scale(${scale / 100}) translate(-150 -386)`;

  return (
    <div className="space-y-4" data-testid="mirror">
      <div className="wj-stage wj-mirror" data-matched={matched ? 'true' : 'false'} data-ready="true" role="group" aria-label={ar ? 'مرآة الوقفة: ظلّ ذهبي للوقفة الصحيحة' : 'Stance mirror: a gold silhouette of the correct stance'}>
        {mode === 'live' && <video ref={video} playsInline muted autoPlay aria-hidden="true" />}
        {mode === 'photo' && photo && <img className="wj-mirror-photo" src={photo} alt="" />}
        {!backdropOn && (
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
            {Array.from({ length: 9 }, (_, i) => <line key={`v${i}`} x1={i * 37.5} y1="0" x2={i * 37.5} y2="400" stroke="var(--line)" strokeWidth="1" />)}
            {Array.from({ length: 12 }, (_, i) => <line key={`h${i}`} x1="0" y1={i * 36.4} x2="300" y2={i * 36.4} stroke="var(--line)" strokeWidth="1" />)}
            <line x1="150" y1="20" x2="150" y2="386" stroke="var(--gold)" strokeWidth="1.4" strokeDasharray="3 6" />
            <line x1="60" y1="124" x2="240" y2="124" stroke="var(--gold)" strokeWidth="1.4" strokeDasharray="3 6" />
            <ellipse cx="150" cy="392" rx="110" ry="9" fill="none" stroke="var(--gold)" strokeWidth="1.6" />
          </svg>
        )}
        <svg className="wj-mirror-sil" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
          <g transform={tx} className="body-group">
            <circle className="body" cx="150" cy="62" r="28" />
            <path className="body" d={OUTLINE} strokeLinejoin="round" />
          </g>
        </svg>
        {matched && (
          <div className="wj-mirror-seal" data-testid="mirror-seal" role="img" aria-label={ar ? 'ختم المطابقة' : 'Match seal'}>
            <Check className="w-8 h-8" aria-hidden="true" strokeWidth={2.2} />
          </div>
        )}
        <div className="wj-stage-veil" aria-hidden="true" />
      </div>

      <p role="status" className="sr-only">{matched ? (ar ? 'تمت المطابقة' : 'Matched') : ''}</p>

      {backdropOn || mode === 'denied' ? (
        <div className="space-y-3">
          <label className="block text-sm font-bold text-[var(--ink)]">
            {ar ? 'اضبط الظل على طولك' : 'Fit the outline to your height'}
            <input type="range" min={70} max={125} value={scale} onChange={(e) => setScale(Number(e.target.value))} className="wj-mirror-range mt-1" data-testid="mirror-fit" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={matched ? 'wj-btn-ghost-lite' : 'wj-mirror-primary'} onClick={() => setMatched((m) => !m)} data-testid="mirror-match" aria-pressed={matched}>
              {matched ? <RotateCcw className="w-5 h-5" aria-hidden="true" /> : <Check className="w-5 h-5" aria-hidden="true" />}
              {matched ? (ar ? 'أعد المحاولة' : 'Try again') : ar ? 'طابقتُ' : 'I match'}
            </button>
            {mode === 'live' && (
              <button type="button" className="wj-mirror-ghost" onClick={() => { stopCamera(); setMode('idle'); setMatched(false); }}>
                <CameraOff className="w-5 h-5" aria-hidden="true" />
                {ar ? 'أوقف الكاميرا' : 'Stop camera'}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {mode === 'denied' && (
        <p role="alert" className="text-sm text-[var(--ink-2)]" data-testid="mirror-denied">
          {ar ? 'الكاميرا غير متاحة. استعن بالدليل المرسوم أعلاه، أو ارفع صورة لك واقفاً.' : 'The camera is unavailable. Use the drawn guide above, or upload a photo of yourself standing.'}
        </p>
      )}
      {note && <p role="alert" className="text-sm font-bold text-[var(--danger)]">{note}</p>}

      {(mode === 'idle' || mode === 'denied' || mode === 'photo') && (
        <div className="flex flex-wrap items-center gap-3">
          {mode !== 'denied' && (
            <button type="button" className="wj-mirror-primary" onClick={() => void startCamera()} data-testid="mirror-start">
              <Video className="w-5 h-5" aria-hidden="true" />
              {ar ? 'شغّل الكاميرا' : 'Start camera'}
            </button>
          )}
          <FilePick accept="image/jpeg,image/png,image/webp" label={ar ? 'أو ارفع صورة' : 'Or upload a photo'} emptyText="" fileName={fileName}
            icon={<ImagePlus className="w-5 h-5" aria-hidden="true" />} onFile={onPhoto} testId="mirror-file" />
        </div>
      )}

      <p className="flex items-start gap-2 text-sm text-[var(--ink-3)]">
        <Lock className="w-4 h-4 mt-1 flex-none" aria-hidden="true" />
        <span>{ar ? 'لا تُسجَّل الصورة ولا تغادر جهازك، والمطابقة بتأكيدك أنت.' : 'Nothing is recorded or sent; you confirm the match yourself.'}</span>
      </p>
      
    </div>
  );
}
