# «حسابٌ واحد» — الدخول بحساب أبل أو قوقل المربوط

> منقول من schedule-kw (#712، #716–#722) ومن مِراس (#400)، ومكيَّف لمصادقة وجاهة: جلسات الخادم في PostgreSQL
> (`auth_sessions`)، وFirebase Auth لإنشاء الحساب فقط.
>
> الخادم: `src/server/auth/identity-links.ts` و`identity-store.ts` · قائمة المشرفين: `src/server/auth/admin-allowlist.ts` ·
> المشترك: `src/shared/linked-sign-in.ts` و`linked-sign-in-client.ts` · الواجهة: `src/components/auth/LinkedSignIn.tsx` ·
> iPhone: `apple/ios/App/App/IdentitySheet.swift` و`Screens/Logic/IdentitySheetLogic.swift`.

## النموذج

1. الحساب يُنشأ كما هو اليوم: الدخول بقوقل عبر Firebase، أو برابط البريد. لا يتغيّر شيء في ذلك.
2. صاحب الحساب، بعد دخولٍ حديث (أقل من عشر دقائق)، يفتح صفحة الحساب ← «الدخول بحساب أبل أو قوقل» ← «ربط».
3. بعدها يدخل من نافذة الدخول بزرّ «بحساب أبل» أو «بحساب قوقل» بلمسة.
4. حسابات العرض (`demo:*`) وكل حسابٍ بدورٍ مميّز (`platform_admin`، المراجعون، المحرّرون، الخبراء) لا تُربط، وأي ربطٍ قديمٍ
   لحسابٍ صار مميّزاً يُرفض عند الدخول «غير مربوط».
5. هوية غير مربوطة تُرفض برسالة «غير مربوط» ولا تُنشئ حساباً، **حتى لو حمل رمزها بريد المشرف**: الربط بـ`sha256(provider|sub)`
   وحده، والبريد لا يُستعمل لأي قرار (يُحفظ منه اسم عرضٍ مقنّع فقط، مثل `ab•••@gmail.com`).

## إصلاح «المشرف من البريد» (قبل الربط)

كانت `resolveActorFromRequest` ترقّي إلى `platform_admin` أي رمز Firebase يحمل بريداً موثّقاً في `PLATFORM_ADMIN_EMAILS`، أيّاً كان
المزوّد الذي أصدره. لو فُعِّل مزوّدٌ آخر في Firebase (أبل مثلاً) أو رُبط مزوّدٌ بمستخدم Firebase لاحقاً، لصار بريدٌ يؤكّده ذلك
المزوّد طريقاً إلى صلاحية المشرف. الآن (`admin-allowlist.ts`):

- `PLATFORM_ADMIN_UIDS` (جديد، مفضَّل): معرّفات Firebase لا يدّعيها أي مزوّد.
- `PLATFORM_ADMIN_EMAILS`: يُقبل فقط إذا كان `firebase.sign_in_provider` من طرق الدخول الأساسية (`google.com` أو `password` لرابط
  البريد) والبريد موثّقاً. رمزٌ من أي مزوّدٍ آخر لا يرقّي أحداً.
- القاعدة نفسها على ربط حسابات «magic:» القديمة بالبريد (`resolveLinkedUid`).
- الدخول بحسابٍ مربوط لا يمرّ بـFirebase ولا بهذه القائمة أصلاً.

## التدفّق في المتصفح

1. `POST /api/auth/identity/{signin|link}/start` ← رابط المزوّد + `bind` (سرٌّ لهذا التبويب في sessionStorage؛ Firebase Hosting
   يحذف كل كعكة عدا `__session`).
2. قوقل: `response_type=id_token`، `response_mode=fragment`. أبل: `response_type=code id_token`، `response_mode=fragment`، بلا نطاقات
   (الـcode لا يُبدَّل أبداً، فلا سرّ عميل).
3. صفحة العودة `GET /api/auth/identity/{provider}/return` تقرأ «#» وتمحوه، وترسل الرمز إلى `POST …/complete` مع `bind`.
   CSP صارمة، سكربت من الأصل نفسه، `no-store`.
4. الخادم يتحقق بمكتبة `jose` من الرمز على مفاتيح المزوّد المنشورة: RS256 فقط، المُصدِر، الجمهور، `azp`، عمر أقصى 15 دقيقة،
   و`nonce` بمقارنة ثابتة الزمن. ثم يعيد تذكرة لمرة واحدة (دقيقتان): الدخول يعود إلى `/?idp=continue` ويُصرف بـ`/redeem` (جلسة
   وجاهة العادية)، والربط يعود إلى `/account?idp=continue&kind=link` ويُؤكَّد بـ`/link/confirm` بجلسة صاحب الحساب نفسه.

## التدفّق في تطبيق iPhone (iOS 17.4+)

الصفحة تولّد verifier وتسجّل challenge = SHA-256 لدى الخادم، ثم تطلب من التطبيق (`webkit.messageHandlers.wijahaIdentity`) فتح ورقة
`ASWebAuthenticationSession` على `/api/auth/identity/app/start?challenge=…`. الورقة تنتهي على
`https://wijaha.web.app/app-handoff/done#code=…`؛ لا يستقبله إلا تطبيقنا (`webcredentials:wijaha.web.app` في الاستحقاقات وفي
ملف `apple-app-site-association`)، والكود لا يُصرف إلا مع الـverifier الذي بقي في الصفحة. `/app-handoff/*` مستثنى من الروابط
الشاملة.

- iOS أقدم من 17.4 وتطبيق Android (Capacitor) وتطبيق Mac: لا أزرار (لا ورقة آمنة هناك). الحسابات المربوطة تعمل من المتصفح.

## خصائص الأمان

| الخاصية | أين |
|---|---|
| قائمة مسارات حرفية (13) يقارنها اختبار بما سُجّل | `IDENTITY_ROUTES` |
| `state` لمرة واحدة ومربوط بالتبويب (`bind`)، و`nonce` في الرمز | `complete()` |
| الربط بعد دخولٍ حديث فقط (جلسة عمرها أقل من 10 دقائق)، وإلا «أعد الدخول» | `link/start` |
| لا ربط لحسابات العرض ولا لأي دورٍ مميّز؛ ربطٌ قديم لحسابٍ صار مميّزاً ساقط | `findAccount` في `server.ts` |
| هوية واحدة لحساب واحد، وحساب أبل/قوقل واحد لكل حساب: مفتاح الجدول وقيده الفريد | `identity_links` |
| حذف الحساب يُسقط كل ربط (والإزالة النهائية تحذفه بالتتالي). لا كلمات مرور في وجاهة تُغيَّر أو يُعاد تعيينها | `/api/account/delete` |
| طلبات POST/DELETE من الصفحة نفسها فقط (`Sec-Fetch-Site`/`Origin`) | `sameOriginOnly` |
| حدّ طلبات مستقل لكل مسار (في الدقيقة لكل IP) | `IDENTITY_RATE_LIMITS` |
| لا رمز ولا `sub` ولا تذكرة ولا بريد في السجلات أو سجل التدقيق | اختبار التسرّب |
| المخزَّن: `sha256(provider|sub)` واسم عرض مقنّع فقط | `identity_links` |

الحالة العابرة (التدفّقات والتذاكر) في ذاكرة العملية. هذا صحيح لأن خدمة `wijaha` تعمل بنسخة واحدة (max 1، `cloudbuild.yaml`)؛
إن زاد العدد يجب نقلها إلى مخزن مشترك.

## الإعداد (يقوم به المالك)

متغيّرات البيئة على خدمة Cloud Run `wijaha` (المنطقة `europe-west1`، المشروع `wijaha`)، عبر `_DEPLOY_FLAGS=--update-env-vars=…`:

| المتغيّر | القيمة |
|---|---|
| `IDENTITY_GOOGLE_CLIENT_ID` | معرّف عميل قوقل من نوع «Web application» |
| `IDENTITY_APPLE_SERVICES_ID` | Services ID لـSign in with Apple |
| `IDENTITY_EXTRA_ORIGINS` | اختياري: أصول https إضافية مفصولة بفواصل (مثل `https://wijaha.firebaseapp.com`) |
| `PLATFORM_ADMIN_UIDS` | اختياري ومفضَّل: معرّفات Firebase للمالك/المشرفين |

ما يُسجَّل لدى المزوّدَين:

- قوقل — Authorized JavaScript origins: `https://wijaha.web.app` · Authorized redirect URIs:
  `https://wijaha.web.app/api/auth/identity/google/return`
- أبل — Services ID مربوط بالمعرّف الأساسي `com.dralfailakawi.wijaha` (الفريق `55V8UB9X3H`) · Domains: `wijaha.web.app` ·
  Return URLs: `https://wijaha.web.app/api/auth/identity/apple/return`
- نشر الاستضافة (`firebase deploy --only hosting`) لملف `apple-app-site-association` الجديد (`webcredentials` واستثناء
  `/app-handoff/*`)، ثم بناء iPhone رقم 2 أو أحدث.

مزوّدٌ متغيّره غير معيّن يبقى مطفأً: زرّه وقسمه مخفيّان ومساراته ترفض.

## الاختبارات

- `src/server/auth/identity-links.test.ts` — المسارات على Express حقيقي بمفاتيح RSA محلية (ضمن `npm test`).
- `src/shared/linked-sign-in-client.test.ts` — منطق الواجهة.
- `tests/security-regressions.test.ts` (A2b، A2c) — قائمة المشرفين والربط القديم بالبريد مقصوران على المزوّد الأساسي.
- `apple/NativeTests/Tests/NativeCoreTests/IdentitySheetTests.swift` — منطق ورقة iPhone (`swift test`).

## Owner rules (Dec 11 2026)

1. **Buttons only when linked on this device.** The sign-in modal shows an Apple or Google button only if the server enables that provider (`GET /api/auth/identity/providers`) **and** `localStorage["wijaha.linkedProviders"]` contains it. The flag is a JSON array of provider names only (`"apple"`, `"google"`): never an id, email, sub or token. It is set after a successful link and after a successful linked sign-in, synced to the signed-in account's links whenever the account page loads them, and a provider is removed when it is unlinked or a sign-in finds its link dead (`not-linked`, `linked-elsewhere`, `inactive`, `admin-excluded`, `demo`). An empty list removes the key. Display only: the server still refuses unlinked identities. Pure rules: `signInButtonsFor`, `readLinkedProviders`/`setLinkedProviders` in `src/shared/linked-sign-in-client.ts`.
2. **No linking UI for non-linkable accounts.** Privileged platform roles, the platform admin from the allowlist (`PLATFORM_ADMIN_UIDS`, or `PLATFORM_ADMIN_EMAILS` against the stored account email, see `accountNotLinkable`) and demo accounts get `linkable:false` from `GET /api/auth/identity/links`, and the account page renders nothing for them: no card and no disabled card. Pure rule: `linkSectionView`.
