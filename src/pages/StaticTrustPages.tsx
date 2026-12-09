import React, { useState } from 'react';
import { useAuth } from '../lib/auth-client';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Award, BadgeCheck, Building2, Check, Info, ListOrdered, MapPin, Search, ShieldCheck, User, Utensils, type LucideIcon,
} from 'lucide-react';
import {
  MiniChecklist, MiniInvite, MiniRadar, MiniSeal, MiniSeating, MiniTimeline, ReadinessGauge,
} from '../components/home/AboutInfographics';
import { AppShell } from '../components/layout/AppShell';
import {
  Button,
  DemoContentNotice,
  RuleLevelTag,
} from '../components/ui/Primitives';
import { useI18n } from '../lib/i18n';
import { commerceText } from '../lib/appleNativeShell';

// ---------------------------------------------------------------------------
// 1. About Wijaha (/about)
// ---------------------------------------------------------------------------

export function AboutPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const L = (a: string, e: string) => (ar ? a : e);

  // Everything the home page used to explain, cut to an icon and two words each (phase 1).
  const steps: Array<[LucideIcon, string]> = [
    [Search, L('ابحث', 'Search')],
    [Info, L('افهم', 'Understand')],
    [Check, L('استعد', 'Prepare')],
    [Award, L('تدرّب', 'Practise')],
    [Check, L('نفّذ', 'Deliver')],
  ];
  const outputs: Array<[React.ReactNode, string]> = [
    [<MiniChecklist />, L('قائمة تجهيز', 'Checklist')],
    [<MiniSeating />, L('ترتيب الجلوس', 'Seating plan')],
    [<MiniTimeline />, L('برنامج الزيارة', 'Visit programme')],
    [<MiniInvite />, L('دعوة رسمية', 'Formal invitation')],
    [<MiniRadar />, L('محاكاة وتقييم', 'Simulation')],
    [<MiniSeal />, L('مراجعة خبير', 'Expert review')],
  ];
  const personas: Array<[LucideIcon, string]> = [
    [User, L('فرد', 'Individual')],
    [Utensils, L('مطعم وفندق', 'Hospitality')],
    [Building2, L('شركة', 'Company')],
    [Award, L('جامعة', 'University')],
    [Building2, L('جهة حكومية', 'Government')],
  ];
  const trust: Array<[LucideIcon, string]> = [
    [BadgeCheck, L('كل معلومة بمصدرها', 'Every fact sourced')],
    [Award, L('خبراء حقيقيون', 'Real experts')],
    [ShieldCheck, L('بياناتك لك', 'Your data')],
  ];

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section className="space-y-4">
      <h2 className="text-lg text-[var(--ink)]">{title}</h2>
      {children}
    </section>
  );
  const IconTile = ({ icon: Icon, label, n }: { icon: LucideIcon; label: string; n?: number }) => (
    <li className="wj-about-tile">
      <span className="wj-about-ico">
        <Icon className="w-6 h-6" aria-hidden="true" />
        {n !== undefined && <span className="wj-about-n tabular-nums">{n}</span>}
      </span>
      <span className="text-sm text-[var(--ink)]">{label}</span>
    </li>
  );

  return (
    <AppShell>
      <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <header>
          <h1 className="wj-title text-3xl sm:text-4xl text-[var(--ink)]">{L('كيف تعمل وجاهة؟', 'How Wijaha works')}</h1>
        </header>

        <Section title={L('مثال النتيجة', 'A sample result')}>
          <ul className="grid grid-cols-3 gap-2 sm:gap-4" aria-label={L('مثال توضيحي', 'Example')}>
            <li className="wj-about-card"><MiniSeating /><span>{L('الجلوس', 'Seating')}</span></li>
            <li className="wj-about-card"><MiniChecklist /><span className="tabular-nums">{L('3 من 6', '3 of 6')}</span></li>
            <li className="wj-about-card">
              <div className="relative mx-auto w-16 h-16">
                <ReadinessGauge value={50} />
                <span className="absolute inset-0 grid place-items-center text-sm font-bold text-[var(--ink)] tabular-nums">50%</span>
              </div>
              <span>{L('الجاهزية', 'Readiness')}</span>
            </li>
          </ul>
        </Section>

        <Section title={L('الخطوات', 'Steps')}>
          <ol className="grid grid-cols-5 gap-2">
            {steps.map(([I, label], i) => <IconTile key={label} icon={I} label={label} n={i + 1} />)}
          </ol>
        </Section>

        <Section title={L('ماذا تحصل', 'What you get')}>
          <ul className="grid grid-cols-3 gap-2 sm:gap-4">
            {outputs.map(([art, label]) => <li key={label} className="wj-about-card">{art}<span>{label}</span></li>)}
          </ul>
        </Section>

        <Section title={L('لمن', 'Who for')}>
          <ul className="grid grid-cols-5 gap-2">
            {personas.map(([I, label]) => <IconTile key={label} icon={I} label={label} />)}
          </ul>
        </Section>

        <Section title={L('الثقة', 'Trust')}>
          <ul className="grid grid-cols-3 gap-2">
            {trust.map(([I, label]) => <IconTile key={label} icon={I} label={label} />)}
          </ul>
        </Section>

        <div className="flex flex-wrap gap-3">
          <Link to="/methodology"><Button variant="primary">{L('المنهجية', 'Methodology')}</Button></Link>
          <Link to="/experts"><Button variant="secondary">{L('الخبراء', 'Experts')}</Button></Link>
        </div>
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 2. Methodology & Governance Pipeline Infographic (/methodology)
// ---------------------------------------------------------------------------

export function MethodologyPage() {
  const { locale, t } = useI18n();

  const stages =
    locale === 'ar'
      ? [
          { step: '01', title: 'تحليل النية والسياق', desc: 'استخراج نوع المناسبة، الدولة، ومستوى الحساسية مع دعم اللهجة الخليجية والفصحى.' },
          { step: '02', title: 'استرجاع معرفي هجين', desc: 'مطابقة دلالية ونصية مع قواعد المراسم المصنفة جغرافياً وموضوعياً.' },
          { step: '03', title: 'توليد مهيكل صارم', desc: 'بناء قوالب العمل الستة وفق قوالب ثابتة، وكل نتيجة تُفحص قبل عرضها فلا تظهر معلومة بلا مصدر.' },
          { step: '04', title: 'فحص المصادر والحساسية', desc: 'التحقق الحتمي من معرفات القواعد وإرفاق تنبيه المراجعة البشرية للمناسبات الحساسة.' },
          { step: '05', title: 'مراجعة الخبراء الدورية', desc: 'تخضع القواعد المعتمدة لمراجعة خبراء المراسم بتاريخ استحقاق دوري.' },
        ]
      : [
          { step: '01', title: 'Intent & Context Analysis', desc: 'Extracts occasion type, country, and sensitivity across Gulf Arabic, MSA, and English.' },
          { step: '02', title: 'Hybrid Knowledge Retrieval', desc: 'Combines lexical and semantic matching across country- and topic-indexed rules.' },
          { step: '03', title: 'Strict Structured Generation', desc: 'Synthesizes the 6 V1 action blocks from fixed templates; every result is checked before it is shown.' },
          { step: '04', title: 'Deterministic Citation Audit', desc: 'Strips any unverified rule IDs and enforces high-sensitivity human-review notices.' },
          { step: '05', title: 'Scheduled Expert Governance', desc: 'Approved rules carry explicit reviewer attribution and scheduled review due dates.' },
        ];

  return (
    <AppShell>
      <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-12 space-y-10">
        <header className="space-y-3">
          <DemoContentNotice text={t.meta.demoBanner} />
          <h1 className="wj-title text-2xl sm:text-4xl font-bold text-[var(--ink)]">
            {locale === 'ar' ? 'منهجية المعرفة والتحقق في وجاهة' : 'WIJAHA Knowledge & Verification Methodology'}
          </h1>
          <p className="text-base text-[var(--ink-2)] leading-relaxed">
            {locale === 'ar'
              ? 'لا تعتمد وجاهة على التوليد الحر غير المنضبط؛ بل تمر كل استجابة بخمس مراحل حوكمة تفصل بوضوح بين القاعدة الرسمية والعُرف السائد والاجتهاد التقديري.'
              : 'WIJAHA never relies on unconstrained free-form generation; every response passes through a 5-stage governance pipeline separating official rules, customary practice, and advisory guidance.'}
          </p>
        </header>

        {/* 5-Stage Pipeline Infographic */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 space-y-6">
          <h2 className="text-lg font-bold text-[var(--ink)] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[var(--gold-ink)]" />
            <span>
              {locale === 'ar' ? 'مخطط مراحل التحقق الخمس' : 'Five-Stage Verification Pipeline'}
            </span>
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            {stages.map((st) => (
              <div
                key={st.step}
                className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2"
              >
                <span className="text-xs font-mono font-bold text-[var(--gold-ink)] tabular-nums">
                  {st.step}
                </span>
                <h3 className="text-sm font-bold text-[var(--ink)]">{st.title}</h3>
                <p className="text-xs text-[var(--ink-2)] leading-relaxed">{st.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 3-Tier Evidence Classification */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--ink)] flex items-center gap-2">
            <ListOrdered className="w-5 h-5 text-[var(--gold-ink)]" />
            <span>
              {locale === 'ar' ? 'تصنيف مستويات القواعد الثلاثة' : 'Three-Tier Evidence Classification'}
            </span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-1.5">
              <RuleLevelTag level="official" label={t.result.levels.official} />
              <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                {locale === 'ar'
                  ? 'إجراءات مراسمية موثقة في أدلة المراسم المعتمدة وتلتزم بها الجهات الرسمية.'
                  : 'Documented protocol procedures established in formal institutional guidelines.'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-1.5">
              <RuleLevelTag level="customary" label={t.result.levels.customary} />
              <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                {locale === 'ar'
                  ? 'أعراف دبلوماسية واجتماعية راسخة في ثقافة البلد المضيف أو الضيف.'
                  : 'Established diplomatic and cultural hospitality norms in the host or guest country.'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-1.5">
              <RuleLevelTag level="advisory" label={t.result.levels.advisory} />
              <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                {locale === 'ar'
                  ? 'نصائح تنظيمية وتقديرية عامة تُوسم بشفافية تامة عند عدم وجود نص صريح.'
                  : 'Practical organizational advice transparently labeled when no strict rule applies.'}
              </p>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 3. Legal Pages (/legal/terms, /legal/privacy, /legal/disclaimer)
// ---------------------------------------------------------------------------

export function LegalPage({ kind }: { kind: 'terms' | 'privacy' | 'disclaimer' }) {
  const { locale, t } = useI18n();
  const { state } = useAuth();
  const contentStatusText = state.demoContentActive === false ? t.meta.reviewedStatus : t.meta.demoBanner;

  const titles = {
    terms: { ar: 'شروط الاستخدام', en: 'Terms of Use' },
    privacy: { ar: 'سياسة الخصوصية وحماية البيانات', en: 'Privacy & Data Protection Policy' },
    disclaimer: { ar: 'إخلاء المسؤولية المهنية والبروتوكولية', en: 'Protocol & Professional Disclaimer' },
  };

  return (
    <AppShell>
      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 space-y-6">
        <h1 className="wj-title text-2xl sm:text-3xl font-bold text-[var(--ink)]">
          {locale === 'ar' ? titles[kind].ar : titles[kind].en}
        </h1>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4 text-sm text-[var(--ink-2)] leading-relaxed">
          {kind === 'privacy' && (
            <>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'من نحن' : 'Who we are'}</h2>
              <p>{locale === 'ar' ? 'وجاهة خدمة تقدّمها شركة سكاي غيت للاستشارات التعليمية (SKY GATE EDUCATIONAL CONSULTING COMPANY) في دولة الكويت، وتعمل على الموقع wijaha.web.app وتطبيق iOS. للتواصل في شؤون الخصوصية: info@skygateeducation.com.' : 'WIJAHA is provided by SKY GATE EDUCATIONAL CONSULTING COMPANY, Kuwait, on wijaha.web.app and the iOS app. Privacy contact: info@skygateeducation.com.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'البيانات التي نجمعها' : 'Data we collect'}</h2>
              <p>{locale === 'ar' ? 'بيانات الحساب: البريد الإلكتروني والاسم إن أدخلته، وعضويتك في جهة إن انضممت إليها. المحتوى الذي تكتبه: نصوص أسئلتك، والإجابات والخطط الناتجة، والمشاريع وإصداراتها، وإجاباتك في المحاكاة، وملاحظاتك، وطلبات خدمات الخبراء مع بريد التواصل. بيانات تشغيلية: جلسة الدخول، وعدّادات الاستخدام الشهرية، وسجل أمني بالعمليات الحساسة يتضمن بصمة أحادية الاتجاه لعنوان IP وليس العنوان نفسه.' : 'Account data: your email, your name if you enter it, and your organisation membership. Content you write: your questions, the answers and plans produced, saved projects and their versions, your practice answers, feedback, and expert-service requests with a contact email. Operational data: your sign-in session, monthly usage counters, and a security log of sensitive actions containing a one-way hash of your IP address, not the address itself.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'ما لا نجمعه' : 'What we do not collect'}</h2>
              <p>{locale === 'ar' ? 'لا إعلانات ولا تتبّع عبر التطبيقات والمواقع ولا أدوات تحليلات من أطراف ثالثة. الصور في أداة فحص الصور تبقى على جهازك ولا تُرفع. الإملاء الصوتي يستخدم خاصية التعرّف على الكلام في جهازك ونظامه، ولا نحفظ التسجيل الصوتي. تطبيق iOS لا يبيع أي اشتراك ولا يجمع بيانات دفع.' : "No ads, no cross-app or cross-site tracking, no third-party analytics. Photos in the photo check tool stay on your device and are never uploaded. Voice dictation uses your device's built-in speech recognition and we do not store recordings. The iOS app sells nothing and collects no payment data."}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'كيف نستخدمها' : 'How we use it'}</h2>
              <p>{locale === 'ar' ? 'لتقديم الخدمة فقط: فهم سؤالك وصياغة الإجابة، وحفظ مشاريعك ومشاركتها مع من تختار، وتطبيق حدود الباقة، وحماية الخدمة من الإساءة. لا تُستخدم بياناتك أو مشاريعك لتدريب نماذج خارجية، ولا تُباع.' : 'Only to provide the service: understanding your question and drafting the answer, saving and sharing your projects with people you choose, applying plan limits, and protecting the service from abuse. Your data and projects are never used to train external models and are never sold.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'من يعالجها نيابةً عنا' : 'Who processes it for us'}</h2>
              <p>{locale === 'ar' ? 'Google Cloud لاستضافة الخدمة وقاعدة البيانات، وخدمة Firebase Authentication من Google لتسجيل الدخول بحساب Google أو برابط يصل إلى بريدك، وهي التي ترسل رسالة الرابط. وعلى الموقع فقط: Stripe لمعالجة الدفع، ولا نحتفظ ببيانات البطاقة.' : 'Google Cloud hosts the service and database, and Google Firebase Authentication handles sign-in with Google or with a link sent to your email, and sends that email. On the website only: Stripe processes payments; we never store card details.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'خدمة الذكاء الاصطناعي الخارجية' : 'Third-party AI service'}</h2>
              <p>{locale === 'ar' ? 'لفهم سؤالك وصياغة الإجابة يرسل خادم وجاهة نصاً إلى مزوّد ذكاء اصطناعي خارجي، وذلك بعد موافقتك الصريحة داخل التطبيق فقط، ولا يُرسَل شيء قبلها. المزوّد الحالي هو Anthropic PBC عبر واجهة Claude البرمجية (Claude API)، وقد نستعمل بديلاً عنه Google LLC عبر واجهة Gemini البرمجية (Gemini API)؛ ويذكر مربع الموافقة المزوّد الفعلي بالاسم، ونسألك من جديد إن تغيّر.' : 'To understand your question and draft the answer, the WIJAHA server sends text to an external AI provider, and only after you agree in the app; nothing is sent before that. The current provider is Anthropic PBC through the Claude API; we may instead use Google LLC through the Gemini API. The consent dialog names the actual provider, and we ask again if it changes.'}</p>
              <p>{locale === 'ar' ? 'ما يُرسَل: نص السؤال الذي تكتبه، ونصوص المتابعة أو الإيضاح التي تضيفها على النتيجة، ولغة الواجهة، وقواعد المراسم ذات الصلة من مكتبة وجاهة. ما لا يُرسَل: اسمك، وبريدك الإلكتروني، واسم جهتك، ومعرّف حسابك، وعنوان IP الخاص بك، ومشاريعك المحفوظة، وإجاباتك في المحاكاة (تُقيَّم على خادمنا دون ذكاء اصطناعي). فتجنّب كتابة بيانات شخصية في نص السؤال.' : 'What is sent: the question text you type, any follow-up or clarification text you add to a result, the interface language, and relevant protocol rules from the WIJAHA library. What is not sent: your name, email, organisation, account identifier, IP address, saved projects, or practice answers (those are scored on our server without AI). Please avoid typing personal data into a question.'}</p>
              <p>{locale === 'ar' ? 'لماذا: لتقديم الإجابة فحسب. ويعالج المزوّد النص بصفته معالِجاً بموجب شروط واجهته البرمجية التجارية، التي لا تُجيز استعمال المدخلات لتدريب نماذجه، ويحتفظ بها مدة محدودة لأغراض الأمان ومنع الإساءة، ويحميها بضمانات تعادل ما في هذه السياسة. ويمكنك سحب موافقتك في أي وقت من صفحة الحساب، فيتوقف الإرسال، وتبقى أدوات وجاهة التي لا تستعمل الذكاء الاصطناعي متاحة.' : 'Why: only to produce your answer. The provider processes the text as a processor under its commercial API terms, which do not allow using inputs to train its models, keeps it only for a limited period for safety and abuse prevention, and protects it with safeguards equivalent to this policy. You can withdraw consent at any time from the Account page; sending stops, and WIJAHA tools that do not use AI remain available.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'الحماية والاحتفاظ' : 'Security and retention'}</h2>
              <p>{locale === 'ar' ? 'الاتصال مشفّر دائماً (HTTPS)، ونصوص الاستفسارات وإجابات المحاكاة الحرة مشفّرة أثناء التخزين، والوصول مقيّد بصلاحيات كل جهة. نحتفظ ببياناتك ما دام حسابك قائماً، ونحذفها عند حذف الحساب.' : "Connections are always encrypted (HTTPS), questions and free-text practice answers are encrypted at rest, and access is limited by each organisation's permissions. We keep your data while your account exists and delete it when the account is deleted."}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'حقوقك' : 'Your rights'}</h2>
              <p>{locale === 'ar' ? 'يمكنك من صفحة الحساب تصدير كل بياناتك بصيغة JSON في أي وقت، وطلب حذف الحساب: تُسجَّل خارجاً فوراً، ويُحذف الحساب وبياناته نهائياً بعد مهلة استرجاع مدتها 14 يوماً. ولأي طلب آخر راسلنا على info@skygateeducation.com.' : 'From the Account page you can export all your data as JSON at any time and request account deletion: you are signed out at once and the account and its data are permanently erased after a 14-day recovery window. For any other request, email info@skygateeducation.com.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'الأطفال' : 'Children'}</h2>
              <p>{locale === 'ar' ? 'الخدمة موجهة للبالغين العاملين في المراسم والضيافة، ولا نجمع بيانات الأطفال عن علم.' : "The service is meant for adults working in protocol and hospitality; we do not knowingly collect children's data."}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'التغييرات' : 'Changes'}</h2>
              <p>{locale === 'ar' ? 'إذا غيّرنا هذه السياسة نحدّث هذه الصفحة وتاريخها. آخر تحديث: 27 نوفمبر 2026.' : 'If we change this policy we update this page and its date. Last updated: 27 November 2026.'}</p>
            </>
          )}

          {kind === 'terms' && (
            <>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'من يقدّم الخدمة' : 'Who provides the service'}</h2>
              <p>{locale === 'ar' ? 'وجاهة خدمة تقدّمها شركة سكاي غيت للاستشارات التعليمية (SKY GATE EDUCATIONAL CONSULTING COMPANY) في دولة الكويت، على الموقع wijaha.web.app وتطبيق iOS. باستخدامك وجاهة توافق على هذه الشروط وعلى سياسة الخصوصية.' : 'WIJAHA is provided by SKY GATE EDUCATIONAL CONSULTING COMPANY, Kuwait, on wijaha.web.app and the iOS app. By using WIJAHA you accept these terms and the Privacy Policy.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'ما تقدّمه وجاهة' : 'What WIJAHA offers'}</h2>
              <p>{locale === 'ar' ? 'أدوات تخطيط استرشادية وقوالب عمل ومحاكاة تدريبية في المراسم والإتيكيت والضيافة، ضمن حدود استخدام شهرية تُعرض في صفحة الحساب.' : 'Advisory planning tools, templates and training simulations for protocol, etiquette and hospitality, within monthly usage limits shown on the Account page.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'طبيعة المخرجات' : 'Nature of the output'}</h2>
              <p>{locale === 'ar' ? 'الخطط والمخططات والمسودات التي تعرضها وجاهة استرشادية، ويُصاغ بعضها بمساعدة خدمة ذكاء اصطناعي خارجية بعد موافقتك، وقد تحتوي أخطاء. راجعها قبل استعمالها، ولا تُغني عن التعليمات الرسمية الصادرة عن إدارات المراسم أو السفارات أو الجهة المختصة. التفاصيل في صفحة إخلاء المسؤولية.' : 'Plans, diagrams and drafts shown by WIJAHA are advisory; some are written with the help of an external AI service after you agree, and they may contain mistakes. Review them before use; they do not replace official instructions from protocol offices, embassies or the competent authority. See the Disclaimer page.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'حسابك' : 'Your account'}</h2>
              <p>{locale === 'ar' ? 'تدخل بحساب Google، أو على الموقع برابط دخول لمرة واحدة يصل إلى بريدك. أنت مسؤول عمّا يجري من حسابك، فلا تشارك رابط الدخول مع أحد. إن انضممت إلى جهة فإن مديريها يديرون عضويتها ومشاريعها المشتركة.' : 'You sign in with Google or, on the website, with a one-time sign-in link sent to your email. You are responsible for what happens in your account, so never share a sign-in link. If you join an organisation, its admins manage its membership and shared projects.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'الاستخدام المقبول' : 'Acceptable use'}</h2>
              <p>{locale === 'ar' ? 'لا تستعمل وجاهة لإيذاء أحد أو انتحال صفة جهة رسمية أو التحايل على حدود الاستخدام أو تعطيل الخدمة، ولا تكتب في الأسئلة بيانات شخصية لغيرك دون حاجة. تطبّق الخدمة حدوداً لمعدّل الطلبات لحمايتها من الإساءة.' : 'Do not use WIJAHA to harm anyone, impersonate an official body, get around usage limits or disrupt the service, and do not type other people\'s personal data into questions without need. The service applies request-rate limits to protect it from abuse.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'محتواك والمشاركة' : 'Your content and sharing'}</h2>
              <p>{locale === 'ar' ? 'أسئلتك ومشاريعك لك، ونستعملها لتقديم الخدمة فقط كما تصف سياسة الخصوصية. إذا أنشأت رابط مشاركة لمشروع فكل من يملك الرابط يستطيع عرضه حتى تلغيه.' : 'Your questions and projects are yours, and we use them only to provide the service as the Privacy Policy describes. If you create a share link for a project, anyone with the link can view it until you revoke it.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? commerceText('الاشتراك والإلغاء', 'الشراء') : commerceText('Subscription and cancellation', 'Purchases')}</h2>
              <p>
                {locale === 'ar'
                  ? commerceText('الباقات المدفوعة متاحة على الموقع فقط، وتعالج Stripe الدفع. يمكنك إلغاء تجديد الاشتراك في أي وقت من صفحة الحساب دون رسوم إلغاء، وتبقى باقتك فعّالة حتى نهاية المدة المدفوعة.', 'تطبيق وجاهة على أجهزة Apple لا يبيع أي اشتراك ولا يجمع بيانات دفع.')
                  : commerceText('Paid plans are offered on the website only, and Stripe processes the payment. You can cancel renewal at any time from the Account page without a cancellation fee; your plan stays active until the end of the paid period.', 'The WIJAHA app on Apple devices sells nothing and collects no payment data.')}
              </p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'حذف الحساب' : 'Deleting your account'}</h2>
              <p>{locale === 'ar' ? 'يمكنك طلب حذف حسابك من صفحة الحساب في أي وقت: تُسجَّل خارجاً فوراً، ويُحذف الحساب وبياناته نهائياً بعد مهلة استرجاع مدتها 14 يوماً.' : 'You can request deletion of your account from the Account page at any time: you are signed out at once, and the account and its data are permanently erased after a 14-day recovery window.'}</p>
              <h2 className="text-base font-bold text-[var(--ink)] pt-2">{locale === 'ar' ? 'التغييرات والتواصل' : 'Changes and contact'}</h2>
              <p>{locale === 'ar' ? 'إذا غيّرنا هذه الشروط نحدّث هذه الصفحة وتاريخها. لأي سؤال راسلنا على info@skygateeducation.com. آخر تحديث: 9 ديسمبر 2026.' : 'If we change these terms we update this page and its date. For any question, email info@skygateeducation.com. Last updated: 9 December 2026.'}</p>
            </>
          )}

          {kind === 'disclaimer' && (
            <>
              <p>
                {locale === 'ar'
                  ? '1. المرجعية الرسمية: المخرجات والمخططات والمسودات المعروضة استرشادية ولا تُغني عن التعليمات الرسمية الصادرة عن إدارات المراسم الحكومية أو السفارات أو الديوان المختص.'
                  : '1. Official Precedence: All generated plans, seating diagrams, and correspondence drafts are advisory and do not supersede official directives from state protocol offices or embassies.'}
              </p>
              <p>
                {locale === 'ar'
                  ? `2. حالة المحتوى الحالي: ${contentStatusText}.`
                  : `2. Current Content Status: ${contentStatusText}.`}
              </p>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------

export function NotFoundPage() {
  const { dir, t } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const SendIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;

  return (
    <AppShell>
      <div className="max-w-xl w-full mx-auto px-4 py-20 text-center space-y-6">
        <div className="relative mx-auto w-40 h-40" aria-hidden="true">
          <div className="absolute inset-0 rounded-full border border-[var(--line)] bg-[var(--surface)]" />
          <div className="absolute inset-3 rounded-full border border-dashed border-[var(--gold)]/60" />
          <MapPin className="absolute inset-0 m-auto w-14 h-14 text-[var(--gold-ink)]" strokeWidth={1.4} />
          <span className="absolute -bottom-2 inset-x-0 mx-auto w-fit rounded-full bg-[var(--primary)] text-[var(--bg)] px-3 py-1 text-sm font-bold tabular-nums" dir="ltr">404</span>
        </div>
        <h1 className="wj-title text-2xl font-bold text-[var(--ink)]">{t.notFound.title}</h1>
        <p className="text-sm text-[var(--ink-2)]">{t.notFound.subtitle}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim().length >= 2) {
              navigate(`/r/live?q=${encodeURIComponent(q.trim())}`);
            }
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.home.placeholders[0]}
            className="flex-1 min-w-0 min-h-[46px] rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 text-sm text-[var(--ink)]"
          />
          <Button type="submit" variant="primary">
            <SendIcon className="w-5 h-5" />
          </Button>
        </form>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/" className="min-h-[44px] inline-flex items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)]">{dir === 'rtl' ? 'العودة إلى الرئيسية' : 'Back to home'}</Link>
          <Link to="/tools" className="min-h-[44px] inline-flex items-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)]">{dir === 'rtl' ? 'تصفّح الأدوات' : 'Browse tools'}</Link>
        </div>
      </div>
    </AppShell>
  );
}
