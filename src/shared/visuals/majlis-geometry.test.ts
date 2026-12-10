import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoTimeOfDay, coffeeOrder, compactFurniture, compactPoint, lightLevel, pathFractions, smoothPath, tiltToward } from './majlis-geometry.ts';
import { layoutLabels, straddles } from './label-layout.ts';
import { planLayout, fromPercent, toPercent } from './seating.ts';

test('light is brightest at rank 2 and falls off smoothly', () => {
  const levels = Array.from({ length: 12 }, (_, i) => lightLevel(i + 2, 13));
  assert.equal(levels[0], 1);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] <= levels[i - 1]);
  assert.ok(levels[levels.length - 1] >= 0.22);
  assert.ok(lightLevel(1, 13) < 1 && lightLevel(1, 13) > lightLevel(8, 13));
});

test('coffee order starts at the guest of honour, ends with the host, visits every seat once', () => {
  for (const n of [4, 5, 8, 14]) {
    const ranks = planLayout('majlis', n).seats.map((s) => s.rank);
    const order = coffeeOrder('majlis', ranks);
    assert.equal(order[0], 2);
    assert.equal(order[order.length - 1], 1);
    assert.deepEqual([...order].sort((a, b) => a - b), [...ranks].sort((a, b) => a - b));
  }
  assert.deepEqual(coffeeOrder('majlis', [1, 2, 3, 4, 5, 6]), [2, 4, 6, 5, 3, 1]);
  assert.deepEqual(coffeeOrder('rect', [1, 2, 3, 4]), [2, 3, 4, 1]);
});

test('time of day follows the clock', () => {
  assert.equal(autoTimeOfDay(new Date(2026, 0, 1, 9)), 'morning');
  assert.equal(autoTimeOfDay(new Date(2026, 0, 1, 15)), 'asr');
  assert.equal(autoTimeOfDay(new Date(2026, 0, 1, 21)), 'night');
});

test('balance leans toward the side of the offending seat', () => {
  assert.equal(tiltToward(200), -1);
  assert.equal(tiltToward(600), 1);
});

test('thread geometry', () => {
  const f = pathFractions([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }]);
  assert.deepEqual(f, [0, 0.25, 1]);
  assert.match(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 0 }]), /^M0 0C/);
});

test('compact majlis keeps seats apart and inside the room', () => {
  const seats = planLayout('majlis', 14).seats.map((s) => ({ rank: s.rank, ...compactPoint(s.x, s.y) }));
  for (const a of seats) assert.ok(a.x > 40 && a.x < 500);
  for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) assert.ok(Math.hypot(seats[i].x - seats[j].x, seats[i].y - seats[j].y) >= 58);
});

test('labels never overlap each other or other seats, at phone font sizes, with long names', () => {
  const names = ['عبدالرحمن بن محمد المطيري', 'نورة السالم', 'Alexander Montgomery', 'خالد', 'يوسف العنزي', 'ريم الكندري', 'ماجد الصباح', 'ليلى الحمد', 'أحمد الراشد', 'سلطان القاسمي', 'هند', 'فيصل بن تركي', 'منال الشمري', 'المضيف'];
  for (const compact of [false, true]) {
    const f = compact ? 20 : 27;
    const plan = planLayout('majlis', 14);
    const pts = plan.seats.map((s, i) => ({ id: String(s.rank), ...(compact ? compactPoint(s.x, s.y) : { x: s.x, y: s.y }), text: names[i] }));
    const bounds = compact ? { x: 14, y: 14, w: 512, h: 492 } : { x: 14, y: 14, w: 772, h: 492 };
    const res = layoutLabels(pts, { fontSize: f, seatRadius: 24, bounds });
    assert.equal(res.size, pts.length);
    const boxes = [...res.values()];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].box, b = boxes[j].box;
        const ov = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0;
        assert.ok(!ov, `labels ${boxes[i].id} and ${boxes[j].id} overlap (compact=${compact})`);
      }
    }
  }
});

test('labels never straddle a furniture edge nor a coffee-order badge, long Arabic names included', () => {
  const sets = [
    ['المضيف', 'ريم الكندري', 'سالم العنزي', 'نورة السالم', 'يوسف الراشد', 'خالد المطيري', 'ماجد الصباح', 'ليلى الحمد'],
    ['المضيف', 'عبدالرحمن بن محمد المطيري', 'مشاري عبدالعزيز الحمدان', 'نورة السالم', 'سلطان بن خالد القاسمي', 'ليلى الحمد', 'فيصل بن تركي العنزي', 'ريم الكندري'],
  ];
  for (const names of sets) for (const f of [19, 21]) {
    const plan = planLayout('majlis', names.length);
    const edgeRects = compactFurniture(plan.furniture).flatMap((x) => (x.kind === 'rrect' ? [{ x: x.x, y: x.y, w: x.w, h: x.h }] : []));
    const pts = plan.seats.map((s, i) => ({ id: String(s.rank), ...compactPoint(s.x, s.y), text: names[i] }));
    const avoidCircles = pts.map((p) => ({ x: p.x + 20, y: p.y + 20, r: f * 0.78 * 0.7 + 6 }));
    const res = layoutLabels(pts, { fontSize: f, seatRadius: 23, bounds: { x: 14, y: 14, w: 512, h: 492 }, edgeRects, avoidCircles });
    const all = [...res.values()];
    for (const l of all) {
      for (const e of edgeRects) assert.ok(!straddles(l.box, e), `label ${l.id} crosses a furniture edge (f=${f})`);
      for (const c of avoidCircles) {
        const nx = Math.max(l.box.x, Math.min(c.x, l.box.x + l.box.w));
        const ny = Math.max(l.box.y, Math.min(c.y, l.box.y + l.box.h));
        assert.ok(Math.hypot(nx - c.x, ny - c.y) >= c.r - 0.5, `label ${l.id} hits a badge (f=${f})`);
      }
      assert.equal(l.lines.join(' ').replace(/\s+/g, ' '), names[plan.seats.findIndex((s) => String(s.rank) === l.id)], 'name is never shortened');
    }
  }
});

test('straddles: wholly inside or wholly outside is fine, crossing the edge is not', () => {
  const e = { x: 100, y: 100, w: 100, h: 100 };
  assert.equal(straddles({ x: 110, y: 110, w: 40, h: 20 }, e), false);
  assert.equal(straddles({ x: 10, y: 110, w: 40, h: 20 }, e), false);
  assert.equal(straddles({ x: 80, y: 110, w: 40, h: 20 }, e), true);
});

test('percent helpers stay consistent', () => {
  const p = toPercent(400, 108);
  const q = fromPercent(p.x, p.y);
  assert.ok(Math.abs(q.x - 400) < 1);
});
