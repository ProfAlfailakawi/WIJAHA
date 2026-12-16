import { duoLayout, type DuoGeometry } from './duo-geometry';

/*
 * علامات iPhone Duo على جذر الصفحة — تُقرأ في CSS فقط (src/duo-pattern.css).
 *
 *   data-device       «duo» على iPhone Duo وحده (القرائن عند markDevice). الهاتف العادي وiPad «other»،
 *                     فكل قاعدةٍ تحت `html[data-device="duo"]` لا تمسّ الهاتف العادي ولا iPad.
 *   data-shell        «app» داخل التطبيق الرسمي أو تطبيق الشاشة الرئيسية، وإلا «browser».
 *   data-widget-side  جهة عمود الساعة كما يبلغها iOS عبر safe-area: left / right / none (صفرٌ في Safari).
 *
 * Safari على الجهاز لا يعلن مفصلًا ولا وضعية، فالقرار بالاتجاه والمقاس وحدهما.
 */
const root = document.documentElement;

const isApp = (): boolean => {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) return true;
    if ((navigator as unknown as { standalone?: boolean }).standalone === true) return true;
    return window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
};

/* الكشف (كما في schedule-kw بعد لقطات الجهاز الحقيقي 2026-11-20): الخارجية نسبتها ≈1.484، فحدّ 1.48 يسقطها.
   على iPhone أو غلاف iOS تكفي قرينةٌ واحدة: شاشةٌ شبه مربّعة (الضلع القصير 400–720 والنسبة ≤ 1.62؛ كل iPhone
   ≥ 1.78)، أو الشيء نفسه بأبعاد screen.avail*، أو نافذةٌ ضلعها القصير بين 500 و720 (لا iPhone يبلغ 500).
   وكل iPad ضلعُ شاشته القصير ≥ 744، فلا يُقبل ما زاد على 720. */
const isAppleHandheld = (): boolean => {
  try {
    return /iPhone|iPod/.test(navigator.userAgent) || (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform?.() === 'ios';
  } catch {
    return false;
  }
};
const nearSquare = (a: number, b: number) => { const lo = Math.min(a, b), hi = Math.max(a, b); return lo >= 400 && lo <= 720 && hi / lo <= 1.62; };

const markDevice = () => {
  const shortScreen = Math.min(screen.width, screen.height);
  const viewportShort = Math.min(window.innerWidth, window.innerHeight);
  const duo = isAppleHandheld() && shortScreen <= 720 && (
    nearSquare(screen.width, screen.height) ||
    nearSquare(screen.availWidth, screen.availHeight) ||
    (viewportShort > 500 && viewportShort <= 720)
  );
  root.dataset.device = duo ? 'duo' : 'other';
  root.dataset.shell = isApp() ? 'app' : 'browser';
};

const probe = document.createElement('div');
probe.setAttribute('aria-hidden', 'true');
probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)';

const markLayout = () => {
  const geometry = (window as unknown as { __DUO_NATIVE_GEOMETRY__?: DuoGeometry }).__DUO_NATIVE_GEOMETRY__;
  const fallbackBook = !root.hasAttribute('data-native-shell')
    && window.matchMedia('screen and (orientation: landscape) and (min-width: 800px) and (min-height: 521px)').matches;
  root.dataset.duoLayout = duoLayout(geometry, fallbackBook, root.hasAttribute('data-duo-stand'));
};

const markWidgetSide = () => {
  const cs = getComputedStyle(probe), l = parseFloat(cs.paddingLeft) || 0, r = parseFloat(cs.paddingRight) || 0;
  let side = l > 20 && l > r ? 'left' : r > 20 ? 'right' : 'none';
  // UIKit reports the actual occlusion even when the web view's safe-area
  // insets are zero. The native rail already moves the web view clear of it.
  const geometry = (window as unknown as {
    __DUO_NATIVE_GEOMETRY__?: { width: number; height: number; occlusions: Array<{ x: number; y: number; width: number; height: number }> }
  }).__DUO_NATIVE_GEOMETRY__;
  if (geometry) {
    side = 'none';
    const column = geometry.occlusions.find(r => r.width > 0 && r.width < geometry.width / 2
      && r.height > 0 && r.height < geometry.height / 2 && r.y < geometry.height / 4);
    if (column) side = column.x + column.width >= geometry.width - 1 ? 'right' : column.x <= 1 ? 'left' : side;
  }
  // Outer portrait screen on older systems can report zero safe insets.
  if (!geometry && side === 'none' && root.dataset.shell === 'app' && root.dataset.device === 'duo'
    && !root.hasAttribute('data-native-shell')
    && root.dataset.duoRail !== '1' && window.matchMedia('screen and (orientation: portrait) and (max-width: 560px)').matches) side = 'right';
  /* الداخلية عرضاً داخل التطبيق: قد يبلغ iOS حدوداً صفرية والساعة قائمةٌ في الركن الأعلى الأيمن، فكانت هوية «وجاهة»
     تحتها. نحجز الركن دائماً (المرجع ProfAlfailakawi/schedule-kw#654). */
  if (!geometry && side === 'none' && root.dataset.shell === 'app' && root.dataset.device === 'duo'
    && !root.hasAttribute('data-native-shell')
    && window.matchMedia('screen and (orientation: landscape) and (min-width: 860px) and (max-width: 1000px) and (min-height: 500px) and (max-height: 760px)').matches) side = 'right';
  root.dataset.widgetSide = side;
};

export function installDuoMarkers(): void {
  markDevice();
  root.appendChild(probe);
  markWidgetSide();
  markLayout();
  root.addEventListener('duonativegeometrychange', markWidgetSide);
  root.addEventListener('duonativegeometrychange', markLayout);
  new MutationObserver(() => { markWidgetSide(); markLayout(); }).observe(root, {
    attributes: true, attributeFilter: ['data-duo-rail', 'data-native-shell', 'data-duo-stand'],
  });
  /* حشوة المسبار هي حدود النظام نفسها: تُراقَب مباشرة، لأن resize قد يسبق تحديث الحدود. */
  /* المسبار 0×0 والحدود حشوته، فيُراقَب صندوقه الخارجي (border-box)، مع قراءاتٍ مؤجَّلة: iOS يبلغ الحدود بعد أول رسم. */
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(markWidgetSide).observe(probe, { box: 'border-box' });
  for (const ms of [120, 600, 1500, 3000]) window.setTimeout(markWidgetSide, ms);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) markWidgetSide(); });
  window.addEventListener('resize', () => { markDevice(); markLayout(); requestAnimationFrame(markWidgetSide); window.setTimeout(markWidgetSide, 400); });
  window.addEventListener('orientationchange', () => window.setTimeout(() => { markDevice(); markWidgetSide(); }, 400));
}
