---
name: WIJAHA (وجاهة)
description: "«الديوان الرسمي»: ورق عاجي، حبر كحلي، وذهب للخطوط الرفيعة والأختام فقط. React 19 + Tailwind v4 (@theme في src/index.css)، الليل بصنف .dark على html."
colors: { bg: "#F5F0E6", surface: "#FFFDF8", surface-2: "#EFE8DA", line: "#DED4C1", ink: "#0F1B33", ink-2: "#39445C", ink-3: "#5A6377",
  gold: "#A8834A", gold-soft: "#D9C7A3", gold-ink: "#6E5126", success: "#2B6548", warning: "#7A4E00", danger: "#962A2A",
  primary: "var(--ink)", primary-fg: "var(--bg)", gold-tint: "color-mix(in srgb, var(--gold) 12%, var(--surface))" }
colors-dark: { bg: "#0B1324", surface: "#111C33", surface-2: "#172442", line: "#26345A", ink: "#F2ECE0", ink-2: "#C8C1B3", ink-3: "#A0A7B6",
  gold: "#C9A66B", gold-soft: "#4A4330", gold-ink: "#DCC08C", success: "#6BBF95", warning: "#E3AE57", danger: "#E57B7B",
  gold-tint: "color-mix(in srgb, var(--gold) 16%, var(--surface))" }
# --fx-* ثابتة في الوضعين، للرسوم وcanvas وthree.js (src/config/palette.ts)
colors-fixed: { fx-navy: "#0F1B33", fx-navy-2: "#22345F", fx-gold: "#E2C07A", fx-gold-deep: "#A8834A", fx-ivory: "#FFFDF8", fx-cream: "#F6E7C1",
  fx-sand: "#E9DFCA", fx-taupe: "#C9B383", fx-slate: "#7B8497", fx-green: "#2B6548", fx-red: "#8F2F2A", fx-wood: "#7A4D26" }
typography:
  body: { family: '"IBM Plex Sans Arabic", system-ui, -apple-system, sans-serif', size: 17px, weight: 400, line-height: 1.75 }
  page-title: { family: '"Amiri", "IBM Plex Sans Arabic", serif', size: "25px (32px من 1024px)", weight: 700, line-height: 1.3 }
  page-title-en: { family: '"Cormorant Garamond", Georgia, serif', weight: 700 }
  heading: { family: '"IBM Plex Sans Arabic", system-ui, sans-serif', weight: 700 }
  scale: { xs: 13px, sm: 15px, base: 17px, lg: 19px, xl: 19px, 2xl: 25px, 3xl: 32px, 4xl: 32px, 5xl: 51px, 6xl: 51px, 7xl: 51px }
  weights: { normal: 400, medium: 400, semibold: 700, bold: 700 }
# lg: ‎:root (16px) يغلب @theme (8px) — انظر ١١
rounded: { sm: 8px, md: 8px, lg: 16px, xl: 16px, 2xl: 16px, 3xl: 28px, card: 16px, hero: 28px, pill: 999px }
spacing: { unit: 4px, page-inline: "16px ثم 24px من 640px", shell-max: "72rem (max-w-6xl)", header-height: 64px,
  tabbar-reserve: "66px + env(safe-area-inset-bottom)", touch-min: 44px }
motion: { hover: ".15s ease", progress: ".25s ease", query-transition: "320ms cubic-bezier(.2,.8,.2,1)", tile-draw: "900ms cubic-bezier(.4,0,.2,1)",
  seal-stamp: "420ms cubic-bezier(.3,1.4,.5,1)", flip: ".5s ease", reduced-motion: "0.01ms" }
---

# DESIGN.md — وجاهة (WIJAHA)

> نظام التصميم البصري للتطبيق، مكتوباً ليقرأه إنسانٌ ووكيلٌ ذكيّ معاً.
> **كل قيمةٍ هنا مقيسةٌ من الشيفرة نفسها** (`src/index.css` و`src/config/palette.ts`
> و`src/styles/*.css`)، لا مقترحةً ولا مؤلَّفة. إن اختلف هذا الملف عن الشيفرة
> فالشيفرة هي الحق، ويُصحَّح هذا الملف — لا العكس.
>
> الصيغة على مواصفة `DESIGN.md` (Google Stitch).

## ١) الجوّ البصري والفلسفة

«الديوان الرسمي»: مرجعه بطاقات الدعوة المحفورة وقرطاسية المراسم وترويسات
الوزارات (`src/index.css:7-12`). ورقٌ عاجيّ، حبرٌ كحليّ، وذهبٌ **للخطوط الرفيعة
والأختام فقط** — لا مساحاتٍ ذهبية. React 19 + Tailwind v4، عربيّ RTL مع نسخة إنجليزية.

- **الذهب خطٌّ لا سطح.** حدّ تمرير، قاعدة تحت العنوان (44×2px)، ختم، حلقة تركيز.
- **الكحليّ هو الفعل.** `--primary` = `--ink`؛ الزرّ الأساسي كحليّ نهاراً وعاجيّ ليلاً.
- **خطّ احتفاليّ لعنوان الصفحة وحده** (Amiri)، وكل ما يُقرأ IBM Plex Sans Arabic.
- **وزنان فقط، ظلٌّ واحد، سلّم زوايا واحد** — مفروضة في `@theme` لا متروكة للذوق.
- **الرسوم ثابتة الألوان** (`--fx-*`) في الوضعين؛ الواجهة وحدها تتبع المظهر.

## ٢) لوحة الألوان وأدوارها

القيم HEX في `:root` و`.dark` من `src/index.css`؛ ما عداها `var(...)` أو
`color-mix(...)`. الاستعمال في المكوّنات: `bg-[var(--surface)]`, `text-[var(--ink-2)]`.
الاختبار `src/shared/palette.test.ts` يحرس تطابق `--fx-*` مع `palette.ts`، ولون
`theme-color` مع `--bg`، ونِسب التباين لأزواج النص/الخلفية.

### النهار (`:root` — `src/index.css:43-72`)

| الرمز | القيمة | الدور |
|---|---|---|
| `--bg` | `#F5F0E6` | أرضية الصفحة (ورق عاجي) و`theme-color` |
| `--surface` | `#FFFDF8` | البطاقات والحقول والقوائم |
| `--surface-2` | `#EFE8DA` | تمرير، مسار التبويبات، هيكل التحميل |
| `--line` | `#DED4C1` | الحدّ 1px لكل سطح |
| `--ink` | `#0F1B33` | النص الأساسي والعناوين |
| `--ink-2` | `#39445C` | النص الثانوي |
| `--ink-3` | `#5A6377` | البيانات الوصفية والتلميحات |
| `--gold` | `#A8834A` | خطوط، حدّ التمرير، حلقة التركيز، شريط التقدّم |
| `--gold-soft` | `#D9C7A3` | القاعدة الداخلية (`--paper-edge`) والتحديد |
| `--gold-ink` | `#6E5126` | نصّ ذهبيّ مقروء: eyebrow، الروابط النصية، الأيقونات |
| `--gold-tint` | `color-mix(in srgb, var(--gold) 12%, var(--surface))` | خلفية الأيقونة والشارة |
| `--success` | `#2B6548` | نجاح / «رسمي» |
| `--warning` | `#7A4E00` | تحذير |
| `--danger` | `#962A2A` | خطأ وتنبيه |
| `--primary` / `--primary-fg` | `var(--ink)` / `var(--bg)` | الفعل الرئيسي ونصّه |

### الليل (`.dark` — `src/index.css:74-90`)

| الرمز | القيمة | الدور |
|---|---|---|
| `--bg` | `#0B1324` | أرضية كحلية و`theme-color` |
| `--surface` | `#111C33` | البطاقات والحقول |
| `--surface-2` | `#172442` | تمرير ومسارات |
| `--line` | `#26345A` | الحدّ |
| `--ink` | `#F2ECE0` | النص الأساسي (فيصير الزرّ الأساسي عاجياً) |
| `--ink-2` | `#C8C1B3` | الثانوي |
| `--ink-3` | `#A0A7B6` | الوصفي |
| `--gold` | `#C9A66B` | الخطوط والتركيز |
| `--gold-soft` | `#4A4330` | القاعدة الداخلية |
| `--gold-ink` | `#DCC08C` | نصّ ذهبيّ مقروء |
| `--gold-tint` | `color-mix(in srgb, var(--gold) 16%, var(--surface))` | خلفية الأيقونة |
| `--success` / `--warning` / `--danger` | `#6BBF95` / `#E3AE57` / `#E57B7B` | الحالات |

**اللوحة الثابتة `--fx-*`** (اثنا عشر لوناً في الواجهة الأمامية، القيم في الترويسة أعلاه):
للرسوم ومخطّطات الجلوس والأعلام ومشاهد three.js والشهادة. لا تُستعمل لنصّ الواجهة.
**لا يوجد رمز «معلومة» ولا «محايد»**؛ المحايد يُؤدّى بـ`--ink-2` على `--surface`.

**ألوان يفرضها المزوّد `--idp-google-*`** (ثابتة في الوضعين، `src/index.css`): `--idp-google-red #EA4335` ·
`--idp-google-blue #4285F4` · `--idp-google-yellow #FBBC05` · `--idp-google-green #34A853`. لحرف «G» في علامة قوقل
داخل أزرار «حسابٌ واحد» وحدها (`src/components/auth/LinkedSignIn.tsx`)، لأن إرشادات قوقل تمنع تلوينه بغيرها.
علامة أبل تأخذ `currentColor`. الأزرار نفسها ثانوية من نظام وجاهة (سطح + حدّ)، لا ألوان مزوّد.

## ٣) قواعد الطباعة

| الاستعمال | العائلة | الصنف | الوزن |
|---|---|---|---|
| عنوان الصفحة `h1` والشعار | `"Amiri", "IBM Plex Sans Arabic", serif` | `.wj-display`, `.wj-title`, `.wj-page-head h1` | 700 |
| `h1` بالإنجليزية | `"Cormorant Garamond", Georgia, serif` | نفسها | 700 |
| `h2`–`h4` والمتن والواجهة | `"IBM Plex Sans Arabic", system-ui, sans-serif` | افتراضي | 400 / 700 |

- **السلّم (px، واحد للّغتين):** نص 13 · 15 · 17 · 19، عناوين 25 · 32 · 51
  (`src/index.css:15-26`). `text-xl`=19، `text-4xl`=32، `text-6xl`/`7xl`=51 عمداً.
- **وزنان فقط:** كل أصناف Tailwind دون `semibold` → 400، ومن `semibold` فأعلى → 700
  (`src/index.css:28-29`). `font-medium` يساوي 400.
- الجذر 17px؛ ارتفاع السطر 1.75 للعربية و1.6 للإنجليزية (`src/index.css:106-107`).
- عنوان الصفحة 25px، و32px من 1024px، وتحته قاعدة ذهبية 44×2px (`src/index.css:705-709`).
- `.wj-eyebrow`: 13px / 700 / `letter-spacing: .04em` / `--gold-ink`.
- الأرقام `tabular-nums lining-nums` على `body`؛ `--font-mono` هو IBM Plex نفسه.
- الأيقونات Lucide بخطّ 1.5 ومقاس 20 أو 24px (`src/index.css:650-651`).

## ٤) تنسيق المكوّنات

**الأزرار** (`src/components/ui/Primitives.tsx:45-83`) — ثلاثة أنماط فقط، `rounded-xl` (16px)،
`font-bold`، `min-h-[44px]` (`lg`: 48px)، `transition-colors duration-150`:
أساسي `bg-[var(--primary)] text-[var(--primary-fg)]` و`hover:opacity-90` · ثانوي
`--surface` + حدّ `--line` و`hover:bg-[var(--surface-2)]` · نصّي `--gold-ink` بخطّ تحتيّ
عند التمرير (`.wj-btn-text`). الخطر: نصّ وحدّ `--danger` على `--surface`.

**البطاقة** (`.wijaha-card`, `.wj-item`, `.wj-toolcard`, `.wj-tile`, `.wj-plancard`):
`--surface`، حدّ 1px `--line`، زاوية 16px؛ التمرير يغيّر الحدّ إلى `--gold` بلا حركة.
**بطاقة الدعوة** (`.wijaha-elevated`, `.wj-invitation`, `.wj-passport`) تضيف
`box-shadow: var(--paper-edge), var(--shadow-card)`.

**الحقول:** بحث الرئيسية `.wj-home-search` (16px، حدّ رفيع بلا ظلّ في الراحة؛ الظلّ الوحيد وحلقة ذهبية ناعمة عند الكتابة؛ زرّ الإرسال دائرة 44px كحلية، ورمادية هادئة حتى يوجد نصّ؛ شرائح الاقتراح 36px بصرياً و44px لمساً)، بحث الترويسة `.wj-mini-search` (8px)؛
التركيز يحوّل الحدّ إلى `--gold`. مربّع الاختيار 22px بزاوية 8px ويمتلئ `--primary`.
حلقة التركيز العامة `2px solid var(--gold)` بإزاحة 2–3px.

**الشرائح والشارات:** `.wj-chip` (999px، 44px، 15px)، `.wj-badge` (999px، 13px/700)،
`.wj-tag` (28px على `--surface-2`)، `.wj-chip-toggle` المختار يمتلئ `--primary`.
**التبويب الداخلي** `.wj-tablist`: مسار `--surface-2` وحبّة `--surface` للمختار.

**الترويسة والتنقّل** (`src/components/layout/AppShell.tsx`):
- `header.wj-header` (سطر 344): لاصقة، `h-16`، `z-30`، زجاج
  `color-mix(in srgb, var(--bg) 88%, transparent)` + `backdrop-filter: saturate(1.2) blur(10px)`.
  فيها الشعار، بحث مصغّر، `nav.wj-desk-nav` (من 768px؛ الحالي بخطّ ذهبيّ سفليّ 2px)، منتقي المظهر، اللغة، الحساب.
- `nav.wj-tabbar` (`src/components/layout/GlassTabBar.tsx`): شريط سفليّ للهاتف دون 768px بخمس وجهات،
  مبنيّ على `TabBar` من مكتبة `glisse` (النسخة 1.0.2 مثبّتة بالضبط). ألوانه من
  `--lg-fill: var(--gold-ink)` و`--lg-foreground: var(--ink)`، وعرض الخانة
  `min(72px, calc((100vw - 32px) / 5))`، والتسمية 12px/700. يُحجز له 76px أسفل الصفحة.
  زجاجه شبه معتم (`--surface` 98%) وخلفه تلاشٍ إلى `--bg`، فلا يُقرأ نصّ الصفحة من خلاله.
  في العربية يُمرَّر `dir="ltr"` مع عكس ترتيب العناصر لأن عدسة المكتبة تُحسب من اليسار.
- `.wj-duo-dock` / `nav.wj-duo-bar` (سطر 424): كبسولة iPhone Duo فقط (`src/styles/duo.css`)،
  `--duo-glass` = `color-mix(in srgb, var(--surface) 88%, transparent)` + `blur(18px) saturate(1.5)`؛
  حركة المؤشّر في `src/styles/dock-motion.css`.
- `.wj-result-actions`: شريط أفعال النتيجة، `--surface` 94% + `blur(16px)`؛ كبسولة عائمة من 768px.
- `.wj-sectiontabs`: تبويبات أقسام لاصقة، `--bg` 90% + `blur(12px)`.
- داخل تطبيق Apple يُخفى `.wj-tabbar` و`.wj-duo-bar` (`src/design/signature.css`).

**منتقي المظهر** (`src/components/layout/ThemeMenu.tsx`): زرّ `.wj-icon-btn` يفتح
`.wj-theme-menu` (`role="menu"`) بثلاثة خيارات بهذا الترتيب: **تلقائي** (`system`، الافتراضي) /
**نهاري** / **ليلي**. يُحفظ في `localStorage['wijaha_theme']`، ويُطبَّق قبل أول رسم في `index.html:17-22`.

**الورقة** (`src/components/ui/Sheet.tsx`): سفلية على الهاتف بزاوية 28px، وجانبية
`min(560px, 92vw)` من 768px؛ الستارة `--fx-navy` 45%. **الحالات** `.wj-state`: أيقونة في ختم + عنوان + زر.

**اكتشف وجاهة** (`src/components/home/ExploreButton.tsx`, `src/pages/ExplorePage.tsx`): زرّ شبكة هادئ بجوار الشعار يفتح صفحة مستقلة تضم المشاريع والأدوات والتدريب، أمثلة البحث، نصيحة اليوم، المجلس الحي، والأبواب المرئية. تبقى الرئيسية مركّزة على البحث، ولا تُعاد هذه العناصر إليها. في التطبيق يظهر زرّ الشبكة نفسه في رأس الصفحات الداخلية للعودة إلى صفحة الاكتشاف.

## ٥) مبادئ التخطيط

- **عرض القشرة:** `max-w-6xl` (72rem) ثم `mx-auto`؛ الحواف `px-4` ثم `sm:px-6`.
- **سلّم الزوايا:** 8px للحقول والعناصر الصغيرة · 16px للبطاقات والأزرار · 28px للسطوح الكبيرة · 999px للحبّات.
- **المسافات:** سلّم Tailwind (4px)؛ الفجوات الشائعة 8 / 12 / 16 / 24px.
- **الشبكات:** `.wj-tiles` 2 ← 3 (640px) ← 4 (1024px)؛ `.wj-toolgrid` 3 ← 4 ← 5؛
  `.wj-tool-grid` عمود ثم `minmax(0,1fr) 344px` من 1024px.
- الرئيسية شاشة واحدة (`min-height: 100dvh`) بلا تذييل خارج iPhone Duo.

### iPhone Duo داخل تطبيق Apple (`src/styles/duo.css`)

- **لا رأس ولا تذييل ولا شريط للموقع** تحت `html[data-device="duo"][data-native-shell]`: الغلاف الأصلي يرسمها.
- **الكتاب المفتوح:** المسافة بين الورقتين هي المفصل (`--duo-fold-x` من التطبيق). حاوية الصفحة بصنف `wj-book` تضع رأسها في ورقة والباقي في الأخرى؛ الرئيسية: البحث ثم المجلس والأبواب؛ النتيجة: السؤال ثم المصادر، والبطاقة المختارة تُفتح فوقها (تلاشٍ `.2s`، بلا حركة مع تقليل الحركة).
- **وضع الوقفة** (`wj-stand`، المتابعة المباشرة): العدّ التنازلي استثناءٌ من سلّم الخط، `clamp(51px, 22vw, 144px)`، لأنه يُقرأ من بعيد؛ أزرار 64px.

## ٦) العمق والارتفاع

| الرمز | القيمة | الاستعمال |
|---|---|---|
| `--shadow-card` (نهار) | `0 1px 0 color-mix(in srgb, var(--fx-navy) 4%, transparent), 0 18px 40px -24px color-mix(in srgb, var(--fx-navy) 22%, transparent)` | الظلّ الوحيد |
| `--shadow-card` (ليل) | `0 1px 0 color-mix(in srgb, var(--fx-navy) 30%, transparent), 0 18px 40px -24px color-mix(in srgb, var(--fx-navy) 80%, transparent)` | نفسه على العتمة |
| `--paper-edge` | `inset 0 0 0 1px var(--surface), inset 0 0 0 5px var(--surface), inset 0 0 0 6px var(--gold-soft)` | القاعدة الذهبية الداخلية لبطاقة الدعوة |

كل أصناف `shadow-*` في Tailwind موجَّهة إلى `--shadow-card` (`src/index.css:34-35`).
في النهار تأخذ بطاقات المحتوى الظلّ دائماً (`src/index.css:743`)؛ في الليل الحدّ وحده.
**الطبقات:** الترويسة 30 · الشريط السفلي والقائمة 40 · خيط النجمة 45 · الورقة 50 · الإشعار 50.

## ٧) افعل ولا تفعل

**افعل**

- استعمل الرموز: `bg-[var(--surface)]`, `border-[var(--line)]`, `text-[var(--ink-2)]`.
- اجعل التمرير تغيّر حدٍّ إلى `--gold` بـ`.15s ease`، لا رفعاً ولا تكبيراً.
- استعمل `--fx-*` (أو `FX` من `palette.ts` في canvas وthree.js) للرسوم وحدها.
- أضف لكل حركة جديدة مقابلها في `prefers-reduced-motion`.

**لا تفعل**

- ❌ لا لون HEX جديد خارج `:root`/`.dark` و`src/config/palette.ts`؛ الاختبار يحرسهما.
- ❌ لا ذهب كخلفية لسطح أو زرّ؛ الذهب خطّ وختم ونصّ `--gold-ink`.
- ❌ لا وزن ثالث، ولا مقاس خارج 13/15/17/19/25/32/51.
- ❌ لا ظلّ ثانٍ ولا زاوية خارج 8/16/28/999 في عمل جديد.
- ❌ لا Amiri خارج عنوان الصفحة والشعار وعنوان حالة الفراغ.
- ❌ لا شريط ثابت داخل سلفٍ له `backdrop-filter` أو `transform` أو `filter` (`src/styles/duo.css:15`).
- ❌ لا حركة جديدة: الباقي ثلاث فقط (انتقال الاستعلام، رسم خطّ البلاطة، دمغ الختم).

## ٨) السلوك التجاوبيّ

- نقاط الانكسار: **640px** (شبكات)، **768px** (الشريط السفلي ← تنقّل الترويسة؛ الورقة سفلية ← جانبية)، **1024px** (عنوان 32px، لوحة جانبية 344px، شريط النجمة خلف العنوان).
- دون 768px يحجز `.wj-shell` أسفله `calc(66px + env(safe-area-inset-bottom))` للشريط، ويرتفع فوقه شريط الأفعال والإشعار، ويُخفى التذييل.
- iPhone Duo مسارٌ مستقلّ تحت `html[data-device="duo"]` بمتغيّرات `--duo-sa-*`، `--duo-bar-h: 60px`، `--duo-gap: 44px`؛ لا يغيّر الهاتف ولا iPad ولا سطح المكتب.
- على شاشة الدوو الخارجية طولياً يحجز رأس التطبيق ركن الودجت الفيزيائي، ويبدأ المحتوى الكامل بعد نهاية الساعة. تُستخدم قياسات النظام حيث تتوفر، ويُحجز الركن الأيمن عند غيابها. عند ظهور شريط الدوو الأصلي فوق صفحة الويب لا يتكرر الحجز.
- أهداف اللمس 44px فأكثر (الأيقونات 48px، التبويب 52px).
- `body` عليه `overflow-x: clip`؛ الصفوف العريضة (`.wj-chiprow`, `.wj-timeline`) تُمرَّر داخل نفسها.
- الطباعة: خلفية `--fx-ivory` ونصّ `--fx-navy`، وتُخفى `.no-print`.

## ٩) دليل الوكيل الذكيّ

انسخ الكتلة التالية إلى أيّ وكيلٍ يولّد واجهةً لهذا التطبيق:

```
الهوية: «الديوان الرسمي» — تطبيق مراسم عربيّ RTL: ورق عاجي، حبر كحلي، ذهب للخطوط والأختام فقط.
النهار: أرضية #F5F0E6 · سطح #FFFDF8 · سطح ثانٍ #EFE8DA · حدّ #DED4C1
        حبر #0F1B33 · ثانوي #39445C · وصفي #5A6377 · ذهب #A8834A · نصّ ذهبي #6E5126
الليل (.dark): أرضية #0B1324 · سطح #111C33 · حدّ #26345A · حبر #F2ECE0 · ذهب #C9A66B · نصّ ذهبي #DCC08C
الحالات: نجاح #2B6548 · تحذير #7A4E00 · خطأ #962A2A (ليلاً #6BBF95 / #E3AE57 / #E57B7B)
الفعل الرئيسي: var(--primary)=var(--ink) ونصّه var(--bg)
الخط: المتن وh2–h4 "IBM Plex Sans Arabic" 400/700 · عنوان الصفحة "Amiri" 700 (بالإنجليزية "Cormorant Garamond")
السلّم: 13/15/17/19/25/32/51px · وزنان 400 و700 · الجذر 17px وارتفاع السطر 1.75
الزوايا: 8px حقول · 16px بطاقات وأزرار · 28px سطوح كبيرة · 999px حبّات
ظلّ واحد var(--shadow-card) · حدّ 1px var(--line) · التمرير: الحدّ إلى var(--gold) بـ.15s ease
العرض max-w-6xl · الحواف 16px ثم 24px · اللمس 44px · شريط سفلي للهاتف دون 768px (.wj-tabbar)
المظهر: تلقائي / نهاري / ليلي عبر ThemeMenu · الألوان بـvar(--…) لا HEX
```

**أسئلة يجب أن يجيب عنها الوكيل بنعم قبل التسليم:**

1. هل كل لونٍ `var(--…)` أو `color-mix` منها، بلا HEX جديد؟
2. هل تعمل الشاشة في `.dark` وفي النهار، والرسوم باقية على `--fx-*`؟
3. هل المقاسات من السلّم السباعي والوزن 400 أو 700 فقط؟
4. هل الذهب خطّ أو ختم أو نصّ `--gold-ink`، لا خلفية سطح؟
5. هل المحتوى لا يختفي تحت `.wj-tabbar` ولا يتمرّر جسم الصفحة أفقياً على 375px؟
6. هل يمرّ `src/shared/palette.test.ts`؟

## ١٠) قواعد العائلة (مشتركة بين كل تطبيقات المالك)

هذا القسم واحد حرفياً في كل مستودع. يتغيّر بين التطبيقات اللون والخط والتوقيع البصري فقط؛ هذه القواعد لا تتغيّر.

**الطبقات**

- طبقة واحدة: لا بطاقة داخل بطاقة، ولا خلفيات مسطّرة أو شبكية خلف المحتوى.
- فعل رئيسي واحد في كل شاشة بلون التطبيق؛ بقية الأفعال محايدة.
- لا عناصر عائمة فوق المحتوى. ما يحتاج أن يبقى ظاهراً مكانه شريط التنقل أو الترويسة.
- المحتوى يبدأ في النصف الأعلى من الشاشة الأولى على الجوال؛ الترويسة سطر واحد.

**الزجاج**

- الزجاج لطبقة التنقل وحدها: الشريط السفلي، الترويسة، الورقة السفلية، القوائم. لا زجاج على بطاقات المحتوى ولا فوق نص يُقرأ.
- وصفة واحدة: حيث تُستعمل مكتبة `glisse` فهي المصدر (متغيّراتها `--lg-*`)، وحيث لا تُستعمل يُعاد استعمال وصفة شريط التنقل القائمة. لا وصفات `backdrop-filter` جديدة مكتوبة باليد.
- يصير معتماً مع `prefers-reduced-transparency` و`prefers-contrast: more`.
- مع `glisse` على Android يُطفأ الانكسار (`data-glisse-refraction="off"`) ويبقى الغباش واللون.
- مع `glisse` في صفحة عربية: الشريط يُرسم `dir="ltr"` وتُعكس عناصره، لأن الإصدار 1.0.2 يضع عدسة التحديد من اليسار دائماً.

**المظهر**

- الافتراضي يتبع الجهاز، ومعه منتقٍ بثلاثة خيارات: تلقائي / نهاري / ليلي.
- الوضعان مواطنان متساويان: كل شاشة تُفحص فيهما قبل التسليم.
- لا لون حرفي في مكوّن. كل لون يأتي من رمز دلالي.
- ألوان الحالات بأدوار ثابتة: نجاح، تحذير، معلومة، خطأ، محايد. اللون للحالة لا للزينة.

**الطباعة**

- سلّم خط من ست إلى سبع درجات. لا مقاسات عشوائية خارج السلّم.
- أصغر نص 12px، والنص الثانوي يحقق تباين AA.
- لا تغليظ مزيّف: لا يُطلب وزن غير محمّل فعلاً.

**الحركة**

- ثلاث مدد: 120ms و180ms و260ms، ومنحنى واحد `cubic-bezier(.2,.7,.2,1)`.
- `prefers-reduced-motion` يوقف الانتقالات والحركات معاً.

**اللمس والتجاوب**

- أهداف اللمس 44px فأكثر.
- المناطق الآمنة محترمة في الأعلى والأسفل، ولا تمرير أفقي لجسم الصفحة على 375px.
- RTL أصل: خصائص منطقية (`inset-inline`, `margin-inline`) لا `left`/`right`.
- عربية كاملة: لا عناصر متصفح خام بالإنجليزية (منتقي تاريخ، قوائم، رسائل تحقق).

**الحالات**

- لكل شاشة حالة فراغ وخطأ وتحميل مرسومة: أيقونة وجملة وزر واحد.

**حدود ثابتة**

- الشعار والأيقونة والـ favicon وعلامة شاشة الإطلاق مجمّدة. لا تُغيَّر.
- كل تغيير في الموقع يُستكمل في Apple وGoogle وعلى iPhone Duo (انظر `AGENTS.md`).
- لا تغيّر جماليات قائمة بلا طلب صريح من المالك.
- إن اختلف هذا الملف عن الشيفرة فالشيفرة هي الحق، ويُصحَّح الملف.

## ١١) انجراف معروف

استنتاجات التتالي أدناه **بحسب ترتيب التحميل، غير مفحوصة في المتصفح**، إلا ما هو مقارنة نصّية مباشرة.

| الموضوع | القيمة أ | القيمة ب | المعتمد |
|---|---|---|---|
| `--radius-lg` | `8px` في `@theme` — `src/index.css:31` | `16px` في `:root` — `src/index.css:67` | **16px**: `:root` خارج الطبقات يغلب `@layer theme`؛ فـ`rounded-lg` = 16 (بحسب ترتيب التحميل، غير مفحوص في المتصفح). تعليق السطر 30 («8 للحقول والأزرار») لا يطابق |
| زوايا خارج السلّم 8/16/28 | `12px` — `src/index.css:506, 599, 613, 671, 683, 690, 695, 697` | `6px` (`:344`)، `14px` (`src/styles/dock-motion.css:14`)، `4px` (`:600`) | السلّم 8/16/28/999؛ الباقي يُقرَّب إليه عند المسّ |
| `@keyframes wj-stamp` معرَّف مرتين | `src/styles/visual-wave.css:136-140` (يحفظ `rotate(45deg)`) | `src/index.css:667` (ينتهي بـ`transform: none`) | تعريف `index.css` يأتي لاحقاً فيغلب، فقد يفقد `.wj-diamond` المدموغ دورانه (بحسب ترتيب التحميل، غير مفحوص في المتصفح)؛ يُعاد تسمية أحدهما |
| `.wj-time` معرَّف مرتين | `src/index.css:495` (`nowrap`, `isolate`) | `src/index.css:693` (`display: flex; flex-wrap: wrap`) | الخصائص تتراكم؛ يُفصل الاسمان |
| منحنيات الحركة | `cubic-bezier(.2,.8,.2,1)` `:660`، `(.4,0,.2,1)` `:663`، `(.3,1.4,.5,1)` `:666` | `(0.32,0.72,0,1)` و`(0.34,1.56,0.64,1)` في `src/styles/dock-motion.css:15, 28`؛ `(.2,.9,.25,1.2)` في `src/styles/visual-wave.css:130` | لا منحنى موحّداً ولا مدد 120/180/260 في الشيفرة؛ قاعدة العائلة (١٠) هدفٌ للتقارب لا وصفٌ للحال |
| `prefers-reduced-motion` العام مكرَّر | `src/index.css:235-242` | `src/index.css:654-656` | متطابقان؛ يُحذف أحدهما |
| ألوان التصدير PDF/HTML | `#14213D`, `#B08D57`, `#E4DCCB`, `#3D4A63`, `#596275` — `src/server/export/exporter.ts:411-416` | `--ink #0F1B33`, `--gold #A8834A`, `--line #DED4C1` — `src/index.css:47-51` | رموز `index.css` |
| شاشة الإطلاق | `#1a2a63`, `#0e1638`, `#e6c378`, `#c9a24d`, خط `"Alexandria"` — `index.html:50-55` | `--fx-navy #0F1B33`, `--fx-gold #E2C07A`, Amiri/IBM Plex | **لا تُمسّ**: علامة الإطلاق مجمّدة (١٠) |
| خط الرسوم | `Alexandria` أولاً — `src/components/visuals/export.ts:7`, `NameCards.tsx:15`, `ShareCard.tsx:27`, `src/pages/tools/LearnPage.tsx:28`, `src/components/three/showcase.ts:31` | `"IBM Plex Sans Arabic"` للواجهة — `src/index.css:103` | Alexandria خطّ canvas/التصدير وحده؛ الواجهة IBM Plex |
| نسخة ثانية من الرموز | `BRAND.tokens` — `src/config/brand.ts:15-45` (HEX مكتوبة) | `:root`/`.dark` — `src/index.css:43-90` | `index.css`؛ `palette.test.ts` لا يحرس `brand.ts` |
| أوزان محمّلة بلا استعمال | IBM Plex 300/500/600، Cormorant 500/600 — `index.html:44` | `@theme` يسمح بـ400 و700 فقط — `src/index.css:28-29` | 400 و700 |
| `@keyframes wj-sheet-in` | معرَّف — `src/index.css:389` | لا `animation` يستعمله في `src/` | الورقة تظهر بلا حركة |
| مصدر الزجاج | الشريط السفلي على `glisse`، وباقي الأسطح (`.wj-duo-bar`، `.wj-result-actions`، `.wj-sectiontabs`، الترويسة) `backdrop-filter` مكتوب باليد | قاعدة العائلة: وصفة واحدة للزجاج | الأسطح الباقية ليست أشرطة تبويب، فلا مكوّن جاهز لها في المكتبة؛ تبقى على وصفتها إلى أن تُوحَّد |
| عناصر عائمة | `.wj-result-actions` كبسولة عائمة من 768px — `src/index.css:356-358`؛ `.wj-toast` | قاعدة العائلة: لا عناصر عائمة | قائم؛ لا يُغيَّر بلا طلب المالك |
