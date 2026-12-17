/**
 * The event page's form, told to the iPhone app for its Home Screen widgets (apple/ios/App/Shared/WijahaGlance.swift).
 * Only the template's id, the times, the catalogue step names and WHICH fields are still empty are sent: never the event's
 * name, the venue, the host, a guest or any other typed text. Nothing goes to a server. Outside the iPhone app it does nothing.
 */
import { buildSchedule, TEMPLATES } from '../shared/tools/live.ts';
import { parseStart, type EventFile, type Readiness } from '../shared/tools/event.ts';
import { scheduleText } from './liveMoment.ts';

export function eventGlanceMessage(ev: EventFile, items: Readiness[], arabic: boolean): Record<string, unknown> {
  const template = TEMPLATES.find((t) => t.id === ev.templateId) ?? TEMPLATES[0];
  const p = parseStart(ev.start);
  if (!p) return { kind: 'eventfile', op: 'clear', templateId: template.id };
  const start = new Date(p.y, p.m - 1, p.d, p.hh, p.mm);
  const steps = buildSchedule(template, start);
  return {
    kind: 'eventfile', op: 'sync', templateId: template.id, arabic,
    start: Math.round(start.getTime() / 1000),
    schedule: scheduleText(steps.map((s) => ({ start: s.start, end: s.end, title: '' }))),
    titles: steps.map((s) => (arabic ? s.ar : s.en)),
    missing: items.filter((i) => !i.ok).map((i) => i.id),
  };
}

export function publishEventGlance(ev: EventFile, items: Readiness[], arabic: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    const h = (window as unknown as { webkit?: { messageHandlers?: { nativeMoment?: { postMessage?: (b: unknown) => void } } } }).webkit?.messageHandlers?.nativeMoment;
    h?.postMessage?.(eventGlanceMessage(ev, items, arabic));
  } catch {
    /* not in the app */
  }
}
