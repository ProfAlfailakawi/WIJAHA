/**
 * جسر الغلاف الأصلي لتطبيق Apple (apple/ios/App/App/NativeShell.swift).
 *
 * الغلاف لا يقرّر ما يحقّ لأحد فتحه: يعرض فقط الوجهات التي تعلنها الصفحة هنا
 * للحساب الداخل، وحين تُختار يستدعي الدالة نفسها التي يستدعيها زرّها في الموقع.
 * في المتصفح لا أثر لشيء من هذا (لا يقرؤه أحد).
 */
export type NativeNavItem = {
  id: string;
  label: string;
  /** اسم رمز SF Symbols للتبويب الأصلي. */
  symbol: string;
  badge?: number;
  /** يظهر في شريط تبويبات iPhone (أربعة على الأكثر)، والباقي تحت «المزيد». */
  tab?: boolean;
  /** عنوان القسم في «المزيد» والشريط الجانبي. */
  group?: string;
};
export type NativeNavState = {
  items: NativeNavItem[];
  active?: string | null;
  /** المسار الحالي للصفحة، ليعرف الغلاف متى يتنحّى مكوّن أصلي لصفحة أعمق (مشروع، نتيجة). */
  path?: string;
  themePref?: "light" | "dark" | "auto" | null;
  search?: boolean;
};
export type NativeNavActions = {
  open: (id: string) => void;
  account?: () => void;
  search?: () => void;
  /** يفتح مسارًا داخليًّا في الويب (مشروع، أداة، تقرير)؛ لا يقبل إلا مسارًا يبدأ بشرطة واحدة. */
  go?: (path: string) => void;
  /** يفعل ما تفعله خانة البحث في الرئيسية: يحفظ المسودة ويفتح النتيجة المباشرة. */
  submitQuery?: (query: string) => void;
  /** تطبيق Apple (Siri/الاختصارات): يكتب النص في خانة الطلب في الرئيسية فقط، ولا يرسله؛ يضغط الشخص «إرسال» بنفسه. */
  prefillQuery?: (query: string) => void;
  /** يفتح نافذة الدخول نفسها. */
  signIn?: () => void;
};

export function publishNativeNav(state: NativeNavState | null, actions?: NativeNavActions) {
  if (typeof window === "undefined") return;
  const w = window as any;
  w.__nativeNav = state ?? { items: [] };
  if (actions) w.__nativeNavActions = actions;
  try {
    window.dispatchEvent(new Event("native-nav"));
  } catch {}
}

/** داخل تطبيق Apple: html[data-native-shell] = "tabs" | "stack" | "split". */
export function isInNativeShell() {
  return typeof document !== "undefined" && document.documentElement.hasAttribute("data-native-shell");
}
