import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoTimeOfDay, coffeeOrder, compactFurniture, compactPoint, lightLevel, pathFractions, smoothPath, tiltToward } from './majlis-geometry.ts';
import { layoutLabels, reach, straddles } from './label-layout.ts';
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

test('furniture edges and coffee badges: names stay beside their seats and edge-awareness only helps', () => {
  const sets = [
    ['المضيف', 'ريم الكندري', 'سالم العنزي', 'نورة السالم', 'يوسف الراشد', 'خالد المطيري', 'ماجد الصباح', 'ليلى الحمد'],
    ['المضيف', 'عبدالرحمن بن محمد المطيري', 'مشاري عبدالعزيز الحمدان', 'نورة السالم', 'سلطان بن خالد القاسمي', 'ليلى الحمد', 'فيصل بن تركي العنزي', 'ريم الكندري'],
  ];
  for (const names of sets) for (const f of [19, 21]) {
    const plan = planLayout('majlis', names.length);
    const edgeRects = compactFurniture(plan.furniture).flatMap((x) => (x.kind === 'rrect' ? [{ x: x.x, y: x.y, w: x.w, h: x.h }] : []));
    const pts = plan.seats.map((s, i) => ({ id: String(s.rank), ...compactPoint(s.x, s.y), text: names[i] }));
    const avoidCircles = pts.map((p) => ({ x: p.x + 20, y: p.y + 20, r: f * 0.78 * 0.7 + 6 }));
    const base = { fontSize: f, seatRadius: 23, bounds: { x: 14, y: 14, w: 512, h: 492 }, avoidCircles };
    const crossings = (m: ReturnType<typeof layoutLabels>) => [...m.values()].reduce((n, l) => n + edgeRects.filter((e) => straddles(l.box, e)).length, 0);
    const aware = layoutLabels(pts, { ...base, edgeRects });
    assert.ok(crossings(aware) <= crossings(layoutLabels(pts, base)), `edge crossings got worse (f=${f})`);
    for (const l of aware.values()) {
      const i = plan.seats.findIndex((s) => String(s.rank) === l.id);
      assert.ok(reach(l.box, pts[i]) <= 23 + 5 + f * 1.18 * 1.5 + 1, `label ${l.id} drifted from its seat (f=${f})`);
      assert.equal(l.lines.join(' ').replace(/\s+/g, ' '), names[i], 'name is never shortened');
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

test('on a phone every wall seat with room to spare has its name under its own seat', () => {
  const names = ['المضيف', 'نورة السالم', 'سالم العنزي', 'يوسف الراشد', 'خالد المطيري', 'ليلى الحمد', 'ماجد الصباح', 'ريم الكندري'];
  const plan = planLayout('majlis', names.length);
  const furniture = compactFurniture(plan.furniture).flatMap((x) => (x.kind === 'rrect' ? [{ x: x.x, y: x.y, w: x.w, h: x.h, tone: x.tone }] : []));
  const pts = plan.seats.map((s, i) => ({ id: String(s.rank), ...compactPoint(s.x, s.y), text: names[i] }));
  const labels = layoutLabels(pts, { fontSize: 19, seatRadius: 23, bounds: { x: 14, y: 14, w: 512, h: 492 }, edgeRects: furniture, avoidRects: furniture.filter((f) => f.tone === 'rug') });
  for (const rank of ['6', '7', '8']) {
    const seat = pts.find((p) => p.id === rank)!;
    const box = labels.get(rank)!.box;
    assert.ok(box.y >= seat.y + 23 && box.y <= seat.y + 40, `name of seat ${rank} is not under it`);
  }
});
