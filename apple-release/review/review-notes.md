# ملاحظات المراجعة — وجاهة

**Note for App Review (EN):** WIJAHA is a native shell around our production service at https://wijaha.web.app. Native features: offline detection and banner with automatic recovery, push notifications, share sheet, swipe navigation, iPad multitasking and Mac (Apple silicon) support. No digital goods are sold in the app: prices, plans and checkout are hidden inside the iOS app.

- **الدخول للمراجع:** «دخول» ثم اكتب «رمز المراجعة» ثم اختر أحد الحسابات التجريبية في أسفل النافذة: `member@individual.demo` (مجاني) أو `owner@org-alpha.demo` (فريق). معظم الأدوات تعمل دون دخول.
- **رمز المراجعة:** لا يُحفظ في git. قيمته في Secret Manager (`demo-review-code` في مشروع wijaha)، ويضعه المالك في حقل Notes في App Store Connect. Sign-in → enter the review code from the App Review notes → pick a demo account.
- **المدفوعات:** لا شراء داخل التطبيق. الاشتراكات تُدار على الموقع؛ خدمات الخبراء خدماتٌ بشرية (3.1.3(e)) ولا تُعرض أسعارها في التطبيق.
- **حذف الحساب (5.1.1(v)):** الحساب ← «طلب حذف الحساب (مهلة 14 يوماً)» ثم «تأكيد جدولة الحذف»؛ مهلة 14 يومًا ثم الحذف. Account → Schedule Account Deletion → confirm.
- **OWNER-TODO:** لا تجعل المراجع يحذف حسابًا تجريبيًا مشتركًا؛ يُفضَّل حسابٌ مخصّص للمراجعة.
