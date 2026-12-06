import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DESKS, FURNITURE, HUDDLE_SLOTS, REST, CAT_STOPS } from '../public/floor-plan.js';
import * as scene from '../public/scene.js';
import {
  BOUNDS, FLOOR_H, FLOOR_W, SX, SY, THEMES,
  catDirection, clientToLogical, deskSeatOffset, facingFrom, fitView,
  hitTestPoint, itemDepth, layoutLabels, mix, palette, planPoint,
  rectToScreen, restFacing, seatBlend, seatLift, seatOffset, terraceLayout,
  toScene, toScreen, windowGlass,
} from '../public/scene.js';

test('orthographic projection keeps rectilinear grid and lifts height strictly upward', () => {
  const a = planPoint(1, 2, 0);
  const b = planPoint(4, 2, 0);
  const c = planPoint(1, 5, 0);
  const lifted = planPoint(1, 2, 18);

  assert.equal(a.y, b.y, 'horizontal floor edge must remain strictly horizontal');
  assert.equal(a.x, c.x, 'vertical floor edge must remain strictly vertical');
  assert.equal(b.x - a.x, 3 * SX);
  assert.equal(c.y - a.y, 3 * SY);
  assert.equal(lifted.x, a.x, 'vertical extrusion must never shear horizontally');
  assert.equal(lifted.y, a.y - 18);
  assert.equal('SIDE_H' in scene, false, 'unused SIDE_H constant should stay removed');
});

test('fitView fits entire office bounds across desktop and responsive 390px mobile viewports', () => {
  for (const [w, h] of [[980, 735], [800, 600], [364, 400], [364, 273]]) {
    const view = fitView(w, h);
    const tl = toScreen(view, { x: BOUNDS.x, y: BOUNDS.y });
    const br = toScreen(view, { x: BOUNDS.x + BOUNDS.w, y: BOUNDS.y + BOUNDS.h });
    assert.ok(tl.x >= 0 && tl.y >= 0, `top-left fits inside ${w}x${h}`);
    assert.ok(br.x <= w + 0.01 && br.y <= h + 0.01, `bottom-right fits inside ${w}x${h}`);

    for (const p of [{ x: 0, y: 0 }, { x: FLOOR_W / 2, y: FLOOR_H / 2 }, { x: FLOOR_W, y: FLOOR_H }]) {
      const s = toScreen(view, p);
      const back = toScene(view, s.x, s.y);
      assert.ok(Math.abs(back.x - p.x) < 1e-9);
      assert.ok(Math.abs(back.y - p.y) < 1e-9);
    }

    const box = { x: 40, y: 80, w: 26, h: 38 };
    const sBox = rectToScreen(view, box);
    assert.ok(Math.abs(sBox.w - box.w * view.k) < 1e-9);
    assert.ok(Math.abs(sBox.h - box.h * view.k) < 1e-9);
  }

  // Responsive 390px stage (364x400) devotes >88% of stage width to the office interior
  const mobileView = fitView(364, 400);
  const interiorWidth = FLOOR_W * mobileView.k;
  assert.ok(interiorWidth / 364 > 0.88, `expected >88% interior width on mobile, got ${(interiorWidth / 364 * 100).toFixed(1)}%`);
  // Desktop 4:3 stage retains exterior terrace margins on left and right
  const desktopView = fitView(887, 665);
  assert.ok(toScreen(desktopView, { x: 0, y: 0 }).x > 100);
});

test('transformed pointer coordinates and hitTestPoint work consistently at 1.0 and CSS scale(0.8)', () => {
  const view = fitView(887, 665);
  const targetBox = { id: 'demo-3', x: 52, y: 185, w: 26, h: 38 };
  const catBox = { kind: 'cat', x: 46, y: 422, w: 32, h: 24 };
  const hitboxes = [targetBox, catBox];

  assert.equal(clientToLogical(10, 10, { left: 0, top: 0, width: 0, height: 100 }, 887, 665), null);

  for (const scale of [1.0, 0.8]) {
    const bounds = { left: 42, top: 120, width: 887 * scale, height: 665 * scale };
    const centerScreen = rectToScreen(view, targetBox);
    const clientX = bounds.left + (centerScreen.x + centerScreen.w / 2) * scale;
    const clientY = bounds.top + (centerScreen.y + centerScreen.h / 2) * scale;

    const exact = hitTestPoint({ clientX, clientY, bounds, view, hitboxes, coarse: false });
    assert.equal(exact?.id, 'demo-3', `exact click hits demo-3 at scale(${scale})`);

    // Coarse-pointer fallback just outside cat hitbox still hits cat under both scales
    const catScreen = rectToScreen(view, catBox);
    const offsetX = catScreen.w / 2 + 3.5; // strictly outside exact box, <= 22px coarse radius
    const nearCatX = bounds.left + (catScreen.x + catScreen.w / 2 + offsetX) * scale;
    const nearCatY = bounds.top + (catScreen.y + catScreen.h / 2) * scale;
    assert.equal(hitTestPoint({ clientX: nearCatX, clientY: nearCatY, bounds, view, hitboxes, coarse: false }), null);
    const coarseHit = hitTestPoint({ clientX: nearCatX, clientY: nearCatY, bounds, view, hitboxes, coarse: true });
    assert.equal(coarseHit?.kind, 'cat', `coarse nearby tap hits cat at scale(${scale})`);
  }
});

test('four-way facing resolves cardinal movement with diagonal hysteresis', () => {
  assert.equal(facingFrom(1, 0, 'S'), 'E');
  assert.equal(facingFrom(-1, 0, 'S'), 'W');
  assert.equal(facingFrom(0, -1, 'S'), 'N');
  assert.equal(facingFrom(0, 1, 'N'), 'S');
  // Near-45° diagonal keeps previous axis so movement does not flicker
  assert.equal(facingFrom(1, 1.1, 'E'), 'E');
  assert.equal(facingFrom(1.1, 1, 'S'), 'S');
  assert.equal(facingFrom(0, 0, 'W'), 'W');
});

test('restFacing aligns every desk, lounge, coffee, huddle, and cat slot with furniture orientation', () => {
  for (const desk of DESKS) {
    assert.equal(restFacing(desk.seat), desk.facing === 'x' ? 'W' : 'N');
    assert.ok(seatLift(desk.seat) > 0);
  }
  assert.equal(restFacing(REST.brew), 'W');
  assert.equal(restFacing(REST.sofaLeft), 'N');
  assert.equal(restFacing(REST.sofaRight), 'N');
  assert.equal(restFacing(REST.stool), 'W');
  assert.equal(restFacing(REST.coffee), 'S');
  assert.equal(restFacing(REST.lounge), 'S');
  assert.equal(restFacing(HUDDLE_SLOTS[0]), 'E');
  assert.equal(restFacing(HUDDLE_SLOTS[1]), 'W');
  assert.equal(restFacing(CAT_STOPS[0]), 'S');
  assert.equal(restFacing(null), 'S');
});

test('seatBlend and deskSeatOffset smoothly tuck seated workers right up to desk keyboards', () => {
  for (const desk of DESKS) {
    const seated = { x: desk.seat.x, y: desk.seat.y, slot: desk.seat, goal: desk.seat };
    assert.equal(seatBlend(seated), seatLift(desk.seat));
    assert.deepEqual(seatOffset(seated), deskSeatOffset(desk));

    const far = { x: desk.seat.access.x, y: desk.seat.access.y, slot: null, goal: desk.seat };
    assert.equal(seatBlend(far), 0);
    assert.deepEqual(seatOffset(far), { x: 0, y: 0 });

    // Verify typing hand position sits inside the rendered wooden desktop slab
    const p = planPoint(desk.seat.x, desk.seat.y);
    const off = deskSeatOffset(desk);
    const y = p.y + off.y - seatLift(desk.seat);
    const x = p.x + off.x;
    const tx = desk.top.x * SX;
    const ty = desk.top.y * SY - 18;
    const tw = desk.top.w * SX;
    const th = desk.top.d * SY;
    if (desk.facing === 'y') {
      const handY = y - 15.5 - 16;
      assert.ok(handY >= ty && handY <= ty + th, `studio desk ${desk.seat.id} hands meet desktop`);
    } else {
      const handX = x - 19.8;
      const handY = y - 15.5 + 6.8;
      assert.ok(handX >= tx && handX <= tx + tw, `window desk ${desk.seat.id} hands X meet desktop`);
      assert.ok(handY >= ty && handY <= ty + th, `window desk ${desk.seat.id} hands Y meet desktop`);
    }
  }
});

test('painter order preserves expected occlusion around desks, chairs, couch, counter, cat bed, and south wall', () => {
  // Studio desk sits north of seated worker; worker sits between chairBase and chairBack
  const studioDesk = DESKS[0];
  assert.ok(itemDepth('desk', studioDesk) < itemDepth('actor', studioDesk.seat));
  assert.ok(itemDepth('chairBase', studioDesk.seat) < itemDepth('actor', studioDesk.seat));
  assert.ok(itemDepth('actor', studioDesk.seat) < itemDepth('chairBack', studioDesk.seat));

  // Window desk sorts by its southern footprint; backrest tucks behind seated worker; desktop hands sort above desk
  const windowDesk = DESKS[4]; // desk-6 (top y: 2.46..3.75)
  assert.equal(itemDepth('desk', windowDesk), windowDesk.top.y + windowDesk.top.d);
  assert.ok(itemDepth('chairBase', windowDesk.seat) < itemDepth('chairBack', windowDesk.seat));
  assert.ok(itemDepth('chairBack', windowDesk.seat) < itemDepth('actor', windowDesk.seat));
  assert.ok(itemDepth('desk', windowDesk) < itemDepth('deskHands', windowDesk));
  assert.ok(itemDepth('actor', { x: 5.5, y: 3.5 }) < itemDepth('desk', windowDesk), 'walker along south half of desk-6 sorts behind desk');
  assert.ok(itemDepth('desk', windowDesk) < itemDepth('actor', { x: 5.5, y: 3.9 }), 'walker south of desk-6 footprint sorts in front');

  // Couch base sits behind seated sofa agent; south backrest layers after seated agent
  assert.ok(itemDepth('couchBase', FURNITURE.couch) < itemDepth('actor', REST.sofaLeft));
  assert.ok(itemDepth('actor', REST.sofaLeft) < itemDepth('couchBack', FURNITURE.couch));

  // Coffee drinker north of counter sorts behind counter; brewer east of counter sorts cleanly in front
  assert.ok(itemDepth('actor', REST.coffee) < itemDepth('counter', FURNITURE.counter));
  assert.ok(itemDepth('counter', FURNITURE.counter) < itemDepth('actor', REST.brew));

  // Cat sorts inside cat bed; south cutaway wall draws after interior floor items
  assert.ok(itemDepth('catBed', FURNITURE.catBed) < itemDepth('cat', CAT_STOPS[0]));
  assert.ok(itemDepth('cat', CAT_STOPS[0]) < itemDepth('southWall'));
});

test('layoutLabels prioritizes selected speech/identity on 390px mobile, keeps labels close, and falls back safely', () => {
  const view = fitView(364, 400);
  const makeEntry = (id, slot, selected, working, wantsBubble, nameW = 60, speechW = 175, speechH = 38) => {
    const desk = DESKS.find((d) => d.seat === slot);
    const off = desk ? deskSeatOffset(desk) : { x: 0, y: 0 };
    const p = planPoint(slot.x, slot.y);
    const baseX = p.x + off.x;
    const baseY = p.y + off.y;
    const y = baseY - seatLift(slot);
    const topHeadY = y - 23.5;
    return {
      entry: {
        id, selected, working, wantsBubble,
        anchor: { x: baseX, labelY: baseY + 5, speechY: topHeadY - 17 },
        nameSize: { w: nameW, h: 19 },
        speechSize: { w: speechW, h: speechH },
      },
      hitbox: { id, x: baseX - 13, y: topHeadY - 12, w: 26, h: (y + 3) - (topHeadY - 12) },
    };
  };

  // Dense 6-working-agent fixture at 390px with lower desk (desk-3) selected
  const denseSlots = DESKS.map((d, i) => makeEntry(`w-${i + 1}`, d.seat, i === 2, true, true, i === 0 ? 86 : 58));
  const denseOut = layoutLabels({
    entries: denseSlots.map((s) => s.entry),
    hitboxes: denseSlots.map((s) => s.hitbox),
    view,
    cssWidth: 364,
    cssHeight: 400,
  });
  const visibleNames = denseSlots.filter((s) => denseOut.results.get(s.entry.id).name).length;
  assert.equal(visibleNames, 6, 'all 6 dense working nameplates fit on responsive 390px stage');
  assert.ok(
    denseOut.results.get('w-3').speech || denseOut.fallback?.id === 'w-3',
    'selected lower-desk speech must be immediately visible in-place or via fallback'
  );

  // Sofa-selected scenario at 390px
  const demoMix = [
    makeEntry('d1', DESKS[0].seat, false, true, true, 86),
    makeEntry('d2', DESKS[1].seat, false, true, true, 58),
    makeEntry('d3', DESKS[2].seat, false, true, true, 58),
    makeEntry('d4', REST.brew, false, false, false, 58),
    makeEntry('d5', REST.stool, false, false, false, 58),
    makeEntry('d6', REST.sofaRight, true, false, true, 58),
  ];
  const sofaOut = layoutLabels({
    entries: demoMix.map((s) => s.entry),
    hitboxes: demoMix.map((s) => s.hitbox),
    view,
    cssWidth: 364,
    cssHeight: 400,
  });
  assert.ok(sofaOut.results.get('d6').name, 'selected sofa nameplate must be visible');
  assert.ok(
    sofaOut.results.get('d6').speech || sofaOut.fallback?.id === 'd6',
    'selected sofa speech must be visible in-place or via fallback'
  );

  // Guaranteed in-stage fallback when bubble is too large to fit anywhere without touching characters
  const blocked = makeEntry('d6', REST.sofaRight, true, true, true, 58, 355, 390);
  const fallbackOut = layoutLabels({
    entries: [blocked.entry],
    hitboxes: [blocked.hitbox],
    view,
    cssWidth: 364,
    cssHeight: 400,
  });
  assert.equal(fallbackOut.results.get('d6').speech, null);
  assert.equal(fallbackOut.fallback?.id, 'd6');

  // Privacy mode (wantsBubble = false) suppresses both bubble and fallback
  const privateOut = layoutLabels({
    entries: [{ ...blocked.entry, wantsBubble: false }],
    hitboxes: [blocked.hitbox],
    view,
    cssWidth: 364,
    cssHeight: 400,
  });
  assert.equal(privateOut.results.get('d6').speech, null);
  assert.equal(privateOut.fallback, null);
});

test('terrace rain puddles stay completely off exterior planter beds', () => {
  const { beds, puddles } = terraceLayout();
  assert.equal(beds.length, 4);
  assert.ok(puddles.length >= 4);
  for (const p of puddles) {
    const px0 = p.x - p.rx;
    const px1 = p.x + p.rx;
    const py0 = p.y - p.ry;
    const py1 = p.y + p.ry;
    for (const b of beds) {
      const overlap = px0 < b.x + b.w && px1 > b.x && py0 < b.y + b.h && py1 > b.y;
      assert.equal(overlap, false, `puddle (${p.x},${p.y}) must not overlap planter bed (${b.x},${b.y})`);
    }
  }
});

test('catDirection preserves horizontal heading across vertical walks and stops', () => {
  assert.equal(catDirection({ facing: 'W', direction: 1 }), -1);
  assert.equal(catDirection({ facing: 'E', direction: -1 }), 1);
  assert.equal(catDirection({ facing: 'N', direction: -1 }), -1);
  assert.equal(catDirection({ facing: 'S', direction: -1 }), -1);
  assert.equal(catDirection({ facing: 'N', direction: 1 }), 1);
  assert.equal(catDirection({ facing: 'S', direction: 1 }), 1);
});

test('themes, north Seoul windows, palette fallback, and colour mix behave deterministically', () => {
  assert.deepEqual(THEMES.map((t) => t.id), ['rain', 'sunset', 'day']);
  const panes = windowGlass();
  assert.equal(panes.length, 5);
  for (let i = 1; i < panes.length; i++) {
    assert.ok(panes[i].x >= panes[i - 1].x + panes[i - 1].w);
  }
  assert.equal(palette({ agent: 'unknown-bot' }), palette({ agent: 'other' }));
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
});
