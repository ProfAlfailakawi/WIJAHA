/**
 * جسر بيانات الصفحة إلى الشاشات الأصلية (apple/ios/App/App/Screens).
 *
 * الصفحة هي التي تحمل الجلسة (كوكي HttpOnly) ورمز Firebase في الذاكرة فقط، فلا يملك التطبيق الأصلي
 * رمزًا ولا يقرؤه: يقرأ لقطة صغيرة للقراءة (`window.__nativeData` + الحدث `native-data`)، وأي طلب
 * أصلي إلى الخادم يُنفَّذ كـ fetch داخل الصفحة نفسها، فتصله الترويسات التي تضيفها الصفحة (`window.__nativeAuth`)
 * دون أن تخرج قيمتها إلى Swift. في المتصفح لا يقرأ شيئًا من هذا أحد.
 */
export type NativeProjectLink = { id: string; title: string };
export type NativeData = {
  v: 1;
  /** معرّف الحساب (مفتاح الكاش الأصلي فقط)؛ null = زائر. */
  account: string | null;
  authenticated: boolean;
  locale: 'ar' | 'en';
  recentProjects: NativeProjectLink[];
};

export function buildNativeData(input: {
  actorUid?: string | null;
  authenticated: boolean;
  locale: string;
  recentProjects?: Array<{ id: string; title: string }> | null;
}): NativeData {
  const authed = input.authenticated && !!input.actorUid;
  return {
    v: 1,
    account: authed ? String(input.actorUid) : null,
    authenticated: authed,
    locale: input.locale === 'en' ? 'en' : 'ar',
    recentProjects: authed
      ? (input.recentProjects ?? []).slice(0, 5).map((p) => ({ id: String(p.id), title: String(p.title || '').slice(0, 200) }))
      : [],
  };
}

/** مسار داخلي آمن فقط: يبدأ بشرطة واحدة، بلا بروتوكول ولا شرطتين. */
export function isSafeNativePath(path: unknown): path is string {
  return typeof path === 'string' && path.length < 600 && /^\/(?!\/)/.test(path) && !/[\u0000-\u001f\\]/.test(path);
}

/** Event the home page listens to when the Apple app writes a draft into its request box (Siri / Shortcuts). */
export const NATIVE_DRAFT_EVENT = 'wijaha-native-draft';

/**
 * The draft the Apple app may put in the home request box: trimmed, at most 2000 characters (the box's own limit).
 * Empty means «just open the box». Anything else (not a string, too long) is refused. It is never submitted.
 */
export function nativeDraftPrefill(raw: unknown): string | null {
  if (raw !== undefined && raw !== null && typeof raw !== 'string') return null;
  const q = String(raw ?? '').trim();
  return q.length > 2000 ? null : q;
}

export function publishNativeData(data: NativeData) {
  if (typeof window === 'undefined') return;
  (window as any).__nativeData = data;
  try {
    window.dispatchEvent(new Event('native-data'));
  } catch {
    /* */
  }
}

/** الخروج: لا يبقى شيء من صاحب الحساب في الصفحة ولا عند الغلاف. */
export function clearNativeData() {
  publishNativeData(buildNativeData({ authenticated: false, locale: 'ar' }));
}

/**
 * ترويسات الصفحة لطلب أصلي. تُستدعى داخل الصفحة وتُطبَّق على fetch هناك؛ لا تُرجَع إلى Swift.
 * (رمز Firebase في الذاكرة، إن وُجد.)
 */
export function registerNativeAuth(getHeaders: () => Record<string, string>) {
  if (typeof window === 'undefined') return;
  (window as any).__nativeAuth = { headers: () => ({ ...getHeaders() }) };
}
