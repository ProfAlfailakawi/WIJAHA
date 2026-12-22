import type { Locale } from '../../shared/types.ts';

/** English wording of the seeded exception notes; a note without an entry here is shown as written. */
const EXCEPTION_EN: Record<string, string> = {
  'تُراجع تعليمات الجهة المضيفة أولاً في جميع الأحوال.':
    'Check the host organisation’s instructions first in all cases.',
  'تتغير الأنظمة والتواريخ؛ تُراجَع الجهة المضيفة ومراسم الدولة قبل التنفيذ.':
    'Regulations and dates change; check with the host and state protocol before acting.',
  'يُتحقق من النظام الساري قبل أي فعالية.':
    'Verify the regulation in force before any event.',
  'تختلف العادة من بلد لآخر ومن شخص لآخر؛ المشرق والمغرب العربي أكثر مرونة عموماً من بعض البيئات المحافظة.':
    'Custom varies by country and person; the Levant and Maghreb are generally more flexible than some conservative settings.',
  'تفاصيل ترتيب التقديم تختلف من مجلس لآخر؛ يُتَّبع ما يفعله المضيف.':
    'The serving order varies between majlises; follow the host.',
  'تتغير الأنظمة أحياناً؛ يجب التحقق من الجهة المضيفة.':
    'Regulations sometimes change; verify with the host.',
  'يختلف الالتزام النظامي بين الدول؛ تُراجَع أنظمة البلد المضيف.':
    'Legal requirements differ between countries; check the host country’s regulations.',
  'بعض الفنادق في دول مثل لبنان والمغرب وتونس والبحرين والإمارات تُقدّم الكحول في سياقات خاصة؛ يُراجَع نوع الفعالية والجهة المنظمة.':
    'Some hotels in countries such as Lebanon, Morocco, Tunisia, Bahrain and the UAE serve alcohol in particular settings; check the type of event and the organiser.',
  'القواعد النظامية تختلف بين الدول؛ يجب الرجوع للنظام المحلي ولمكتب المراسم.':
    'Legal rules differ between countries; refer to local law and the protocol office.',
  'بعض الدول لها ألقاب خاصة (كـ«فخامة» لرؤساء الجمهوريات في لبنان وتونس والعراق و«دولة» لرؤساء الوزراء في لبنان)؛ تُراجَع قواعد كل دولة.':
    'Some countries use particular titles (such as “Fakhama” for presidents in Lebanon, Tunisia and Iraq and “Dawla” for prime ministers in Lebanon); check each country’s rules.',
  'سياسات السماح لغير المسلمين تتغير؛ يُراجَع مكتب المراسم.':
    'Policies on admitting non-Muslims change; check with the protocol office.',
  'ترتيب السلام يختلف بحسب المجلس؛ يُتَّبع ما يفعله المضيف.':
    'The greeting order differs between majlises; follow the host.',
  'تُحسم الأسبقية الرسمية دائماً بقرار مراسم الدولة المضيفة.':
    'Official precedence is always settled by the host state’s protocol.',
  'تتغير الأنظمة؛ يُتحقق قبل الفعالية.':
    'Regulations change; verify before the event.',
};

/** The exception every rule carries when it has none of its own: it holds "in all cases", so saying it once is enough. */
export const GENERAL_EXCEPTION = 'تُراجع تعليمات الجهة المضيفة أولاً في جميع الأحوال.';

type RuleText = { bodyAr: string; bodyEn: string; exceptions?: string | null };

/** Rule wording for one section: the general exception is said with the first rule only, a rule's own exception always. */
export function sectionWording(locale: Locale): (rule: RuleText) => string {
  let said = false;
  return (rule) => {
    const general = rule.exceptions?.trim() === GENERAL_EXCEPTION;
    const text = approvedRuleText(general && said ? { ...rule, exceptions: null } : rule, locale);
    said ||= general;
    return text;
  };
}

/** The approved wording of a rule, with its exception: the only text ever shown under a rule id. */
export function approvedRuleText(
  rule: RuleText,
  locale: Locale,
): string {
  const body = locale === 'ar' ? rule.bodyAr : rule.bodyEn;
  const note = rule.exceptions?.trim();
  if (!note) return body;
  return locale === 'ar' ? `${body} — استثناء: ${note}` : `${body} — Exception: ${EXCEPTION_EN[note] ?? note}`;
}
