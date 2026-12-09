/** «اليوم» on the home page: one sentence. A signed-in host with a recent project is offered to continue it;
 *  everyone else gets one protocol line of the day, taken from the majlis rules the seating studio applies
 *  (src/components/visuals/LiveMajlis.tsx seatReason). Stable for the whole local day. */

export const TODAY_TIPS: ReadonlyArray<{ ar: string; en: string }> = [
  { ar: 'يمين المضيف أرفع مقعد بعده، ويُخصّ لأعلى الضيوف مقاماً.', en: "The host's right is the highest seat after the host, kept for the highest-ranking guest." },
  { ar: 'في صدر المجلس يتناوب المقام يميناً ثم يساراً مبتعداً عن المضيف.', en: 'Along the head of the majlis, rank alternates right then left, moving away from the host.' },
  { ar: 'كلما اقترب المقعد من صدر المجلس علا مقامه.', en: 'The closer a seat is to the head of the majlis, the higher it ranks.' },
  { ar: 'يسار المضيف هو المقعد الثاني في الشرف، للضيف التالي في المقام.', en: "The host's left is the second seat of honour, for the next guest in rank." },
  { ar: 'الترتيب المقترح من المناصب، والقرار الأخير لمراسم الجهة المضيفة.', en: 'The suggested order comes from titles; the host’s protocol office has the final word.' },
];

export function dayOfYear(d: Date): number {
  const start = Date.UTC(d.getFullYear(), 0, 0);
  const now = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((now - start) / 86400000);
}

export function tipOfDay(d: Date): { ar: string; en: string } {
  return TODAY_TIPS[dayOfYear(d) % TODAY_TIPS.length];
}
